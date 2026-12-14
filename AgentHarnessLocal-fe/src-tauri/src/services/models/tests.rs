use super::{connections::{check_connection,check_model},types::{ConnectionConfig,ModelProbeRequest}};
use serde_json::{json,Value};
use std::{io::{Read,Write},net::TcpListener,sync::mpsc,thread,time::Duration};

pub(super) fn connection(base_url:String,protocol:&str)->ConnectionConfig{ConnectionConfig{protocol:protocol.into(),base_url,auth:"none".into(),api_key:String::new()}}
pub(super) fn fixture(status:&str,body:Value)->(String,mpsc::Receiver<String>,thread::JoinHandle<()>){fixtures(vec![(status.to_string(),body)])}
fn fixtures(responses:Vec<(String,Value)>)->(String,mpsc::Receiver<String>,thread::JoinHandle<()>){
 let listener=TcpListener::bind("127.0.0.1:0").unwrap();let address=format!("http://{}",listener.local_addr().unwrap());let (tx,rx)=mpsc::channel();
 let handle=thread::spawn(move||{for(status,body)in responses{let(mut stream,_)=listener.accept().unwrap();stream.set_read_timeout(Some(Duration::from_secs(4))).unwrap();let mut data=Vec::new();let mut buf=[0;4096];loop{let n=stream.read(&mut buf).unwrap();if n==0{break;}data.extend_from_slice(&buf[..n]);if let Some(end)=data.windows(4).position(|w|w==b"\r\n\r\n"){let headers=String::from_utf8_lossy(&data[..end]).to_lowercase();let len=headers.lines().find_map(|l|l.strip_prefix("content-length:").and_then(|v|v.trim().parse::<usize>().ok())).unwrap_or(0);if data.len()>=end+4+len{break;}}}tx.send(String::from_utf8(data).unwrap()).unwrap();let body=body.to_string();write!(stream,"HTTP/1.1 {status}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",body.len()).unwrap();}});(address,rx,handle)
}
#[test]
fn openai_connection_uses_api_prefix_and_bearer_auth(){
 let (base,request,server)=fixture("200 OK",json!({"data":[{"id":"custom/model"}]}));let mut config=connection(format!("{base}/gateway/v1/"),"OpenAI-compatible");config.auth="bearer".into();config.api_key="test-only-key".into();
 let result=check_connection(&config).unwrap();assert_eq!(result.model_id,None);let text=request.recv_timeout(Duration::from_secs(4)).unwrap();assert!(text.starts_with("GET /gateway/v1/models "));assert!(text.to_lowercase().contains("authorization: bearer test-only-key"));server.join().unwrap();
}
#[test]
fn each_adapter_calls_the_exact_manual_model_id(){
 for(protocol,path,response)in [("openai","/v1/chat/completions",json!({"choices":[{"message":{"role":"assistant","content":"OK"},"finish_reason":"stop"}]})),("ollama","/api/chat",json!({"message":{"role":"assistant","content":"OK"},"done":true})),("anthropic","/v1/messages",json!({"type":"message","role":"assistant","content":[{"type":"text","text":"OK"}],"stop_reason":"end_turn"}))]{
  let(base,request,server)=fixture("200 OK",response);let mut config=connection(base,protocol);if protocol=="anthropic"{config.auth="api-key".into();config.api_key="fixture-token".into();}
  let result=check_model(&ModelProbeRequest{connection:config,model_id:"Other publisher / arbitrary-ID:8b".into()},None).unwrap();assert_eq!(result.model_id.as_deref(),Some("Other publisher / arbitrary-ID:8b"));let text=request.recv_timeout(Duration::from_secs(4)).unwrap();assert!(text.starts_with(&format!("POST {path} ")));let value:Value=serde_json::from_str(text.split("\r\n\r\n").nth(1).unwrap()).unwrap();assert_eq!(value["model"],"Other publisher / arbitrary-ID:8b");assert_eq!(value["stream"],false);assert!(!text.contains("tool_calls"));if protocol=="anthropic"{assert!(text.to_lowercase().contains("x-api-key: fixture-token"));assert!(text.to_lowercase().contains("anthropic-version:"));}server.join().unwrap();
 }
}
#[test]
fn auth_errors_and_malformed_success_never_expose_server_body_or_key(){
 for(status,body,code)in [("401 Unauthorized",json!({"error":"SECRET fixture-token"}),"authentication"),("200 OK",json!({"error":"SECRET fixture-token"}),"invalid_response")]{let(base,request,server)=fixture(status,body);let error=check_connection(&connection(base,"openai")).unwrap_err();assert_eq!(error.code,code);let text=serde_json::to_string(&error).unwrap();assert!(!text.contains("SECRET"));assert!(!text.contains("fixture-token"));request.recv_timeout(Duration::from_secs(4)).unwrap();server.join().unwrap();}
}
#[test]
fn unknown_format_and_unsafe_urls_fail_without_network(){
 for(config,code)in [(connection("http://127.0.0.1:1".into(),"unknown-format"),"unsupported_format"),(connection("file:///tmp/model".into(),"openai"),"invalid_config"),(connection("http://user:secret@localhost".into(),"openai"),"invalid_config"),(connection("http://localhost/?token=secret".into(),"openai"),"invalid_config")]{assert_eq!(check_connection(&config).unwrap_err().code,code);}
}
#[test]
fn redirect_is_not_followed_and_model_errors_do_not_report_success(){
 let(base,request,server)=fixture("302 Found",json!({}));assert_eq!(check_connection(&connection(base,"openai")).unwrap_err().code,"redirect");request.recv_timeout(Duration::from_secs(4)).unwrap();server.join().unwrap();
 let(base,request,server)=fixture("200 OK",json!({"choices":[]}));let error=check_model(&ModelProbeRequest{connection:connection(base,"openai"),model_id:"missing".into()},None).unwrap_err();assert_eq!(error.code,"invalid_response");request.recv_timeout(Duration::from_secs(4)).unwrap();server.join().unwrap();
}
#[test]
fn response_size_and_read_timeout_are_bounded(){
 use super::{http,types::Protocol};
 let listener=TcpListener::bind("127.0.0.1:0").unwrap();let base=format!("http://{}",listener.local_addr().unwrap());
 let server=thread::spawn(move||{let(mut stream,_)=listener.accept().unwrap();let mut buf=[0;4096];let _=stream.read(&mut buf);let _=write!(stream,"HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",crate::config::MODEL_RESPONSE_BYTES+1);});
 assert_eq!(check_connection(&connection(base,"openai")).unwrap_err().code,"response_too_large");server.join().unwrap();
 let listener=TcpListener::bind("127.0.0.1:0").unwrap();let base=format!("http://{}",listener.local_addr().unwrap());
 let server=thread::spawn(move||{let(mut stream,_)=listener.accept().unwrap();let mut buf=[0;4096];let _=stream.read(&mut buf);let _=write!(stream,"HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: 11\r\nConnection: close\r\n\r\n");let _=stream.flush();thread::sleep(Duration::from_millis(350));});
 let config=connection(base,"openai");let client=http::client_with_timeout(Duration::from_millis(80)).unwrap();let url=http::endpoint(&reqwest::Url::parse(&config.base_url).unwrap(),Protocol::OpenAi,false);let error=http::request(&client,&config,Protocol::OpenAi,url,None).unwrap_err();assert_eq!(error.code,"timeout");server.join().unwrap();
}
#[test]
fn empty_model_and_header_injection_are_rejected_before_network(){
 let request=ModelProbeRequest{connection:connection("http://127.0.0.1:1".into(),"ollama"),model_id:" \n ".into()};assert_eq!(check_model(&request,None).unwrap_err().code,"invalid_model");
 let mut config=connection("http://127.0.0.1:1".into(),"openai");config.auth="bearer".into();config.api_key="secret\r\nx-injected: yes".into();assert_eq!(check_connection(&config).unwrap_err().code,"invalid_auth");
}

