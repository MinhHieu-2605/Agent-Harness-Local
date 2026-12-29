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
 let messages=vec![ChatTurn{role:"user".into(),content:"First turn".into(), code_mode: false},ChatTurn{role:"assistant".into(),content:"Previous reply".into(), code_mode: false},ChatTurn{role:"user".into(),content:"Continue".into(), code_mode: false}];
 for(protocol,format,response,path)in [(Protocol::OpenAi,"openai",json!({"choices":[{"message":{"role":"assistant","content":"Actual answer","reasoning_content":"API reasoning"}}]}),"/v1/chat/completions"),(Protocol::Ollama,"ollama",json!({"done":true,"message":{"role":"assistant","content":"Actual answer","thinking":"API reasoning"}}),"/api/chat"),(Protocol::Anthropic,"anthropic",json!({"type":"message","role":"assistant","content":[{"type":"thinking","thinking":"API reasoning"},{"type":"text","text":"Actual answer"}]}),"/v1/messages")]{
  let(base,requests,server)=fixture("200 OK",response);let endpoint=endpoint(base,format);let result=chat_network::send(&endpoint,&messages,true).await.unwrap();assert_eq!(result.content,"Actual answer");assert_eq!(result.thinking.as_deref(),Some("API reasoning"));assert_eq!(result.model_id,"publisher/manual-model:8b");
  let text=requests.recv_timeout(Duration::from_secs(4)).unwrap();assert!(text.starts_with(&format!("POST {path} ")));let body:Value=serde_json::from_str(text.split("\r\n\r\n").nth(1).unwrap()).unwrap();assert_eq!(body["messages"].as_array().unwrap().len(),3);assert_eq!(body["messages"][1]["content"],"Previous reply");assert_eq!(body["model"],"publisher/manual-model:8b");assert_eq!(body["stream"],true);assert!(body.get("tools").is_none());match protocol{Protocol::Ollama=>assert_eq!(body["think"],true),Protocol::OpenAi=>assert_eq!(body["reasoning_effort"],"medium"),Protocol::Anthropic=>assert_eq!(body["thinking"]["type"],"adaptive")};server.join().unwrap();
 }
}
#[tokio::test]
async fn lease_prevents_double_send_and_cancellation_wins_over_late_reply(){
 let runtime=ChatRuntime::default();runtime.begin("main","session","request",endpoint("http://localhost:1".into(),"openai"),false,None).unwrap();assert_eq!(runtime.begin("chat","session","other",endpoint("http://localhost:1".into(),"openai"),false,None).unwrap_err().code,"busy");
 assert!(runtime.take("chat","session","request").is_err());let(_,_,cancel,_)=runtime.take("main","session","request").unwrap();assert!(runtime.take("main","session","request").is_err());runtime.cancel("main","session","request").unwrap();let result=wait_for_reply(cancel,async{Ok::<_,super::types::ProbeError>("late reply")}).await;assert_eq!(result.unwrap_err().code,"cancelled");assert!(runtime.snapshot().is_empty());
}
#[test]
fn thinking_off_and_no_tool_calls_are_explicit_in_chat_bodies(){let endpoint=endpoint("http://localhost".into(),"openai");let messages=[ChatTurn{role:"user".into(),content:"Hello".into(), code_mode: false}];assert_eq!(chat_adapters::body(Protocol::OpenAi,&endpoint,&messages,false)["reasoning_effort"],"none");assert_eq!(chat_adapters::body(Protocol::Ollama,&endpoint,&messages,false)["think"],false);assert!(chat_adapters::body(Protocol::Anthropic,&endpoint,&messages,false).get("thinking").is_none());}
#[tokio::test]
async fn stop_aborts_an_http_response_that_has_started_but_is_still_waiting(){
 use std::{io::{Read,Write},net::TcpListener,sync::{Arc,mpsc},thread};
 let listener=TcpListener::bind("127.0.0.1:0").unwrap();let base=format!("http://{}",listener.local_addr().unwrap());let(tx,rx)=mpsc::channel();
 let server=thread::spawn(move||{let(mut socket,_)=listener.accept().unwrap();let mut bytes=[0;8192];let _=socket.read(&mut bytes);let _=write!(socket,"HTTP/1.1 200 OK\r\nContent-Length: 1000\r\nContent-Type: application/json\r\n\r\n");let _=socket.flush();tx.send(()).unwrap();thread::sleep(Duration::from_millis(350));});
 let runtime=Arc::new(ChatRuntime::default());runtime.begin("main","s","r",endpoint(base,"openai"),false,None).unwrap();let(super::chat_types::ChatTarget::Endpoint(endpoint),thinking,cancel,_)=runtime.take("main","s","r").unwrap() else {panic!("expected HTTP endpoint")};
 let task=tokio::spawn(async move{wait_for_reply(cancel,chat_network::send(&endpoint,&[ChatTurn{role:"user".into(),content:"Hi".into(), code_mode: false}],thinking)).await});
 tokio::task::spawn_blocking(move||rx.recv_timeout(Duration::from_secs(3)).unwrap()).await.unwrap();runtime.cancel("main","s","r").unwrap();let result=tokio::time::timeout(Duration::from_millis(200),task).await.unwrap().unwrap();assert_eq!(result.unwrap_err().code,"cancelled");server.join().unwrap();
}
#[tokio::test]
async fn unsupported_thinking_off_is_reported_without_silently_enabling_reasoning(){
 let(base,request,server)=fixture("400 Bad Request",json!({"error":{"param":"reasoning_effort","code":"unsupported_value","message":"none is unsupported"}}));
 let error=chat_network::send(&endpoint(base,"openai"),&[ChatTurn{role:"user".into(),content:"Hi".into(), code_mode: false}],false).await.unwrap_err();assert_eq!(error.code,"thinking");request.recv_timeout(Duration::from_secs(3)).unwrap();server.join().unwrap();
}
#[test]
fn stop_returns_even_throttled_text_and_keeps_lease_until_partial_is_saved(){
 use super::stream_decoder::StreamChunk;
 let runtime=ChatRuntime::default();runtime.begin("main","s","r",endpoint("http://localhost:1".into(),"openai"),false,None).unwrap();
 runtime.set_parent("main","s","r","user-1".into()).unwrap();
 runtime.append("main","s","r",StreamChunk{content:"Xin ".into(),thinking:"Reason".into()});runtime.append("main","s","r",StreamChunk{content:"chào".into(),thinking:String::new()});
 assert!(runtime.abort("other","s","r").unwrap().is_none());let partial=runtime.abort("main","s","r").unwrap().unwrap();assert_eq!(partial.content,"Xin chào");assert_eq!(partial.model_steps[0].thinking,"Reason");assert_eq!(partial.sequence,2);
 assert!(runtime.append("main","s","r",StreamChunk{content:"late".into(),thinking:String::new()}).is_none());assert_eq!(runtime.snapshot().len(),1);assert!(runtime.take("main","s","r").is_err());runtime.cancel("main","s","r").unwrap();assert!(runtime.snapshot().is_empty());
}
#[tokio::test]
async fn http_stream_delivers_text_before_server_finishes(){
 use std::{io::{Read,Write},net::TcpListener,sync::mpsc,thread};
 let listener=TcpListener::bind("127.0.0.1:0").unwrap();let base=format!("http://{}",listener.local_addr().unwrap());let(tx,rx)=mpsc::channel();
 let server=thread::spawn(move||{let(mut socket,_)=listener.accept().unwrap();let mut bytes=[0;8192];socket.read(&mut bytes).unwrap();let first="data: {\"choices\":[{\"delta\":{\"content\":\"First\"}}]}\n\n";let end="data: [DONE]\n\n";write!(socket,"HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nContent-Length: {}\r\n\r\n{}",first.len()+end.len(),first).unwrap();socket.flush().unwrap();rx.recv_timeout(Duration::from_secs(3)).unwrap();socket.write_all(end.as_bytes()).unwrap();});
 let result=chat_network::send_stream(&endpoint(base,"openai"),&[ChatTurn{role:"user".into(),content:"Hi".into(), code_mode: false}],false,move|chunk|{assert_eq!(chunk.content,"First");tx.send(()).unwrap();}).await.unwrap();assert_eq!(result.content,"First");server.join().unwrap();
}
#[test]
fn regenerate_sends_history_without_last_answer_but_does_not_change_saved_value(){
 let value=json!({"messages":[{"id":"u","role":"user","content":"Question"},{"id":"a","role":"assistant","content":"Old answer"}]});
 let turns=chat_history::for_generation(&value,Some("a")).unwrap();assert_eq!(turns.len(),1);assert_eq!(turns[0].content,"Question");assert_eq!(value["messages"][1]["content"],"Old answer");assert!(chat_history::for_generation(&value,Some("wrong-id")).is_err());
}
#[test]
fn thinking_time_advances_then_freezes_when_answer_starts(){
 use super::stream_decoder::StreamChunk;
 let runtime=ChatRuntime::default();runtime.begin("main","s","r",endpoint("http://localhost:1".into(),"openai"),true,None).unwrap();
 runtime.append("main","s","r",StreamChunk{content:String::new(),thinking:"Reason".into()});std::thread::sleep(Duration::from_millis(10));
 let during=runtime.partial("main","s","r").unwrap().model_steps[0].thinking_ms.unwrap();assert!(during>=5);
 runtime.append("main","s","r",StreamChunk{content:"Answer".into(),thinking:String::new()});let finished=runtime.partial("main","s","r").unwrap().model_steps[0].thinking_ms;std::thread::sleep(Duration::from_millis(10));assert_eq!(runtime.partial("main","s","r").unwrap().model_steps[0].thinking_ms,finished);
}
#[tokio::test]
async fn an_active_chat_stream_keeps_running_beyond_the_old_total_deadline(){
 use std::{io::{Read,Write},net::TcpListener,sync::mpsc,thread};
 let listener=TcpListener::bind("127.0.0.1:0").unwrap();let base=format!("http://{}",listener.local_addr().unwrap());let(finish,wait_finish)=mpsc::channel();
 let server=thread::spawn(move||{let(mut socket,_)=listener.accept().unwrap();socket.set_read_timeout(Some(Duration::from_secs(5))).unwrap();let mut request=Vec::new();let mut buffer=[0;4096];loop{let n=socket.read(&mut buffer).unwrap();if n==0{break;}request.extend_from_slice(&buffer[..n]);if let Some(end)=request.windows(4).position(|v|v==b"\r\n\r\n"){let headers=String::from_utf8_lossy(&request[..end]).to_lowercase();let len=headers.lines().find_map(|line|line.strip_prefix("content-length:").and_then(|v|v.trim().parse::<usize>().ok())).unwrap_or(0);if request.len()>=end+4+len{break;}}}
  let first="data: {\"choices\":[{\"delta\":{\"content\":\"Still working\"}}]}\n\n";let last="data: [DONE]\n\n";write!(socket,"HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nContent-Length: {}\r\n\r\n{}",first.len()+last.len(),first).unwrap();socket.flush().unwrap();wait_finish.recv_timeout(Duration::from_secs(5)).unwrap();let _=socket.write_all(last.as_bytes());
 });
 let(first,received)=tokio::sync::oneshot::channel();let mut first=Some(first);
 let task=tokio::spawn(async move{chat_network::send_stream(&endpoint(base,"openai"),&[ChatTurn{role:"user".into(),content:"Write code".into(), code_mode: false}],false,move|_|{if let Some(first)=first.take(){let _=first.send(());}}).await});
 tokio::time::timeout(Duration::from_secs(5),received).await.unwrap().unwrap();
 tokio::time::pause();tokio::time::advance(Duration::from_secs(600)).await;for _ in 0..5{tokio::task::yield_now().await;}let ended_early=task.is_finished();tokio::time::resume();
 finish.send(()).unwrap();let result=tokio::time::timeout(Duration::from_secs(2),task).await.unwrap().unwrap();server.join().unwrap();assert!(!ended_early,"Active stream was killed by a total response deadline");assert_eq!(result.unwrap().content,"Still working");
}

