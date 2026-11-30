#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod api;mod auth;mod state;
use api::{AppError,Preferences,Result};
use state::{AppState,Session,Sleep};
use serde_json::{json,Value};
use std::sync::atomic::Ordering;
use tauri::{AppHandle,Emitter,Manager,WebviewWindow,WebviewWindowBuilder,WebviewUrl,WindowEvent,menu::{Menu,MenuItem},tray::{TrayIconBuilder,TrayIconEvent,MouseButton,MouseButtonState}};
use tauri_plugin_opener::OpenerExt;

#[tauri::command]async fn bootstrap(app:AppHandle)->Result<Value>{let s=app.state::<AppState>();let prefs=s.prefs.lock().unwrap().clone();let sleep=s.sleep.lock().unwrap().clone();let connected=!s.session.lock().await.refresh.is_empty();Ok(json!({"preferences":prefs,"connected":connected,"sleep":sleep,"redirect":auth::REDIRECT,"warning":s.warning}))}
#[tauri::command]async fn preferences(app:AppHandle,prefs:Preferences)->Result<Preferences>{let state=app.state::<AppState>();let old_id=state.prefs.lock().unwrap().client_id.clone();if old_id!=prefs.client_id{state.sign_out().await?}let saved=state.save_preferences(prefs)?;if let Some(mini)=app.get_webview_window("mini"){let _=mini.set_always_on_top(saved.always_on_top);}let _=app.emit("preferences-changed",&saved);Ok(saved)}
#[tauri::command]async fn sign_in(app:AppHandle,client_id:String)->Result<Value>{
 if !api::valid_client(&client_id){return Err(AppError::new("Paste your 32-character Spotify Client ID in Settings."))}
 let state=app.state::<AppState>();if state.login.swap(true,Ordering::SeqCst){return Err(AppError::new("A Spotify sign-in is already open. Finish it or wait three minutes."))}
 let result=async{
  let listener=tokio::net::TcpListener::bind("127.0.0.1:43821").await.map_err(|_|AppError::new("The local sign-in port is busy. Close another GLASS sign-in window and try again."))?;
  state.sign_out().await?;let epoch=state.epoch.load(Ordering::SeqCst);let mut prefs=state.prefs.lock().unwrap().clone();prefs.client_id=client_id.clone();state.save_preferences(prefs)?;
  let nonce=auth::random();let verifier=auth::random();app.opener().open_url(auth::authorize(&client_id,&nonce,&verifier),None::<&str>).map_err(|_|AppError::new("Could not open your default browser for Spotify sign-in."))?;
  let code=auth::receive(listener,nonce).await?;
  let response=state.client.post("https://accounts.spotify.com/api/token").form(&[("grant_type","authorization_code"),("code",&code),("redirect_uri",auth::REDIRECT),("client_id",&client_id),("code_verifier",&verifier)]).send().await.map_err(|_|AppError::new("Cannot reach Spotify to complete sign-in."))?;
  if !response.status().is_success(){return Err(AppError::auth("Spotify did not accept sign-in. Check the Client ID and registered Windows callback, then try again."))}
  let token:Value=response.json().await.map_err(|_|AppError::auth("Spotify returned an unreadable sign-in response."))?;let access=api::text(&token,"access_token");let refresh=api::text(&token,"refresh_token");if access.is_empty()||refresh.is_empty(){return Err(AppError::auth("Spotify did not grant a renewable session. Please reconnect."))}
  let _lock=state.auth_lock.lock().await;if state.epoch.load(Ordering::SeqCst)!=epoch{return Err(AppError::auth("This sign-in was cancelled."))}auth::save(&auth::SavedToken{client_id:client_id.clone(),refresh_token:refresh.into()})?;
  *state.session.lock().await=Session{access:access.into(),refresh:refresh.into(),expires:api::now()+token["expires_in"].as_u64().unwrap_or(3600).min(86400)*1000};Ok(json!({"connected":true}))
 }.await;
 state.login.store(false,Ordering::SeqCst);let _=app.emit("account-changed",result.is_ok());result
}
#[tauri::command]async fn disconnect(app:AppHandle)->Result<()>{let result=app.state::<AppState>().sign_out().await;let _=app.emit("account-changed",false);let _=app.emit("sleep-changed",Sleep::default());result}
#[tauri::command]async fn spotify(app:AppHandle,window:WebviewWindow,action:String,payload:Option<Value>)->Result<Value>{
 let state=app.state::<AppState>();
 if action=="current"{let mut cache=state.player_cache.lock().await;let epoch=state.epoch.load(Ordering::SeqCst);if cache.2!=epoch{*cache=(0,Value::Null,epoch)}if !window.is_visible().unwrap_or(false)||api::now().saturating_sub(cache.0)<3500{return Ok(cache.1.clone())}let value=state.request("current",&json!({})).await?;*cache=(api::now(),value.clone(),epoch);return Ok(value)}
 if action=="toggle"{return state::control(app.clone(),action).await}
 let payload=payload.unwrap_or(json!({}));let mutates=api::build(&action,&payload)?.method!=reqwest::Method::GET;
 let result=state.request(&action,&payload).await;if mutates{state.player_cache.lock().await.0=0;let _=app.emit("player-refresh",());}result
}
#[tauri::command]fn open_spotify(app:AppHandle)->Result<()>{app.opener().open_url("spotify:",None::<&str>).map_err(|_|AppError::new("Spotify could not open. Start the installed Spotify desktop app manually."))}
fn show_main(app:&AppHandle){if let Some(w)=app.get_webview_window("main"){let _=w.show();let _=w.unminimize();let _=w.set_focus();}}
#[tauri::command]fn open_main(app:AppHandle){show_main(&app)}
#[tauri::command]async fn open_mini(app:AppHandle)->Result<()>{
 if let Some(w)=app.get_webview_window("mini"){w.show().map_err(|_|AppError::new("Could not show mini-player."))?;let _=w.set_focus();return Ok(())}
 let pinned=app.state::<AppState>().prefs.lock().unwrap().always_on_top;
 WebviewWindowBuilder::new(&app,"mini",WebviewUrl::App("index.html?mini=1".into())).title("GLASS Mini").inner_size(440.,112.).min_inner_size(320.,100.).max_inner_size(700.,200.).decorations(false).resizable(true).always_on_top(pinned).background_color(tauri::webview::Color(8,9,13,255)).build().map_err(|_|AppError::new("Could not create the mini-player."))?;Ok(())
}
#[tauri::command]fn quit(app:AppHandle){app.state::<AppState>().cancel_sleep("Sleep timer cancelled because GLASS was closed.");app.exit(0)}
#[tauri::command]async fn sleep_timer(app:AppHandle,minutes:Option<u64>)->Result<Sleep>{
 let Some(minutes)=minutes else{let t=app.state::<AppState>().cancel_sleep("Sleep timer cancelled.");let _=app.emit("sleep-changed",&t);return Ok(t)};
 let duration=api::timer_minutes(minutes)?;let state=app.state::<AppState>();let current=state.request("current",&json!({})).await?;let device=api::text(&current["device"],"id");if device.is_empty(){return Err(AppError::new("Start music on an available Spotify device before setting a timer."))}
 let timer={let mut t=state.sleep.lock().unwrap();t.generation+=1;t.deadline=api::now()+duration;t.device=device.into();t.message=String::new();t.clone()};let token=timer.generation;let epoch=state.epoch.load(Ordering::SeqCst);let _=app.emit("sleep-changed",&timer);
 let app2=app.clone();tauri::async_runtime::spawn(async move{
  loop{tokio::time::sleep(std::time::Duration::from_secs(1)).await;let state=app2.state::<AppState>();let t=state.sleep.lock().unwrap().clone();if t.generation!=token||t.deadline==0||state.epoch.load(Ordering::SeqCst)!=epoch{break}if api::now()<t.deadline{continue}
   if api::now()>t.deadline+90000{let ended=state.cancel_sleep("Sleep timer expired while the PC was asleep. Playback was left unchanged.");let _=app2.emit("sleep-changed",ended);break}
   let message=match state.request("current",&json!({})).await{Ok(current) if api::text(&current["device"],"id")==t.device&&current["is_playing"].as_bool().unwrap_or(false)=>{if state.sleep.lock().unwrap().generation!=token{break}match state.request("pauseDevice",&json!({"device":t.device})).await{Ok(_)=>"Sleep timer finished. Spotify paused.",Err(_)=>"Sleep timer could not pause Spotify. Check your connection."}},Ok(_)=>"Sleep timer finished. Playback was already paused or the Spotify device changed.",Err(_)=>"Sleep timer could not reach Spotify. Check your connection."};
   if state.sleep.lock().unwrap().generation==token{let ended=state.cancel_sleep(message);let _=app2.emit("sleep-changed",&ended);let _=app2.emit("player-refresh",());}break;
  }
 });Ok(timer)
}
fn main(){
 tauri::Builder::default()
 .plugin(tauri_plugin_single_instance::init(|app,_,_|show_main(app)))
 .plugin(tauri_plugin_opener::init())
 .setup(|app|{
  let path=app.path().app_config_dir()?.join("preferences.json");app.manage(AppState::new(path));
  let items=[("show","Open GLASS"),("mini","Mini-player"),("toggle","Play / pause"),("previous","Previous song"),("next","Next song"),("cancel","Cancel sleep timer"),("quit","Quit GLASS")];
  let owned:Vec<MenuItem<tauri::Wry>>=items.iter().map(|(id,label)|MenuItem::with_id(app,*id,*label,true,None::<&str>)).collect::<std::result::Result<_,_>>()?;
  let refs:Vec<&dyn tauri::menu::IsMenuItem<tauri::Wry>>=owned.iter().map(|i|i as &dyn tauri::menu::IsMenuItem<tauri::Wry>).collect();let menu=Menu::with_items(app,&refs)?;
  TrayIconBuilder::new().icon(app.default_window_icon().expect("GLASS icon").clone()).tooltip("GLASS — your listening space").menu(&menu).show_menu_on_left_click(false)
   .on_menu_event(|app,event|match event.id.as_ref(){"show"=>show_main(app),"mini"=>{let a=app.clone();tauri::async_runtime::spawn(async move{if let Err(e)=open_mini(a.clone()).await{let _=a.emit("app-error",e);}});},"quit"=>quit(app.clone()),"cancel"=>{let t=app.state::<AppState>().cancel_sleep("Sleep timer cancelled.");let _=app.emit("sleep-changed",t);},action=>{let a=app.clone();let action=action.to_string();tauri::async_runtime::spawn(async move{if let Err(e)=state::control(a.clone(),action).await{let _=a.emit("app-error",e);}});}})
   .on_tray_icon_event(|tray,event|{if let TrayIconEvent::Click{button:MouseButton::Left,button_state:MouseButtonState::Up,..}=event{show_main(tray.app_handle())}}).build(app)?;Ok(())
 })
 .on_window_event(|window,event|{if let WindowEvent::Focused(true)=event{let _=window.emit("player-refresh",());}if window.label()=="main"{if let WindowEvent::CloseRequested{api,..}=event{if window.state::<AppState>().prefs.lock().unwrap().close_to_tray{api.prevent_close();let _=window.hide();}else{quit(window.app_handle().clone())}}}})
 .invoke_handler(tauri::generate_handler![bootstrap,preferences,sign_in,disconnect,spotify,open_spotify,open_main,open_mini,quit,sleep_timer])
 .run(tauri::generate_context!()).expect("Could not start GLASS");
}
