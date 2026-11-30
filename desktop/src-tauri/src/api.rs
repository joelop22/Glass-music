use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all="camelCase")]
pub struct AppError { pub message: String, pub code: String, pub retry_after: u64 }
impl AppError {
 pub fn new(message: &str) -> Self { Self {message:message.into(),code:"request_failed".into(),retry_after:0} }
 pub fn auth(message:&str)->Self {Self{message:message.into(),code:"sign_in".into(),retry_after:0}}
}
impl From<std::io::Error> for AppError { fn from(_:std::io::Error)->Self {Self::new("Could not access GLASS local storage or the sign-in connection.")} }
pub type Result<T> = std::result::Result<T, AppError>;
pub fn now() -> u64 {SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis() as u64}
pub struct Request {pub method:reqwest::Method,pub path:String,pub body:Option<Value>}
fn id(v:&Value,key:&str)->Result<String>{let s=text(v,key);if s.len()!=22||!s.bytes().all(|x|x.is_ascii_alphanumeric()){return Err(AppError::new("Choose a valid Spotify item."))}Ok(s.into())}
fn track(v:&Value)->Result<String>{let s=text(v,"uri");let tail=s.strip_prefix("spotify:track:").ok_or_else(||AppError::new("Choose a playable song."))?;id(&json!({"id":tail}),"id")?;Ok(s.into())}
fn encode(s:&str)->String{url::form_urlencoded::byte_serialize(s.as_bytes()).collect()}
pub fn text<'a>(v:&'a Value,key:&str)->&'a str{v[key].as_str().unwrap_or("")}
fn number(v:&Value,key:&str,max:u64)->Result<u64>{v[key].as_u64().filter(|n|*n<=max).ok_or_else(||AppError::new("The playback value is outside the supported range."))}
fn offset(v:&Value)->Result<u64>{if v.get("offset").is_none(){Ok(0)}else{number(v,"offset",100000)}}
pub fn build(action:&str,v:&Value)->Result<Request>{
 use reqwest::Method;
 let mut method=Method::GET;let mut body=None;
 let path=match action {
  "profile"=>"/me".into(),"current"=>"/me/player".into(),"devices"=>"/me/player/devices".into(),"queue"=>"/me/player/queue".into(),"recent"=>"/me/player/recently-played?limit=20".into(),
  "playlists"=>format!("/me/playlists?limit=50&offset={}",offset(v)?),"liked"=>format!("/me/tracks?limit=50&offset={}",offset(v)?),"albums"=>format!("/me/albums?limit=50&offset={}",offset(v)?),
  "playlist"=>format!("/playlists/{}",id(v,"id")?),"playlistItems"=>format!("/playlists/{}/items?limit=50&offset={}",id(v,"id")?,offset(v)?),
  "album"=>format!("/albums/{}",id(v,"id")?),"albumTracks"=>format!("/albums/{}/tracks?limit=50&offset={}",id(v,"id")?,offset(v)?),
  "search"=>{let q=text(v,"query").trim();let kind=text(v,"type");if q.is_empty()||q.chars().count()>180||!matches!(kind,"track"|"album"|"artist"){return Err(AppError::new("Enter a song, album or artist to search."))}format!("/search?q={}&type={}&limit=10&offset={}",encode(q),kind,offset(v)?)},
  "artistAlbums"=>format!("/artists/{}/albums?limit=50&offset={}",id(v,"id")?,offset(v)?),
  "contains"|"like"|"unlike"=>{let uri=track(v)?;if action!="contains"{method=if action=="like"{Method::PUT}else{Method::DELETE};}format!("/me/library{}?uris={}",if action=="contains"{"/contains"}else{""},encode(&uri))},
  "createPlaylist"=>{let name=text(v,"name").trim();let description=text(v,"description").trim();if name.is_empty()||name.chars().count()>100||description.chars().count()>300{return Err(AppError::new("Use a playlist name of 1–100 characters and a description up to 300."))}method=Method::POST;body=Some(json!({"name":name,"description":description,"public":v["public"].as_bool().unwrap_or(false)}));"/me/playlists".into()},
  "addItem"=>{method=Method::POST;body=Some(json!({"uris":[track(v)?]}));format!("/playlists/{}/items",id(v,"id")?)},
  "play"|"pause"=>{method=Method::PUT;format!("/me/player/{action}")},
  "previous"|"next"=>{method=Method::POST;format!("/me/player/{action}")},
  "playTrack"=>{method=Method::PUT;body=Some(json!({"uris":[track(v)?]}));"/me/player/play".into()},
  "playContext"=>{let context=text(v,"context");let (kind,tail)=context.strip_prefix("spotify:").and_then(|s|s.split_once(':')).ok_or_else(||AppError::new("Choose a playlist or album."))?;if !matches!(kind,"album"|"playlist"){return Err(AppError::new("Choose a playlist or album."))}id(&json!({"id":tail}),"id")?;method=Method::PUT;let mut b=json!({"context_uri":context});if v.get("position").is_some(){b["offset"]=json!({"position":number(v,"position",100000)?})}body=Some(b);"/me/player/play".into()},
  "seek"=>{method=Method::PUT;format!("/me/player/seek?position_ms={}",number(v,"position",86400000)?)},
  "volume"=>{method=Method::PUT;format!("/me/player/volume?volume_percent={}",number(v,"volume",100)?)},
  "shuffle"=>{method=Method::PUT;format!("/me/player/shuffle?state={}",v["enabled"].as_bool().ok_or_else(||AppError::new("Choose a shuffle state."))?)},
  "repeat"=>{let repeat=text(v,"mode");if !matches!(repeat,"off"|"context"|"track"){return Err(AppError::new("Choose a repeat mode."))}method=Method::PUT;format!("/me/player/repeat?state={repeat}")},
  "pauseDevice"=>{let device=text(v,"device");if device.is_empty()||device.len()>128||!device.bytes().all(|b|b.is_ascii_alphanumeric()||b==b'_'||b==b'-'){return Err(AppError::new("Choose an available Spotify device."))}method=Method::PUT;format!("/me/player/pause?device_id={device}")},
  "transfer"=>{let device=text(v,"device");if device.is_empty()||device.len()>128||!device.bytes().all(|b|b.is_ascii_alphanumeric()||b==b'_'||b==b'-'){return Err(AppError::new("Choose an available Spotify device."))}method=Method::PUT;body=Some(json!({"device_ids":[device],"play":false}));"/me/player".into()},
  "enqueue"=>{method=Method::POST;format!("/me/player/queue?uri={}",encode(&track(v)?))},
  _=>return Err(AppError::new("Unsupported Spotify command."))
 };Ok(Request{method,path,body})
}
#[derive(Clone,Serialize,Deserialize)]
#[serde(default,rename_all="camelCase")]
pub struct Preferences {pub client_id:String,pub hue:u16,pub reduce_effects:bool,pub close_to_tray:bool,pub always_on_top:bool}
impl Default for Preferences{fn default()->Self{Self{client_id:String::new(),hue:190,reduce_effects:true,close_to_tray:true,always_on_top:true}}}
impl Preferences{pub fn validate(&self)->Result<()>{if !self.client_id.is_empty()&&!valid_client(&self.client_id){return Err(AppError::new("Paste the 32-character Spotify Client ID, not a Client Secret."))}if self.hue>359{return Err(AppError::new("Choose an accent between 0 and 359."))}Ok(())}}
pub fn valid_client(id:&str)->bool{id.len()==32&&id.bytes().all(|x|x.is_ascii_hexdigit())}
pub fn timer_minutes(value:u64)->Result<u64>{if !(1..=720).contains(&value){return Err(AppError::new("Set a sleep timer between 1 and 720 minutes."))}Ok(value*60000)}
#[cfg(test)]mod tests{use super::*;
 #[test]fn current_endpoints_and_search_limit(){assert_eq!(build("like",&json!({"uri":"spotify:track:1234567890123456789012"})).unwrap().path,"/me/library?uris=spotify%3Atrack%3A1234567890123456789012");assert!(build("playlistItems",&json!({"id":"1234567890123456789012"})).unwrap().path.contains("/items?"));assert!(build("search",&json!({"query":"Queen & me","type":"track"})).unwrap().path.contains("limit=10"));}
 #[test]fn reject_untrusted_paths_and_ranges(){for (action,p) in [("playlist",json!({"id":"../../me"})),("search",json!({"query":"x","type":"track&x=y"})),("volume",json!({"volume":101})),("seek",json!({"position":-1})),("playTrack",json!({"uri":"https://example.com"})),("playContext",json!({"context":"spotify:user:x"}))]{assert!(build(action,&p).is_err())}}
 #[test]fn playlist_validation(){assert!(build("createPlaylist",&json!({"name":"  "})).is_err());let r=build("createPlaylist",&json!({"name":"Evening drive"})).unwrap();assert_eq!(r.path,"/me/playlists");assert_eq!(r.body.unwrap()["public"],false)}
 #[test]fn timer_bounds(){assert_eq!(timer_minutes(1).unwrap(),60000);assert_eq!(timer_minutes(720).unwrap(),43200000);assert!(timer_minutes(0).is_err());assert!(timer_minutes(721).is_err());}
 #[test]fn prefs_validation(){let mut p=Preferences::default();assert!(p.validate().is_ok());p.client_id="secret".into();assert!(p.validate().is_err());p.client_id="a".repeat(32);p.hue=360;assert!(p.validate().is_err());}
}
