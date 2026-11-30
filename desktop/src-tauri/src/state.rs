use crate::{api::{self,AppError,Preferences,Result}, auth};
use serde_json::{Value,json};
use std::{path::PathBuf,sync::{Mutex,atomic::{AtomicBool,AtomicU64,Ordering}}};
use tokio::sync::Mutex as AsyncMutex;
use tauri::{AppHandle,Emitter,Manager};

#[derive(Default)]pub struct Session{pub access:String,pub refresh:String,pub expires:u64}
#[derive(Clone,serde::Serialize,Default)]#[serde(rename_all="camelCase")]pub struct Sleep{pub deadline:u64,pub device:String,pub generation:u64,pub message:String}
pub struct AppState{pub client:reqwest::Client,pub prefs:Mutex<Preferences>,pub session:AsyncMutex<Session>,pub player_cache:AsyncMutex<(u64,Value,u64)>,pub auth_lock:AsyncMutex<()>,pub login:AtomicBool,pub epoch:AtomicU64,pub retry_until:AtomicU64,pub sleep:Mutex<Sleep>,pub config:PathBuf,pub warning:String}
impl AppState{
 pub fn new(config:PathBuf)->Self{
  let prefs:Preferences=std::fs::read(&config).ok().and_then(|x|serde_json::from_slice(&x).ok()).filter(|p:&Preferences|p.validate().is_ok()).unwrap_or_default();
  let mut session=Session::default();let mut warning=String::new();match auth::load(){Ok(Some(t)) if t.client_id==prefs.client_id=>session.refresh=t.refresh_token,Err(e)=>warning=e.message,_=>{}}
  Self{client:reqwest::Client::builder().timeout(std::time::Duration::from_secs(18)).redirect(reqwest::redirect::Policy::none()).user_agent("GLASS-Desktop/0.1.0").build().expect("HTTP client"),prefs:Mutex::new(prefs),session:AsyncMutex::new(session),player_cache:AsyncMutex::new((0,Value::Null,0)),auth_lock:AsyncMutex::new(()),login:AtomicBool::new(false),epoch:AtomicU64::new(0),retry_until:AtomicU64::new(0),sleep:Mutex::new(Sleep::default()),config,warning}
 }
 pub fn save_preferences(&self,p:Preferences)->Result<Preferences>{p.validate()?;if let Some(parent)=self.config.parent(){std::fs::create_dir_all(parent)?}let bytes=serde_json::to_vec_pretty(&p).map_err(|_|AppError::new("Could not save settings."))?;let temp=self.config.with_extension("tmp");std::fs::write(&temp,bytes)?;std::fs::rename(&temp,&self.config)?;*self.prefs.lock().unwrap()=p.clone();Ok(p)}
 pub async fn token(&self)->Result<String>{
  let _serial=self.auth_lock.lock().await;
  let mut session=self.session.lock().await;if !session.access.is_empty()&&session.expires>api::now()+30000{return Ok(session.access.clone())}
  if session.refresh.is_empty(){return Err(AppError::auth("Connect Spotify in GLASS Settings first."))}
  let client_id=self.prefs.lock().unwrap().client_id.clone();
  let response=self.client.post("https://accounts.spotify.com/api/token").form(&[("grant_type","refresh_token"),("refresh_token",&session.refresh),("client_id",&client_id)]).send().await.map_err(|_|AppError::new("Cannot reach Spotify. Check your internet connection."))?;
  if response.status().as_u16()==400||response.status().as_u16()==401{session.access.clear();session.refresh.clear();let _=auth::clear();return Err(AppError::auth("Spotify sign-in expired. Reconnect your account."))}
  if !response.status().is_success(){return Err(AppError::new("Spotify could not refresh the session. Try again shortly."))}
  let data:Value=response.json().await.map_err(|_|AppError::new("Spotify returned an unreadable session."))?;let access=data["access_token"].as_str().filter(|x|!x.is_empty()).ok_or_else(||AppError::auth("Reconnect Spotify to continue."))?.to_string();
  if let Some(refresh)=data["refresh_token"].as_str(){auth::save(&auth::SavedToken{client_id,refresh_token:refresh.into()})?;session.refresh=refresh.into();}
  session.access=access.clone();session.expires=api::now()+data["expires_in"].as_u64().unwrap_or(3600).min(86400)*1000;Ok(access)
 }
 pub async fn request(&self,action:&str,p:&Value)->Result<Value>{
  let request=api::build(action,p)?;let epoch=self.epoch.load(Ordering::SeqCst);let retry=self.retry_until.load(Ordering::SeqCst);if retry>api::now(){return Err(AppError{message:"Spotify is limiting requests. GLASS will wait before trying again.".into(),code:"rate_limit".into(),retry_after:retry.saturating_sub(api::now()).div_ceil(1000)})}
  for attempt in 0..2 {
   let token=self.token().await?;if epoch!=self.epoch.load(Ordering::SeqCst){return Err(AppError::auth("Account changed. Try again."))}
   let mut builder=self.client.request(request.method.clone(),format!("https://api.spotify.com/v1{}",request.path)).bearer_auth(token);if let Some(body)=&request.body{builder=builder.json(body)}
   let response=builder.send().await.map_err(|_|AppError::new("Cannot reach Spotify. Check your internet connection."))?;
   let status=response.status().as_u16();if status==401&&attempt==0{self.session.lock().await.expires=0;continue}
   if status==429{let secs=response.headers().get("retry-after").and_then(|s|s.to_str().ok()).and_then(|s|s.parse::<u64>().ok()).unwrap_or(30).clamp(1,3600);self.retry_until.store(api::now()+secs*1000,Ordering::SeqCst);return Err(AppError{message:format!("Spotify asked GLASS to wait {secs} seconds."),code:"rate_limit".into(),retry_after:secs})}
   if epoch!=self.epoch.load(Ordering::SeqCst){return Err(AppError::auth("Account changed. Refresh this view."))}
   return match status{200..=299=>{if status==204{Ok(Value::Null)}else{response.json().await.map_err(|_|AppError::new("Spotify returned an unreadable response."))}},401=>Err(AppError::auth("Reconnect Spotify to continue.")),403=>Err(AppError::new("Spotify refused this action. Check Premium, developer Users and Access, and whether you can edit this playlist.")),404=>Err(AppError{message:"Open Spotify on your PC and start a song, then choose it under Listen on.".into(),code:"no_device".into(),retry_after:0}),_=>Err(AppError::new("Spotify could not complete the request. Please try again."))}
  }Err(AppError::auth("Reconnect Spotify to continue."))
 }
 pub fn cancel_sleep(&self,message:&str)->Sleep{let mut timer=self.sleep.lock().unwrap();timer.generation+=1;timer.deadline=0;timer.device.clear();timer.message=message.into();timer.clone()}
 pub async fn sign_out(&self)->Result<()>{let _lock=self.auth_lock.lock().await;self.epoch.fetch_add(1,Ordering::SeqCst);*self.session.lock().await=Session::default();self.cancel_sleep("");auth::clear()}
}
pub async fn control(app:AppHandle,action:String)->Result<Value>{let state=app.state::<AppState>();let result=if action=="toggle"{let current=state.request("current",&json!({})).await?;state.request(if current["is_playing"].as_bool().unwrap_or(false){"pause"}else{"play"},&json!({})).await}else{state.request(&action,&json!({})).await};state.player_cache.lock().await.0=0;let _=app.emit("player-refresh",());result}
