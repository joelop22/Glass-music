use crate::api::{AppError, Result};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use rand::{rngs::OsRng, RngCore};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tokio::{io::{AsyncReadExt, AsyncWriteExt}, net::TcpListener};

pub const REDIRECT:&str="http://127.0.0.1:43821/callback";
pub const SCOPES:&str="user-read-private user-read-playback-state user-modify-playback-state user-read-currently-playing user-read-recently-played user-library-read user-library-modify playlist-read-private playlist-read-collaborative playlist-modify-private playlist-modify-public";
pub fn random()->String{let mut bytes=[0u8;48];OsRng.fill_bytes(&mut bytes);URL_SAFE_NO_PAD.encode(bytes)}
pub fn challenge(verifier:&str)->String{URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()))}
pub fn authorize(client:&str,state:&str,verifier:&str)->String{let mut u=url::Url::parse("https://accounts.spotify.com/authorize").unwrap();u.query_pairs_mut().extend_pairs([("client_id",client),("response_type","code"),("redirect_uri",REDIRECT),("code_challenge_method","S256"),("code_challenge",&challenge(verifier)),("state",state),("scope",SCOPES)]);u.into()}
pub fn callback(request:&str,state:&str)->Result<String>{let line=request.lines().next().unwrap_or("");let mut parts=line.split_whitespace();if parts.next()!=Some("GET"){return Err(AppError::new("Invalid sign-in callback."))}let path=parts.next().unwrap_or("");if !path.starts_with("/callback?"){return Err(AppError::new("Invalid sign-in callback."))}let url=url::Url::parse(&format!("http://127.0.0.1:43821{path}")).map_err(|_|AppError::new("Invalid sign-in callback."))?;let fields:Vec<_>=url.query_pairs().collect();let states:Vec<_>=fields.iter().filter(|(k,_)|k=="state").collect();if states.len()!=1||states[0].1!=state{return Err(AppError::new("Sign-in state could not be verified."))}if fields.iter().any(|(k,_)|k=="error"){return Err(AppError::auth("Spotify sign-in was cancelled or denied."))}let codes:Vec<_>=fields.iter().filter(|(k,_)|k=="code").collect();if codes.len()!=1||codes[0].1.is_empty()||codes[0].1.len()>4096{return Err(AppError::new("Spotify did not return a valid sign-in code."))}Ok(codes[0].1.to_string())}
pub async fn receive(listener:TcpListener,state:String)->Result<String>{
 let wait=async move {loop{let (mut socket,_)=listener.accept().await?;let mut bytes=Vec::new();let mut part=[0u8;1024];
  let read=tokio::time::timeout(std::time::Duration::from_secs(3),async{while bytes.len()<8192{let n=socket.read(&mut part).await?;if n==0{break}bytes.extend_from_slice(&part[..n]);if bytes.windows(4).any(|x|x==b"\r\n\r\n"){break}}Ok::<(),std::io::Error>(())}).await;
  let result=if matches!(read,Ok(Ok(()))){callback(&String::from_utf8_lossy(&bytes),&state)}else{Err(AppError::new("Invalid sign-in callback."))};
  let valid=result.is_ok()||matches!(&result,Err(e) if e.code=="sign_in");let (status,message)=if valid{("200 OK","You can return to GLASS. This window can be closed.")}else{("400 Bad Request","This callback was not accepted. Return to Spotify to complete sign-in.")};
  let body=format!("<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width'><title>GLASS</title><body style='background:#08090d;color:#fff;font:18px system-ui;padding:12vh 10vw'><h1>GLASS</h1><p>{message}</p>");let response=format!("HTTP/1.1 {status}\r\nContent-Type: text/html; charset=utf-8\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nContent-Security-Policy: default-src 'none'; style-src 'unsafe-inline'\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",body.len());let _=tokio::time::timeout(std::time::Duration::from_secs(2),socket.write_all(response.as_bytes())).await;
  if valid{return result}
 }};
 tokio::time::timeout(std::time::Duration::from_secs(180),wait).await.map_err(|_|AppError::new("Sign-in timed out. Try Connect Spotify again."))?
}
#[derive(Serialize,Deserialize)]pub struct SavedToken {pub client_id:String,pub refresh_token:String}
#[cfg(windows)]pub fn save(token:&SavedToken)->Result<()>{keyring::Entry::new("in.joel.glass.desktop","spotify").and_then(|entry|entry.set_password(&serde_json::to_string(token).unwrap())).map_err(|_|AppError::new("Windows Credential Manager could not save the Spotify session. Sign-in was not stored."))}
#[cfg(windows)]pub fn load()->Result<Option<SavedToken>>{match keyring::Entry::new("in.joel.glass.desktop","spotify").and_then(|entry|entry.get_password()){Ok(s)=>serde_json::from_str(&s).map(Some).map_err(|_|AppError::auth("The saved Spotify session needs reconnecting.")),Err(keyring::Error::NoEntry)=>Ok(None),Err(_)=>Err(AppError::new("Windows Credential Manager is unavailable. Reconnect Spotify."))}}
#[cfg(windows)]pub fn clear()->Result<()>{match keyring::Entry::new("in.joel.glass.desktop","spotify").and_then(|entry|entry.delete_credential()){Ok(())|Err(keyring::Error::NoEntry)=>Ok(()),Err(_)=>Err(AppError::new("Windows could not remove the saved Spotify credential. Try disconnecting again."))}}
#[cfg(not(windows))]pub fn save(_: &SavedToken)->Result<()>{Err(AppError::new("This build supports secure sign-in on Windows only."))}
#[cfg(not(windows))]pub fn load()->Result<Option<SavedToken>>{Ok(None)}
#[cfg(not(windows))]pub fn clear()->Result<()>{Ok(())}
#[cfg(test)]mod tests{use super::*;
 #[test]fn pkce_vector(){assert_eq!(challenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"),"E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");assert_ne!(random(),random());}
 #[test]fn callback_requires_state_and_path(){assert_eq!(callback("GET /callback?state=one&code=abc HTTP/1.1\r\n", "one").unwrap(),"abc");for p in ["/callback?state=two&code=x","/callback?state=one&state=one&code=x","/wrong?state=one&code=x","/callback?code=x","/callback?state=one&code=a&code=b"]{assert!(callback(&format!("GET {p} HTTP/1.1"),"one").is_err())}assert_eq!(callback("GET /callback?state=one&error=access_denied HTTP/1.1","one").unwrap_err().code,"sign_in");}
 #[test]fn authorize_uses_pkce_without_secret(){let url=url::Url::parse(&authorize(&"a".repeat(32),"state","verifier")).unwrap();let p:std::collections::HashMap<_,_>=url.query_pairs().collect();assert_eq!(p["redirect_uri"],REDIRECT);assert_eq!(p["code_challenge_method"],"S256");assert!(!p.contains_key("client_secret"));}
}
