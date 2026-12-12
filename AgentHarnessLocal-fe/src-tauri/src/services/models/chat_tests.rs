use super::{chat_adapters,chat_history,chat_network,chat_runtime::{ChatRuntime,wait_for_reply},chat_types::{ChatEndpoint,ChatTurn},types::Protocol,tests::{fixture,connection}};
use serde_json::{json,Value};
use std::time::Duration;
fn endpoint(base:String,protocol:&str)->ChatEndpoint{ChatEndpoint{connection:connection(base,protocol),model_id:"publisher/manual-model:8b".into(),model_name:"My model".into(),supports_thinking:true}}
#[test]
fn text_history_preserves_roles_and_explicitly_attached_utf8_code(){
 let rows=chat_history::messages(&json!({"messages":[{"role":"user","content":"First"},{"role":"assistant","content":"Answer"},{"role":"user","content":"Read this","attachments":[{"files":[{"name":"app.ts","data":"Y29uc3QgeCA9IDE7"}]}]}]})).unwrap();assert_eq!(rows.len(),3);assert_eq!(rows[1].role,"assistant");assert!(rows[2].content.contains("const x = 1;"));
 assert_eq!(chat_history::messages(&json!({"messages":[{"role":"user","content":"x","attachments":[{"files":[{"data":"AA=="}]}]}]})).err().unwrap().code,"attachments");
 assert_eq!(chat_history::messages(&json!({"messages":[{"role":"assistant","content":"Already answered"}]})).err().unwrap().code,"invalid_history");
}
#[tokio::test]
async fn real_chat_posts_full_history_and_parses_all_three_protocols(){
 let messages=vec![ChatTurn{role:"user".into(),content:"First turn".into()},ChatTurn{role:"assistant".into(),content:"Previous reply".into()},ChatTurn{role:"user".into(),content:"Continue".into()}];
 for(protocol,format,response,path)in [(Protocol::OpenAi,"openai",json!({"choices":[{"message":{"role":"assistant","content":"Actual answer","reasoning_content":"API reasoning"}}]}),"/v1/chat/completions"),(Protocol::Ollama,"ollama",json!({"done":true,"message":{"role":"assistant","content":"Actual answer","thinking":"API reasoning"}}),"/api/chat"),(Protocol::Anthropic,"anthropic",json!({"type":"message","role":"assistant","content":[{"type":"thinking","thinking":"API reasoning"},{"type":"text","text":"Actual answer"}]}),"/v1/messages")]{
  let(base,requests,server)=fixture("200 OK",response);let endpoint=endpoint(base,format);let result=chat_network::send(&endpoint,&messages,true).await.unwrap();assert_eq!(result.content,"Actual answer");assert_eq!(result.thinking.as_deref(),Some("API reasoning"));assert_eq!(result.model_id,"publisher/manual-model:8b");
  let text=requests.recv_timeout(Duration::from_secs(4)).unwrap();assert!(text.starts_with(&format!("POST {path} ")));let body:Value=serde_json::from_str(text.split("\r\n\r\n").nth(1).unwrap()).unwrap();assert_eq!(body["messages"].as_array().unwrap().len(),3);assert_eq!(body["messages"][1]["content"],"Previous reply");assert_eq!(body["model"],"publisher/manual-model:8b");assert_eq!(body["stream"],true);assert!(body.get("tools").is_none());match protocol{Protocol::Ollama=>assert_eq!(body["think"],true),Protocol::OpenAi=>assert_eq!(body["reasoning_effort"],"medium"),Protocol::Anthropic=>assert_eq!(body["thinking"]["type"],"adaptive")};server.join().unwrap();
 }
}
#[tokio::test]
async fn lease_prevents_double_send_and_cancellation_wins_over_late_reply(){
 let runtime=ChatRuntime::default();runtime.begin("main","session","request",endpoint("http://localhost:1".into(),"openai"),false).unwrap();assert_eq!(runtime.begin("chat","session","other",endpoint("http://localhost:1".into(),"openai"),false).unwrap_err().code,"busy");
 assert!(runtime.take("chat","session","request").is_err());let(_,_,cancel)=runtime.take("main","session","request").unwrap();assert!(runtime.take("main","session","request").is_err());runtime.cancel("main","session","request").unwrap();let result=wait_for_reply(cancel,async{Ok::<_,super::types::ProbeError>("late reply")}).await;assert_eq!(result.unwrap_err().code,"cancelled");assert!(runtime.snapshot().is_empty());
}
#[test]
fn thinking_off_and_no_tool_calls_are_explicit_in_chat_bodies(){let endpoint=endpoint("http://localhost".into(),"openai");let messages=[ChatTurn{role:"user".into(),content:"Hello".into()}];assert_eq!(chat_adapters::body(Protocol::OpenAi,&endpoint,&messages,false)["reasoning_effort"],"none");assert_eq!(chat_adapters::body(Protocol::Ollama,&endpoint,&messages,false)["think"],false);assert!(chat_adapters::body(Protocol::Anthropic,&endpoint,&messages,false).get("thinking").is_none());}
#[tokio::test]
async fn stop_aborts_an_http_response_that_has_started_but_is_still_waiting(){
 use std::{io::{Read,Write},net::TcpListener,sync::{Arc,mpsc},thread};
 let listener=TcpListener::bind("127.0.0.1:0").unwrap();let base=format!("http://{}",listener.local_addr().unwrap());let(tx,rx)=mpsc::channel();
 let server=thread::spawn(move||{let(mut socket,_)=listener.accept().unwrap();let mut bytes=[0;8192];let _=socket.read(&mut bytes);let _=write!(socket,"HTTP/1.1 200 OK\r\nContent-Length: 1000\r\nContent-Type: application/json\r\n\r\n");let _=socket.flush();tx.send(()).unwrap();thread::sleep(Duration::from_millis(350));});
 let runtime=Arc::new(ChatRuntime::default());runtime.begin("main","s","r",endpoint(base,"openai"),false).unwrap();let(endpoint,thinking,cancel)=runtime.take("main","s","r").unwrap();
 let task=tokio::spawn(async move{wait_for_reply(cancel,chat_network::send(&endpoint,&[ChatTurn{role:"user".into(),content:"Hi".into()}],thinking)).await});
 tokio::task::spawn_blocking(move||rx.recv_timeout(Duration::from_secs(3)).unwrap()).await.unwrap();runtime.cancel("main","s","r").unwrap();let result=tokio::time::timeout(Duration::from_millis(200),task).await.unwrap().unwrap();assert_eq!(result.unwrap_err().code,"cancelled");server.join().unwrap();
}
#[tokio::test]
async fn unsupported_thinking_off_is_reported_without_silently_enabling_reasoning(){
 let(base,request,server)=fixture("400 Bad Request",json!({"error":{"param":"reasoning_effort","code":"unsupported_value","message":"none is unsupported"}}));
 let error=chat_network::send(&endpoint(base,"openai"),&[ChatTurn{role:"user".into(),content:"Hi".into()}],false).await.unwrap_err();assert_eq!(error.code,"thinking");request.recv_timeout(Duration::from_secs(3)).unwrap();server.join().unwrap();
}
#[test]
fn stop_returns_even_throttled_text_and_keeps_lease_until_partial_is_saved(){
 use super::stream_decoder::StreamChunk;
 let runtime=ChatRuntime::default();runtime.begin("main","s","r",endpoint("http://localhost:1".into(),"openai"),false).unwrap();
 runtime.set_parent("main","s","r","user-1".into()).unwrap();
 runtime.append("main","s","r",StreamChunk{content:"Xin ".into(),thinking:"Reason".into()});runtime.append("main","s","r",StreamChunk{content:"chào".into(),thinking:String::new()});
 assert!(runtime.abort("other","s","r").unwrap().is_none());let partial=runtime.abort("main","s","r").unwrap().unwrap();assert_eq!(partial.content,"Xin chào");assert_eq!(partial.thinking,"Reason");assert_eq!(partial.sequence,2);
 assert!(runtime.append("main","s","r",StreamChunk{content:"late".into(),thinking:String::new()}).is_none());assert_eq!(runtime.snapshot().len(),1);assert!(runtime.take("main","s","r").is_err());runtime.cancel("main","s","r").unwrap();assert!(runtime.snapshot().is_empty());
}
#[tokio::test]
async fn http_stream_delivers_text_before_server_finishes(){
 use std::{io::{Read,Write},net::TcpListener,sync::mpsc,thread};
 let listener=TcpListener::bind("127.0.0.1:0").unwrap();let base=format!("http://{}",listener.local_addr().unwrap());let(tx,rx)=mpsc::channel();
 let server=thread::spawn(move||{let(mut socket,_)=listener.accept().unwrap();let mut bytes=[0;8192];socket.read(&mut bytes).unwrap();let first="data: {\"choices\":[{\"delta\":{\"content\":\"First\"}}]}\n\n";let end="data: [DONE]\n\n";write!(socket,"HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nContent-Length: {}\r\n\r\n{}",first.len()+end.len(),first).unwrap();socket.flush().unwrap();rx.recv_timeout(Duration::from_secs(3)).unwrap();socket.write_all(end.as_bytes()).unwrap();});
 let result=chat_network::send_stream(&endpoint(base,"openai"),&[ChatTurn{role:"user".into(),content:"Hi".into()}],false,move|chunk|{assert_eq!(chunk.content,"First");tx.send(()).unwrap();}).await.unwrap();assert_eq!(result.content,"First");server.join().unwrap();
}
#[test]
fn regenerate_sends_history_without_last_answer_but_does_not_change_saved_value(){
 let value=json!({"messages":[{"id":"u","role":"user","content":"Question"},{"id":"a","role":"assistant","content":"Old answer"}]});
 let turns=chat_history::for_generation(&value,Some("a")).unwrap();assert_eq!(turns.len(),1);assert_eq!(turns[0].content,"Question");assert_eq!(value["messages"][1]["content"],"Old answer");assert!(chat_history::for_generation(&value,Some("wrong-id")).is_err());
}
#[test]
fn thinking_time_advances_then_freezes_when_answer_starts(){
 use super::stream_decoder::StreamChunk;
 let runtime=ChatRuntime::default();runtime.begin("main","s","r",endpoint("http://localhost:1".into(),"openai"),true).unwrap();
 runtime.append("main","s","r",StreamChunk{content:String::new(),thinking:"Reason".into()});std::thread::sleep(Duration::from_millis(10));
 let during=runtime.partial("main","s","r").unwrap().thinking_ms.unwrap();assert!(during>=5);
 runtime.append("main","s","r",StreamChunk{content:"Answer".into(),thinking:String::new()});let finished=runtime.partial("main","s","r").unwrap().thinking_ms;std::thread::sleep(Duration::from_millis(10));assert_eq!(runtime.partial("main","s","r").unwrap().thinking_ms,finished);
}
#[tokio::test]
async fn an_active_chat_stream_keeps_running_beyond_the_old_total_deadline(){
 use std::{io::{Read,Write},net::TcpListener,sync::mpsc,thread};
 let listener=TcpListener::bind("127.0.0.1:0").unwrap();let base=format!("http://{}",listener.local_addr().unwrap());let(finish,wait_finish)=mpsc::channel();
 let server=thread::spawn(move||{let(mut socket,_)=listener.accept().unwrap();socket.set_read_timeout(Some(Duration::from_secs(5))).unwrap();let mut request=Vec::new();let mut buffer=[0;4096];loop{let n=socket.read(&mut buffer).unwrap();if n==0{break;}request.extend_from_slice(&buffer[..n]);if let Some(end)=request.windows(4).position(|v|v==b"\r\n\r\n"){let headers=String::from_utf8_lossy(&request[..end]).to_lowercase();let len=headers.lines().find_map(|line|line.strip_prefix("content-length:").and_then(|v|v.trim().parse::<usize>().ok())).unwrap_or(0);if request.len()>=end+4+len{break;}}}
  let first="data: {\"choices\":[{\"delta\":{\"content\":\"Still working\"}}]}\n\n";let last="data: [DONE]\n\n";write!(socket,"HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nContent-Length: {}\r\n\r\n{}",first.len()+last.len(),first).unwrap();socket.flush().unwrap();wait_finish.recv_timeout(Duration::from_secs(5)).unwrap();let _=socket.write_all(last.as_bytes());
 });
 let(first,received)=tokio::sync::oneshot::channel();let mut first=Some(first);
 let task=tokio::spawn(async move{chat_network::send_stream(&endpoint(base,"openai"),&[ChatTurn{role:"user".into(),content:"Write code".into()}],false,move|_|{if let Some(first)=first.take(){let _=first.send(());}}).await});
 tokio::time::timeout(Duration::from_secs(5),received).await.unwrap().unwrap();
 tokio::time::pause();tokio::time::advance(Duration::from_secs(600)).await;for _ in 0..5{tokio::task::yield_now().await;}let ended_early=task.is_finished();tokio::time::resume();
 finish.send(()).unwrap();let result=tokio::time::timeout(Duration::from_secs(2),task).await.unwrap().unwrap();server.join().unwrap();assert!(!ended_early,"Active stream was killed by a total response deadline");assert_eq!(result.unwrap().content,"Still working");
}