#[tokio::test]
async fn colab_continues_after_many_interruptions_in_one_user_turn() {
    use crate::services::{agent::AgentModel, colab_mcp::ColabMcp};
    let directory = std::env::temp_dir().join(format!("apex-compact-resume-{}", uuid::Uuid::new_v4()));
    let store = crate::storage::Store::open(directory.clone()).unwrap();
    let mut rows = vec![json!({"id":"question","role":"user","content":"Finish the weather dashboard."})];
    for index in 0..12 {
        rows.push(json!({
            "id":format!("interrupted-{index}"), "role":"assistant", "interrupted":true, "content":"",
            "activities":[
                {"preview":{"name":"list_files","path":"."},"status":"succeeded","output":"Long listing ".repeat(5000)},
                {"preview":{"name":"write_file","path":format!("frontend/component-{index}.tsx")},"status":"succeeded","output":"Written"}
            ]
        }));
    }
    let original = json!({"id":"resume","messages":rows});
    store.save_session(original.clone()).unwrap();
    let colab = ColabMcp::default();
    let prepared = super::chat_compaction::prepare(&store, "resume", AgentModel::Colab(&colab, 0, crate::services::colab_mcp::MODELS[0], None), None)
        .await.unwrap();
    let text = prepared.turns.iter().map(|turn| turn.content.as_str()).collect::<Vec<_>>().join("\n");
    assert_eq!(prepared.parent, "question");
    assert!(text.contains("Finish the weather dashboard."));
    assert!(text.contains("frontend/component-11.tsx"));
    assert!(!text.contains(&"Long listing ".repeat(40)));
    assert_eq!(store.load_session("resume").unwrap(), original);
    drop(store);
    std::fs::remove_dir_all(directory).unwrap();
}

