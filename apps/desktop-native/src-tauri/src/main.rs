#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use reqwest::{Client,redirect::Policy};
use serde::Serialize;
use serde_json::Value;
use std::time::Duration;
const ORIGIN:&str="https://isusu-demo.lightworldtech.com/api/nest";
const MAX_RESPONSE:usize=2*1024*1024;
#[derive(Serialize)]
struct ApiResult { status:u16, body:String }
fn valid_route(path:&str,method:&str)->bool {
    match (method,path) {
        ("POST","/auth/login"|"/auth/logout")=>true,
        ("GET","/wallets"|"/transactions?limit=30"|"/loans"|"/susu/groups")=>true,
        ("GET",p)=>p.strip_prefix("/loans/").and_then(|v|v.strip_suffix("/schedule")).is_some_and(|id|!id.is_empty()&&id.len()<=100&&id.bytes().all(|c|c.is_ascii_alphanumeric()||c==b'-'||c==b'_')),
        _=>false,
    }
}
fn valid_login(body:&Value)->bool{
    let Some(obj)=body.as_object() else{return false};
    let Some(phone)=obj.get("phone").and_then(Value::as_str) else{return false};
    let Some(pin)=obj.get("pin").and_then(Value::as_str) else{return false};
    obj.len()==2&&(9..=20).contains(&phone.len())&&phone.bytes().all(|c|c.is_ascii_digit()||c==b'+'||c==b' ')&&(4..=6).contains(&pin.len())&&pin.bytes().all(|c|c.is_ascii_digit())
}
#[tauri::command]
async fn customer_api(path:String,method:String,token:Option<String>,body:Option<Value>)->Result<ApiResult,String>{
    if !valid_route(&path,&method){return Err("Unsupported customer request".into());}
    let login=path=="/auth/login";
    if login {if token.is_some()||!body.as_ref().is_some_and(valid_login){return Err("Invalid login request".into());}}
    else {if !token.as_ref().is_some_and(|t|!t.is_empty()&&t.len()<=2048&&t.bytes().all(|c|c.is_ascii_alphanumeric()||c==b'-'||c==b'_'||c==b'.')){return Err("Invalid session".into());}if path=="/auth/logout"{if !body.as_ref().and_then(Value::as_object).is_some_and(|v|v.is_empty()){return Err("Invalid logout request".into());}}else if body.is_some(){return Err("Unexpected request body".into());}}
    let client=Client::builder().https_only(true).redirect(Policy::none()).timeout(Duration::from_secs(10)).no_proxy().build().map_err(|_|"Unable to initialize connection".to_string())?;
    let url=format!("{ORIGIN}{path}");
    let mut request=if method=="GET"{client.get(url)}else{client.post(url)};
    request=request.header("Accept","application/json");
    if let Some(t)=token{request=request.bearer_auth(t);}
    if let Some(b)=body{request=request.json(&b);}
    let mut response=request.send().await.map_err(|_|"Unable to confirm server response".to_string())?;
    let status=response.status().as_u16();
    if (300..400).contains(&status)||response.content_length().is_some_and(|n|n>MAX_RESPONSE as u64){return Err("Unexpected server response".into());}
    let mut bytes=Vec::new();
    while let Some(chunk)=response.chunk().await.map_err(|_|"Unable to read server response".to_string())?{if bytes.len()+chunk.len()>MAX_RESPONSE{return Err("Response exceeds supported size".into());}bytes.extend_from_slice(&chunk);}
    let body=String::from_utf8(bytes).map_err(|_|"Invalid response encoding".to_string())?;
    Ok(ApiResult{status,body})
}
fn main(){tauri::Builder::default().invoke_handler(tauri::generate_handler![customer_api]).run(tauri::generate_context!()).expect("desktop startup failed");}
#[cfg(test)] mod tests {use super::*;#[test]fn exact_paths_only(){for path in ["/wallets","/transactions?limit=30","/loans","/loans/qa_123/schedule","/susu/groups"]{assert!(valid_route(path,"GET"));assert!(!valid_route(path,"POST"));}for path in ["/wallets/","/loans/../schedule","/loans/%2e%2e/schedule","/loans/a/b/schedule","/transactions?limit=10000","/loans/apply","/susu/contribute","/api/payments/config","https://example.invalid"]{assert!(!valid_route(path,"GET"));assert!(!valid_route(path,"POST"));}assert!(valid_route("/auth/login","POST"));assert!(valid_route("/auth/logout","POST"));}#[test]fn login_shape(){assert!(valid_login(&serde_json::json!({"phone":"0240000000","pin":"123456"})));assert!(!valid_login(&serde_json::json!({"phone":"0240000000","pin":"123456","other":true})));assert!(!valid_login(&serde_json::json!({"phone":"0240000000","pin":"abcd"})));}}