#[test]
fn token_parameter_fallback_only_retries_an_explicit_rejection(){
 let(base,requests,server)=fixtures(vec![("400 Bad Request".into(),json!({"error":{"param":"max_tokens","code":"unsupported_parameter","message":"Use max_completion_tokens"}})),("200 OK".into(),json!({"choices":[{"message":{"role":"assistant","content":"OK"},"finish_reason":"stop"}]}))]);
 let request=ModelProbeRequest{connection:connection(base,"openai"),model_id:"manual-id".into()};assert!(check_model(&request,None).is_ok());
 let first=requests.recv_timeout(Duration::from_secs(4)).unwrap();let second=requests.recv_timeout(Duration::from_secs(4)).unwrap();let parse=|text:&str|serde_json::from_str::<Value>(text.split("\r\n\r\n").nth(1).unwrap()).unwrap();
 assert_eq!(parse(&first)["max_tokens"],crate::config::MODEL_PROBE_TOKENS);assert!(parse(&first).get("max_completion_tokens").is_none());assert_eq!(parse(&second)["max_completion_tokens"],crate::config::MODEL_PROBE_TOKENS);assert!(parse(&second).get("max_tokens").is_none());server.join().unwrap();
}
#[test]
fn ollama_existing_api_prefix_and_empty_catalog_are_valid(){
 for prefix in ["","/api/"]{let(base,request,server)=fixture("200 OK",json!({"models":[]}));assert!(check_connection(&connection(format!("{base}{prefix}"),"Ollama")).is_ok());assert!(request.recv_timeout(Duration::from_secs(4)).unwrap().starts_with("GET /api/tags "));server.join().unwrap();}
}