#[tokio::test]
async fn colab_compaction_keeps_recent_tool_results_and_reuses_local_summary() {
    use crate::services::{agent::{self, AgentModel}, colab_mcp::ColabMcp};

    let directory = std::env::temp_dir().join(format!("apex-colab-compact-{}", uuid::Uuid::new_v4()));
    let store = crate::storage::Store::open(directory.clone()).unwrap();
    let original = json!({"id":"colab-chat", "revision":1, "messages":[
        {"id":"old-user", "role":"user", "content":"Build the inventory screen"},
        {"id":"old-answer", "role":"assistant", "content":"Old output ".repeat(1250)},
        {"id":"recent-user", "role":"user", "content":"Run the inventory test"},
        {"id":"recent-answer", "role":"assistant", "content":"Ran the test", "activities":[
            {"preview":{"name":"run_command"}, "status":"succeeded", "output":"Inventory test passed"}
        ]},
        {"id":"latest", "role":"user", "content":"What changed?"}
    ]});
    store.save_session(original.clone()).unwrap();
    let (colab, requests) = ColabMcp::test_connection(vec![
        "The user asked for an inventory screen.", "Đã cập nhật màn hình kho."
    ]);
    let model = AgentModel::Colab(&colab, 0, crate::services::colab_mcp::MODELS[0], None);
    let prepared = super::chat_compaction::prepare(&store, "colab-chat", model, None).await.unwrap();
    assert_eq!(prepared.parent, "latest");
    let reply = agent::run(
        &store, &crate::services::permissions::PermissionGate::default(),
        &agent::runtime::AgentRuntime::default(), "main", "colab-chat", "resume",
        model, &prepared.turns, false, std::sync::Arc::new(|_| {}),
    ).await.unwrap();
    assert_eq!(reply.content, "Đã cập nhật màn hình kho.");
    let sent = requests.await.unwrap();
    assert_eq!(sent[0]["tools"], json!([]));
    assert_eq!(sent[0]["thinking"], false);
    assert!(sent[0]["messages"].to_string().contains("Build the inventory screen"));
    assert!(!sent[0]["messages"].to_string().contains("What changed?"));
    let history = sent[1]["messages"].to_string();
    assert!(history.contains("The user asked for an inventory screen."));
    assert!(history.contains("Inventory test passed"));
    assert!(!history.contains("Old output"));
    assert_eq!(store.load_session("colab-chat").unwrap(), original);

    drop(store);
    let store = crate::storage::Store::open(directory.clone()).unwrap();
    let again = super::chat_compaction::prepare(&store, "colab-chat", model, None).await.unwrap();
    assert!(again.turns[0].content.contains("The user asked for an inventory screen."));
    drop(store);
    std::fs::remove_dir_all(directory).unwrap();
}

#[tokio::test]
async fn compaction_reuses_saved_summary_and_preserves_original_session() {
    let directory = std::env::temp_dir().join(format!("apex-compact-{}", uuid::Uuid::new_v4()));
    let mut rows: Vec<_> = (0..64).map(|index| json!({
        "id":format!("m{index}"),
        "role":if index % 2 == 0 {"user"} else {"assistant"},
        "content":format!("Earlier message {index}")
    })).collect();
    rows.push(json!({"id":"latest","role":"user","content":"Continue that change","codeMode":true}));
    let original = json!({"id":"session","revision":1,"messages":rows});
    let (base, request, server) = fixture("200 OK", json!({
        "done": true, "message":{"role":"assistant","content":"The user wants the inventory test."}
    }));
    let model = endpoint(base, "ollama");
    let turns = {
        let store = crate::storage::Store::open(directory.clone()).unwrap();
        store.save_session(original.clone()).unwrap();
        let turns = super::chat_compaction::prepare(&store, "session", &model, None).await.unwrap().turns;
        assert_eq!(store.load_session("session").unwrap(), original);
        turns
    };
    let text = request.recv_timeout(Duration::from_secs(4)).unwrap();
    let body: Value = serde_json::from_str(text.split("\r\n\r\n").nth(1).unwrap()).unwrap();
    assert!(body.get("tools").is_none());
    assert_eq!(body["think"], false);
    assert!(body["messages"][0]["content"].as_str().unwrap().contains("Earlier message 0"));
    assert!(!text.contains("Continue that change"));
    server.join().unwrap();
    assert!(turns[0].content.contains("The user wants the inventory test."));
    assert!(turns.last().unwrap().code_mode);
    assert_eq!(turns.last().unwrap().content, "Continue that change");
    assert!(turns.len() < 30);

    let store = crate::storage::Store::open(directory.clone()).unwrap();
    let mut next = original.clone();
    next["revision"] = json!(2);
    next["messages"].as_array_mut().unwrap().extend([
        json!({"id":"answer","role":"assistant","content":"I checked the test."}),
        json!({"id":"next","role":"user","content":"Now rerun it"}),
    ]);
    store.save_session(next.clone()).unwrap();
    let turns = super::chat_compaction::prepare(&store, "session", &model, None).await.unwrap().turns;
    assert!(turns[0].content.contains("The user wants the inventory test."));
    assert_eq!(turns.last().unwrap().content, "Now rerun it");
    assert_eq!(store.load_session("session").unwrap(), next);

    let (base, request, server) = fixture("200 OK", json!({
        "done":true, "message":{"role":"assistant","content":"I remember the inventory test."}
    }));
    let reply = crate::services::agent::run(
        &store, &crate::services::permissions::PermissionGate::default(),
        &crate::services::agent::runtime::AgentRuntime::default(),
        "main", "session", "resume", crate::services::agent::AgentModel::Endpoint(&endpoint(base, "ollama"), None), &turns, false,
        std::sync::Arc::new(|_| {}),
    ).await.unwrap();
    let text = request.recv_timeout(Duration::from_secs(4)).unwrap();
    let body: Value = serde_json::from_str(text.split("\r\n\r\n").nth(1).unwrap()).unwrap();
    let wire = body["messages"].as_array().unwrap();
    assert_eq!(wire.iter().filter(|turn| turn["role"] == "system").count(), 1);
    assert!(wire[0]["content"].as_str().unwrap().starts_with(crate::services::tool_catalog::root()));
    assert!(wire[0]["content"].as_str().unwrap().contains("</runtime_environment>"));
    assert!(wire[1]["content"].as_str().unwrap().contains("The user wants the inventory test."));
    assert!(!text.contains("Earlier message 0"));
    assert_eq!(wire.last().unwrap()["content"], "Now rerun it");
    assert_eq!(reply.content, "I remember the inventory test.");
    server.join().unwrap();

    // Phiên khác và bản ghi có prefix đã sửa không được dùng lại tóm tắt cũ.
    let short = json!({"id":"other","messages":[{"id":"question","role":"user","content":"Unrelated"}]});
    store.save_session(short).unwrap();
    let other = super::chat_compaction::prepare(&store, "other", &model, None).await.unwrap();
    assert_eq!(other.turns.len(), 1);
    assert_eq!(other.turns[0].content, "Unrelated");
    next["revision"] = json!(3);
    next["messages"][0]["content"] = json!("Edited old message");
    store.save_session(next.clone()).unwrap();

    let (base, request, server) = fixture("200 OK", json!({
        "done":true, "message":{"role":"assistant","content":"The older goal was corrected."}
    }));
    let revised = super::chat_compaction::prepare(&store, "session", &endpoint(base, "ollama"), None)
        .await.unwrap();
    let sent = request.recv_timeout(Duration::from_secs(4)).unwrap();
    assert!(sent.contains("Edited old message"));
    assert!(!sent.contains("The user wants the inventory test."));
    assert!(revised.turns[0].content.contains("The older goal was corrected."));
    assert_eq!(store.load_session("session").unwrap(), next);
    server.join().unwrap();

    store.delete_session("session").unwrap();
    assert!(store.load_chat_summary("session").unwrap().is_none());
    drop(store);
    std::fs::remove_dir_all(directory).unwrap();
}

#[tokio::test]
async fn long_code_triggers_compaction_and_failed_summary_leaves_history_intact() {
    let directory = std::env::temp_dir().join(format!("apex-compact-{}", uuid::Uuid::new_v4()));
    let source = json!({"id":"large","messages":[
        {"id":"old","role":"user","content":format!("Review parse_count:\n{}", "let total = 0;\n".repeat(2000))},
        {"id":"answer","role":"assistant","content":"The parser needs a range check."},
        {"id":"current","role":"user","content":"Continue with tests"}
    ]});
    let store = crate::storage::Store::open(directory.clone()).unwrap();
    store.save_session(source.clone()).unwrap();

    let (base, request, server) = fixture("500 Server Error", json!({"error":"fixture failure"}));
    let result = super::chat_compaction::prepare(&store, "large", &endpoint(base, "ollama"), None).await;
    assert_eq!(result.err().unwrap().code, "context_compaction");
    let sent = request.recv_timeout(Duration::from_secs(4)).unwrap();
    assert!(sent.contains("Review parse_count"));
    assert!(sent.contains("Middle omitted"));
    assert!(sent.len() < crate::config::CHAT_COMPACT_TRIGGER_BYTES);
    assert!(store.load_chat_summary("large").unwrap().is_none());
    assert_eq!(store.load_session("large").unwrap(), source);
    server.join().unwrap();

    let (base, request, server) = fixture("200 OK", json!({
        "done":true, "message":{"role":"assistant","content":"The parser needs a range check."}
    }));
    let prepared = super::chat_compaction::prepare(&store, "large", &endpoint(base, "ollama"), None)
        .await.unwrap();
    assert_eq!(prepared.parent, "current");
    assert_eq!(prepared.turns.last().unwrap().content, "Continue with tests");
    assert!(prepared.turns[0].content.contains("The parser needs a range check."));
    assert_eq!(store.load_session("large").unwrap(), source);
    request.recv_timeout(Duration::from_secs(4)).unwrap();
    server.join().unwrap();
    drop(store);
    std::fs::remove_dir_all(directory).unwrap();
}

#[test]
fn thinking_steps_remain_separate_on_stream_and_stop() {
    use super::chat_types::{ModelStep, WebReminder};
    use super::stream_decoder::StreamChunk;
    let runtime = ChatRuntime::default();
    runtime.begin("main", "s", "r", endpoint("http://localhost:1".into(), "ollama"), true, None).unwrap();
    assert!(runtime.start_step("main", "s", "r", ModelStep::new(0)).is_none());
    runtime.append("main", "s", "r", StreamChunk { content: String::new(), thinking: "Pl".into() });
    runtime.append("main", "s", "r", StreamChunk { content: String::new(), thinking: "an".into() });
    std::thread::sleep(Duration::from_millis(12));
    let stopped = runtime.finish_step("main", "s", "r", Some(250), None).unwrap();
    assert_eq!(stopped.model_steps[0].thinking_ms, Some(250));
    std::thread::sleep(Duration::from_millis(12));
    let waiting = runtime.partial("main", "s", "r").unwrap();
    assert_eq!(waiting.model_steps[0].thinking_ms, stopped.model_steps[0].thinking_ms);
    assert_eq!(serde_json::to_value(&waiting).unwrap()["thinkingActive"], false);

    let mut step = ModelStep::new(1);
    step.web_reminder = Some(WebReminder::MissingSource("Read first.".into()));
    assert!(runtime.start_step("other", "s", "r", step.clone()).is_none());
    assert!(runtime.start_step("main", "s", "stale", step.clone()).is_none());
    let started = runtime.start_step("main", "s", "r", step).unwrap();
    assert!(started.sequence > waiting.sequence);
    let steps = serde_json::to_value(&started.model_steps).unwrap();
    assert!(steps[0].get("webReminder").is_none());
    assert_eq!(steps[1]["webReminder"], json!({"reason":"missing_source","instruction":"Read first."}));
    runtime.append("main", "s", "r", StreamChunk { content: String::new(), thinking: "Review result".into() });
    std::thread::sleep(Duration::from_millis(12));
    let thinking = runtime.partial("main", "s", "r").unwrap();
    assert_eq!(thinking.model_steps.len(), 2);
    assert_eq!(thinking.model_steps[0].thinking, "Plan");
    assert_eq!(thinking.model_steps[0].thinking_ms, Some(250));
    assert_eq!(thinking.model_steps[1].activity_start, 1);
    assert_eq!(thinking.model_steps[1].thinking, "Review result");
    assert!(thinking.model_steps[1].thinking_ms.unwrap() > 0);
    assert!(thinking.thinking.is_empty());
    assert_eq!(serde_json::to_value(&thinking).unwrap()["thinkingActive"], true);
    let stopped = runtime.abort("main", "s", "r").unwrap().unwrap();
    assert!(stopped.model_steps[1].thinking_ms >= thinking.model_steps[1].thinking_ms);
    assert_eq!(serde_json::to_value(&stopped).unwrap()["modelSteps"][1]["webReminder"], steps[1]["webReminder"]);
    assert_eq!(stopped.model_steps[0].thinking_ms, Some(250));
    assert_eq!(serde_json::to_value(stopped).unwrap()["thinkingActive"], false);
}

#[tokio::test]
async fn model_preview_sends_only_the_current_prompt_and_returns_answer_text() {
    let (base, requests, server) = fixture("200 OK", json!({
        "done":true, "message":{"role":"assistant", "content":"Xin chào!", "thinking":"internal"}
    }));
    let prompt = "Chào bạn!";
    let answer = super::model_preview::endpoint(&endpoint(base, "ollama"), prompt, Some(5)).await.unwrap();
    assert_eq!(answer, "Xin chào!");
    let request = requests.recv_timeout(Duration::from_secs(3)).unwrap();
    let body: Value = serde_json::from_str(request.split_once("\r\n\r\n").unwrap().1).unwrap();
    assert_eq!(body["model"], "publisher/manual-model:8b");
    assert_eq!(body["messages"].as_array().unwrap().len(), 2);
    assert_eq!(body["messages"][0]["role"], "system");
    assert!(body["messages"][0]["content"].as_str().unwrap().contains("same language"));
    assert_eq!(body["messages"][1]["content"], prompt);
    assert_eq!(body["think"], false);
    assert!(body.get("tools").is_none());
    server.join().unwrap();

    let (colab, requests) = crate::services::colab_mcp::ColabMcp::test_connection(vec!["Hallo!"]);
    let answer = super::model_preview::colab(&colab, crate::services::colab_mcp::MODELS[1], "Sag Hallo.", Some(5)).await.unwrap();
    assert_eq!(answer, "Hallo!");
    let sent = requests.await.unwrap();
    assert_eq!(sent[0]["model"], "Qwen/Qwen3-0.6B");
    assert_eq!(sent[0]["messages"].as_array().unwrap().len(), 2);
    assert_eq!(sent[0]["messages"][1]["content"], "Sag Hallo.");
    assert_eq!(sent[0]["tools"], json!([]));
    assert_eq!(sent[0]["thinking"], false);
}
