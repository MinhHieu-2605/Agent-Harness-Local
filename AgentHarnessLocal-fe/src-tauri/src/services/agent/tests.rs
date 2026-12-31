use super::{run, runtime::AgentRuntime, AgentUpdate, Publisher};
use crate::{
    services::{
        agent_types::{AgentActivity, ToolPreview},
        models::{
            chat_types::{ChatEndpoint, ChatPartial, ChatTurn},
            types::ConnectionConfig,
        },
        permissions::PermissionGate,
    },
    storage::Store,
};
use serde_json::{json, Value};
use std::{
    fs,
    io::{Read, Write},
    net::TcpListener,
    path::PathBuf,
    sync::Arc,
    thread,
    time::{Duration, Instant},
};
fn offered(request:&Value,name:&str)->bool {
    request["tools"].as_array().is_some_and(|tools| tools.iter().any(|t| t["function"]["name"]==name))
}

struct Fixture {
    path: PathBuf,
    project: PathBuf,
    store: Store,
}
impl Fixture {
    fn new() -> Self {
        let path =
            std::env::temp_dir().join(format!("apex-agent-integration-{}", uuid::Uuid::new_v4()));
        let project = path.join("project");
        fs::create_dir_all(&project).unwrap();
        fs::write(project.join("a.txt"), "old").unwrap();
        let store = Store::open(path.join("data")).unwrap();
        store
            .save_project(json!({"id":"p","title":"Project","rootPath":project}))
            .unwrap();
        store.save_session(json!({"id":"s","revision":1,"approvalMode":"ask","folderId":"p","messages":[{"id":"u","role":"user","content":"Help"}]})).unwrap();
        Self {
            path,
            project,
            store,
        }
    }
}
impl Drop for Fixture {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.path);
    }
}
fn tool(name: &str, arguments: Value) -> Value {
    json!({"message":{"role":"assistant","content":"","tool_calls":[{"function":{"name":name,"arguments":arguments}}]},"done":true})
}
fn read_execution_journal() -> Value {
    tool("read_execution_memory", json!({}))
}

fn finished() -> Value {
    json!({"message":{"role":"assistant","content":"Finished using the actual tool result."},"done":true})
}
fn server(responses: Vec<Value>) -> (ChatEndpoint, thread::JoinHandle<Vec<Value>>) {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    listener.set_nonblocking(true).unwrap();
    let url = format!("http://{}", listener.local_addr().unwrap());
    let handle = thread::spawn(move || {
        responses.into_iter().map(|response| {
        let deadline=Instant::now()+Duration::from_secs(8);
        let mut socket=loop{match listener.accept(){Ok((socket,_))=>break socket,Err(e) if e.kind()==std::io::ErrorKind::WouldBlock=>{assert!(Instant::now()<deadline,"model request never arrived");thread::sleep(Duration::from_millis(5));},Err(e)=>panic!("{e}")}};
        socket.set_read_timeout(Some(Duration::from_secs(5))).unwrap();let mut bytes=Vec::new();let mut buffer=[0;4096];
        let end=loop {let n=socket.read(&mut buffer).unwrap();assert!(n>0);bytes.extend_from_slice(&buffer[..n]);if let Some(end)=bytes.windows(4).position(|v|v==b"\r\n\r\n"){break end+4;}};
        let header=String::from_utf8_lossy(&bytes[..end]);let length=header.lines().find_map(|line|line.to_lowercase().strip_prefix("content-length:").map(|v|v.trim().parse::<usize>().unwrap())).unwrap();
        while bytes.len()<end+length {let n=socket.read(&mut buffer).unwrap();assert!(n>0);bytes.extend_from_slice(&buffer[..n]);}
        let request=serde_json::from_slice(&bytes[end..end+length]).unwrap();let body=format!("{response}\n");
        write!(socket,"HTTP/1.1 200 OK\r\nContent-Type: application/x-ndjson\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",body.len()).unwrap();request
    }).collect()
    });
    (
        ChatEndpoint {
            connection: ConnectionConfig {
                protocol: "ollama".into(),
                base_url: url,
                auth: "none".into(),
                api_key: String::new(),
            },
            model_id: "fixture".into(),
            model_name: "Fixture".into(),
            supports_thinking: false,
        },
        handle,
    )
}
fn messages() -> Vec<ChatTurn> {
    vec![ChatTurn {
        role: "user".into(),
        content: "Help".into(),
        code_mode: false,
    }]
}
fn port() -> (
    Publisher,
    tokio::sync::mpsc::UnboundedReceiver<Vec<AgentActivity>>,
) {
    let (tx, rx) = tokio::sync::mpsc::unbounded_channel();
    (
        Arc::new(move |update| {
            if let AgentUpdate::Activities(items) = update {
                let _ = tx.send(items);
            }
        }),
        rx,
    )
}
async fn pending(
    rx: &mut tokio::sync::mpsc::UnboundedReceiver<Vec<AgentActivity>>,
) -> AgentActivity {
    loop {
        let items = rx.recv().await.expect("agent ended before approval");
        if let Some(item) = items.into_iter().find(|item| item.status == "pending") {
            return item;
        }
    }
}
fn result(request: &Value) -> Value {
    let messages = request["messages"].as_array().unwrap();
    let content = messages.iter().rev().find(|v| v["role"] == "tool").unwrap()["content"]
        .as_str()
        .unwrap();
    serde_json::from_str(content).unwrap()
}
#[tokio::test]
async fn configured_tool_limit_returns_skipped_results_to_the_model() {
    let f = Fixture::new();
    f.store.save_state(json!({"settings":{"toolCallLimit":1}})).unwrap();
    let (endpoint, server) = server(vec![
        json!({"message":{"role":"assistant","tool_calls":[
            {"function":{"name":"read_file","arguments":{"path":"a.txt"}}},
            {"function":{"name":"list_files","arguments":{"path":"."}}}
        ]},"done":true}),
        finished(),
    ]);
    let reply = run(
        &f.store, &PermissionGate::default(), &AgentRuntime::default(), "main", "s",
        "configured-tool-limit", &endpoint, &messages(), false, Arc::new(|_| {}),
    ).await.unwrap();
    assert_eq!(reply.activities.len(), 1);
    assert_eq!(reply.activities[0].preview.name, "read_file");
    let requests = server.join().unwrap();
    assert_eq!(result(&requests[1])["outcome"], "tool_call_limit");
    assert_eq!(result(&requests[1])["changed"], false);
}

#[tokio::test]
async fn repeated_identical_writes_report_unchanged_without_approval() {
    use std::os::unix::fs::MetadataExt;

    let f = Fixture::new();
    let path = f.project.join("a.txt");
    let inode = fs::metadata(&path).unwrap().ino();
    let (endpoint, server) = server(vec![
        tool("write_file", json!({"path":"a.txt","content":"old"})),
        tool("write_file", json!({"path":"a.txt","content":"old"})),
        tool("write_file", json!({"path":"./a.txt","content":"old"})),
        tool("write_file", json!({"path":"a.txt","content":"old"})),
        finished(),
    ]);
    let reply = tokio::time::timeout(Duration::from_secs(3), run(
        &f.store, &PermissionGate::default(), &AgentRuntime::default(), "main", "s",
        "identical-write", &endpoint, &messages(), false, Arc::new(|_| {}),
    )).await.unwrap().unwrap();
    assert_eq!(reply.activities.len(), 4);
    assert!(reply.activities.iter().all(|activity| activity.status == "succeeded" && activity.preview.diff.is_none()));
    assert_eq!(fs::metadata(&path).unwrap().ino(), inode);
    let requests = server.join().unwrap();
    assert_eq!(result(&requests[4])["repeatSkipped"], true);
    for request in &requests[1..] {
        assert_eq!(result(request)["outcome"], "unchanged");
        assert_eq!(result(request)["changed"], false);
        assert!(result(request)["guidance"].as_str().unwrap().contains("next unfinished step"));
    }
}

#[tokio::test]
async fn repeated_overwrite_reports_failure_and_allows_the_next_file() {
    let f = Fixture::new();
    let folder = f.project.join("frontend/layouts/404");
    fs::create_dir_all(&folder).unwrap();
    let mut session = f.store.load_session("s").unwrap();
    session["revision"] = json!(2);
    session["approvalMode"] = json!("full");
    f.store.save_session(session).unwrap();
    let path = "frontend/layouts/404/index.html";
    let (endpoint, server) = server(vec![
        tool("write_file", json!({"path":path,"content":"<h1>First</h1>\n"})),
        tool("create_directory", json!({"path":"frontend/layouts/404"})),
        tool("write_file", json!({"path":path,"content":"<h1>Second</h1>\n"})),
        tool("create_directory", json!({"path":"./frontend/layouts/404"})),
        tool("write_file", json!({"path":path,"content":"<h1>Third</h1>\n"})),
        tool("write_file", json!({"path":"other.txt","content":"Progress"})),
        finished(),
    ]);
    let (publish, mut updates) = port();
    let reply = run(
        &f.store, &PermissionGate::default(), &AgentRuntime::default(), "main", "s",
        "rewrite-loop", &endpoint, &messages(), false, publish,
    ).await.unwrap();
    assert_eq!(fs::read_to_string(folder.join("index.html")).unwrap(), "<h1>First</h1>\n");
    assert_eq!(fs::read_to_string(f.project.join("other.txt")).unwrap(), "Progress");
    assert!(reply.activities.iter().any(|activity| activity.preview.path.as_deref()==Some("other.txt") && activity.status=="succeeded"));
    let requests = server.join().unwrap();
    assert_eq!(result(&requests[3])["outcome"], "read_required");
    assert_eq!(result(&requests[4])["outcome"], "already_exists");
    let skipped = result(&requests[5]);
    assert_eq!(skipped["status"], "error");
    assert_eq!(skipped["outcome"], "read_required");
    assert_eq!(skipped["repeatSkipped"], true);
    assert_eq!(skipped["changed"], false);
    assert!(skipped["guidance"].as_str().unwrap().contains("remaining work"));
    assert_eq!(result(&requests[6])["status"], "succeeded");
    let mut activities = Vec::new();
    while let Ok(items) = updates.try_recv() {
        activities = items;
    }
    assert_eq!(activities.iter().filter(|a| a.preview.name == "create_directory").count(), 1);
}

#[tokio::test]
async fn a_fresh_read_allows_a_follow_up_write_to_the_same_file() {
    let f = Fixture::new();
    let mut session = f.store.load_session("s").unwrap();
    session["revision"] = json!(2);
    session["approvalMode"] = json!("full");
    f.store.save_session(session).unwrap();
    let (endpoint, server) = server(vec![
        tool("write_file", json!({"path":"a.txt","content":"first"})),
        tool("write_file", json!({"path":"a.txt","content":"second"})),
        tool("read_file", json!({"path":"./a.txt"})),
        tool("write_file", json!({"path":"a.txt","content":"second"})),
        finished(),
    ]);
    let reply = run(
        &f.store, &PermissionGate::default(), &AgentRuntime::default(), "main", "s",
        "rewrite-after-read", &endpoint, &messages(), false, Arc::new(|_| {}),
    ).await.unwrap();
    assert_eq!(fs::read_to_string(f.project.join("a.txt")).unwrap(), "second");
    assert_eq!(reply.activities.iter().map(|a| a.status.as_str()).collect::<Vec<_>>(),
        ["succeeded", "error", "succeeded", "succeeded"]);
    let requests = server.join().unwrap();
    assert_eq!(result(&requests[2])["outcome"], "read_required");
    assert_eq!(result(&requests[2])["status"], "error");
    assert_eq!(result(&requests[2])["changed"], false);
    assert_eq!(result(&requests[4])["status"], "succeeded");
}

#[tokio::test]
async fn productive_turn_continues_past_the_old_round_and_batch_limits() {
    let f = Fixture::new();
    let mut responses = Vec::new();
    for round in 0..105 {
        responses.push(tool("read_file", json!({"path":format!("round-{round}.txt")})));
        fs::write(f.project.join(format!("round-{round}.txt")), "ordinary content").unwrap();
    }
    let batch: Vec<_> = (0..9).map(|index| {
        let path = format!("batch-{index}.txt");
        fs::write(f.project.join(&path), "batch content").unwrap();
        json!({"function":{"name":"read_file","arguments":{"path":path}}})
    }).collect();
    responses.push(json!({"message":{"role":"assistant","tool_calls":batch},"done":true}));
    responses.push(finished());
    let (endpoint, server) = server(responses);
    let reply = run(
        &f.store, &PermissionGate::default(), &AgentRuntime::default(), "main", "s",
        "many-tools", &endpoint, &messages(), false, Arc::new(|_| {}),
    ).await.unwrap();
    assert_eq!(reply.activities.len(), 114);
    assert!(reply.activities.iter().all(|activity| activity.status == "succeeded"));
    assert_eq!(server.join().unwrap().len(), 107);
}

#[tokio::test]
async fn existing_folder_reports_a_noop_and_leaves_conflicts_and_scope_denials_distinct() {
    let f = Fixture::new();
    fs::create_dir(f.project.join("layouts")).unwrap();
    std::os::unix::fs::symlink(f.project.join("layouts"), f.project.join("link")).unwrap();
    let gate = PermissionGate::default();
    let runtime = AgentRuntime::default();
    let (endpoint, server) = server(vec![
        tool("create_directory", json!({"path":"layouts"})),
        tool("create_directory", json!({"path":"a.txt"})),
        tool("create_directory", json!({"path":"link"})),
        finished(),
    ]);
    let reply = tokio::time::timeout(Duration::from_secs(8), run(
        &f.store, &gate, &runtime, "main", "s", "existing-directory", &endpoint,
        &messages(), false, Arc::new(|_| {}),
    )).await.unwrap().unwrap();
    assert_eq!(reply.activities.iter().map(|a| a.status.as_str()).collect::<Vec<_>>(),
        ["succeeded", "error", "blocked"]);
    assert_eq!(reply.activities[0].output, "Folder already exists.");
    assert_eq!(fs::read_to_string(f.project.join("a.txt")).unwrap(), "old");
    let requests = server.join().unwrap();
    assert_eq!(result(&requests[1])["outcome"], "already_exists");
    assert_eq!(result(&requests[1])["changed"], false);
    assert_eq!(result(&requests[2])["status"], "error");
    assert_eq!(result(&requests[3])["status"], "blocked");
}
#[tokio::test]
async fn directory_parent_file_reports_the_conflict_then_allows_a_corrected_path() {
    let f = Fixture::new();
    let directory = "backend/storage/tables";
    let parent_file = "backend/storage/tables/reading_entries";
    let wrong = "backend/storage/tables/reading_entries/reading_log";
    let corrected = "backend/storage/tables/reading_log";
    fs::create_dir_all(f.project.join(directory)).unwrap();
    fs::write(f.project.join(parent_file), "Keep this file.").unwrap();
    let mut session = f.store.load_session("s").unwrap();
    session["revision"] = json!(2);
    session["approvalMode"] = json!("full");
    f.store.save_session(session).unwrap();
    let (endpoint, server) = server(vec![
        tool("create_directory", json!({"path":wrong})),
        tool("create_directory", json!({"path":format!("./{wrong}")})),
        tool("list_files", json!({"path":directory})),
        tool("create_directory", json!({"path":corrected})),
        finished(),
    ]);
    let reply = tokio::time::timeout(Duration::from_secs(5), run(
        &f.store, &PermissionGate::default(), &AgentRuntime::default(), "main", "s", "mkdir-parent-file",
        &endpoint, &messages(), false, Arc::new(|_| {}),
    )).await.unwrap().unwrap();
    let requests = server.join().unwrap();
    let conflict = result(&requests[1]);
    assert_eq!(conflict["status"], "error");
    assert_eq!(conflict["outcome"], "parent_is_file");
    assert_eq!(conflict["blockingFile"], parent_file);
    assert_eq!(conflict["nextTool"], json!({"name":"list_files","arguments":{"path":directory}}));
    assert_eq!(result(&requests[2])["repeatSkipped"], true);
    assert!(result(&requests[3])["output"].as_str().unwrap().contains("reading_entries"));
    assert_eq!(result(&requests[4])["status"], "succeeded");
    assert_eq!(reply.activities.iter().filter(|activity| activity.preview.path.as_deref() == Some(wrong)).count(), 1);
    assert_eq!(reply.activities.len(), 3);
    assert_eq!(fs::read_to_string(f.project.join(parent_file)).unwrap(), "Keep this file.");
    assert!(f.project.join(corrected).is_dir());
}

#[tokio::test]
async fn colab_gets_repeat_feedback_then_writes_the_next_file() {
    use crate::services::colab_mcp::ColabMcp;
    let f = Fixture::new();
    let mut session = f.store.load_session("s").unwrap();
    session["revision"] = json!(2);
    session["approvalMode"] = json!("full");
    f.store.save_session(session).unwrap();
    let unchanged = r#"<tool_call>{"name":"write_file","arguments":{"path":"a.txt","content":"old"}}</tool_call>"#;
    let (colab, requests) = ColabMcp::test_connection(vec![
        unchanged, unchanged, unchanged, unchanged,
        r#"<tool_call>{"name":"write_file","arguments":{"path":"next.txt","content":"next step"}}</tool_call>"#,
        "The next file is ready.",
    ]);
    let reply = tokio::time::timeout(Duration::from_secs(5), run(
        &f.store, &PermissionGate::default(), &AgentRuntime::default(), "main", "s", "colab-write-feedback",
        super::AgentModel::Colab(&colab, 0, crate::services::colab_mcp::MODELS[0], None), &messages(), false, Arc::new(|_| {}),
    )).await.unwrap().unwrap();
    assert_eq!(reply.content, "The next file is ready.");
    assert_eq!(fs::read_to_string(f.project.join("a.txt")).unwrap(), "old");
    assert_eq!(fs::read_to_string(f.project.join("next.txt")).unwrap(), "next step");
    let requests = requests.await.unwrap();
    let repeat = result(&requests[4]);
    assert_eq!(repeat["outcome"], "unchanged");
    assert_eq!(repeat["repeatSkipped"], true);
    assert_eq!(repeat["changed"], false);
    assert!(repeat["guidance"].as_str().unwrap().contains("another file"));
}

#[tokio::test]
async fn colab_retries_a_context_rejection_without_replaying_the_tool() {
    use crate::services::{colab_mcp::ColabMcp, models::types::ProbeError};
    let f = Fixture::new();
    fs::write(f.project.join("a.txt"), format!("Confirmed file content\n{}", "line\n".repeat(800))).unwrap();
    let (colab, server) = ColabMcp::test_connection_results(vec![
        Ok(r#"<tool_call>{"name":"read_file","arguments":{"path":"a.txt"}}</tool_call>"#.into()),
        Err(ProbeError::new("context_limit", "Colab input exceeded its context window.")),
        Ok("Finished from the compact context.".into()),
    ]);
    let reply = tokio::time::timeout(Duration::from_secs(8), run(
        &f.store, &PermissionGate::default(), &AgentRuntime::default(), "main", "s", "context-retry",
        super::AgentModel::Colab(&colab, 0, crate::services::colab_mcp::MODELS[0], None), &messages(), false, Arc::new(|_| {}),
    )).await.unwrap().unwrap();
    assert_eq!(reply.content, "Finished from the compact context.");
    assert_eq!(reply.activities.iter().filter(|item| item.preview.name == "read_file").count(), 1);
    let wire = server.await.unwrap();
    let rejected = wire[1]["messages"].to_string();
    let recovered = wire[2]["messages"].to_string();
    assert!(recovered.contains("Confirmed file content"));
    assert!(recovered.contains("a.txt"));
    assert!(!recovered.contains("tool_calls"));
    assert!(recovered.len() < rejected.len());
}

#[tokio::test]
async fn colab_gpu_uses_the_project_permission_gate_and_receives_each_tool_result() {
    use crate::services::colab_mcp::ColabMcp;
    for approved in [true, false] {
        let f = Fixture::new();
        let gate = PermissionGate::default();
        let runtime = AgentRuntime::default();
        let (colab, server) = ColabMcp::test_connection(vec![
            r#"<tool_call>{"name":"write_file","arguments":{"path":"a.txt","content":"blocked batch"}}</tool_call><tool_call>"#.to_owned(),
            r#"<think>Check approval before writing.</think><tool_call>{"name":"write_file","arguments":{"path":"a.txt","content":"new"}}</tool_call>"#.into(),
            r#"<tool_call>{"name":"read_file","arguments":{"path":"a.txt"}}</tool_call>"#.into(),
            "Finished using the actual tool result.".into(),
        ]);
        let (publish, mut updates) = port();
        let messages = messages();
        let (reply, ()) = tokio::time::timeout(Duration::from_secs(8), async {
            tokio::join!(
                run(&f.store, &gate, &runtime, "main", "s", "r",
                    super::AgentModel::Colab(&colab, 0, crate::services::colab_mcp::MODELS[0], None), &messages, true, publish),
                async {
                    let item = pending(&mut updates).await;
                    assert!(item.preview.diff.unwrap().contains("+new"));
                    assert_eq!(fs::read_to_string(f.project.join("a.txt")).unwrap(), "old");
                    runtime.respond(&f.store, &gate, "main", "s", "r", &item.id, approved).unwrap();
                }
            )
        }).await.unwrap();
        let reply = reply.unwrap();
        assert_eq!(reply.activities.len(), 4);
        assert_eq!(reply.activities[1].status,"succeeded");
        assert_eq!(reply.activities[0].preview.name,"model_diagnostic");
        assert!(reply.activities[0].output.contains("blocked batch"));
        assert!(reply.activities.iter().all(|a| a.preview.name != "list_files"));
        assert_eq!(reply.model_id, crate::services::colab_mcp::MODEL_ID);
        assert_eq!(reply.model_steps[1].thinking, "Check approval before writing.");
        assert_eq!(reply.model_steps[1].activity_start, 1);
        assert_eq!(reply.content, "Finished using the actual tool result.");
        let expected = if approved { "new" } else { "old" };
        assert_eq!(fs::read_to_string(f.project.join("a.txt")).unwrap(), expected);
        let requests = server.await.unwrap();
        assert_eq!(requests.len(), 4);
        assert_eq!(requests[0]["messages"].as_array().unwrap().last().unwrap()["content"],"Help");
        assert_eq!(requests[0]["thinking"], true);
        assert_eq!(requests[1]["thinking"], false);
        assert!(requests[1]["messages"].as_array().unwrap().last().unwrap()["content"].as_str().unwrap().contains("incomplete_tool_batch"));
        assert!(!requests[1]["messages"].as_array().unwrap().iter().any(|message| message["role"] == "tool"));
        assert_eq!(result(&requests[2])["status"], if approved { "succeeded" } else { "denied" });
        assert!(result(&requests[3])["output"].as_str().unwrap().contains(expected));
    }
}

#[tokio::test]
async fn colab_only_lists_directories_requested_by_model() {
    use crate::services::colab_mcp::ColabMcp;
    let f = Fixture::new();
    fs::create_dir_all(f.project.join("frontend/assets/icons")).unwrap();
    let (colab, model) = ColabMcp::test_connection(vec![
        r#"<tool_call>{"name":"list_files","arguments":{"path":"frontend"}}</tool_call>"#,
        "Done.",
    ]);
    let reply = run(&f.store,&PermissionGate::default(),&AgentRuntime::default(),
        "main","s","survey",super::AgentModel::Colab(&colab,0,crate::services::colab_mcp::MODELS[0], None),&messages(),false,Arc::new(|_|{})).await.unwrap();
    assert_eq!(reply.activities.len(),1);
    assert_eq!(reply.activities[0].preview.path.as_deref(),Some("frontend"));
    let wire = model.await.unwrap();
    assert!(!wire[0]["messages"].to_string().contains("frontend/assets"));
    assert!(result(&wire[1])["output"].as_str().unwrap().contains("assets"));
}

#[tokio::test]
async fn colab_news_skips_project_survey_with_an_attached_project() {
    use crate::services::colab_mcp::ColabMcp;
    let f = Fixture::new();
    fs::create_dir_all(f.project.join("frontend/assets")).unwrap();
    let gate = PermissionGate::default();
    let runtime = AgentRuntime::default();
    let draft = r#"[{"claim":"Sự kiện hôm nay"}]"#;
    let (colab, server) = ColabMcp::test_connection(vec![draft]);
    let mut turns = messages();
    turns.last_mut().unwrap().content = "Chuyện gì đang diễn ra ở Mỹ?".into();
    let reply = tokio::time::timeout(Duration::from_secs(8), run(
        &f.store, &gate, &runtime, "main", "s", "news",
        super::AgentModel::Colab(&colab, 0, crate::services::colab_mcp::MODELS[0], None), &turns, false, Arc::new(|_| {}),
    )).await.unwrap().unwrap();
    assert!(reply.activities.iter().all(|step| step.preview.name != "list_files"));
    let requests = server.await.unwrap();
    let prompt = requests[0]["messages"].to_string();
    assert!(!prompt.contains("This turn requests public web research"));
    assert!(!prompt.contains("frontend/assets"));
}

#[tokio::test]
async fn colab_requests_parent_approval_before_child_and_respects_denial() {
    use crate::services::colab_mcp::ColabMcp;
    for approved in [true, false] {
        let f = Fixture::new();
        let gate = PermissionGate::default();
        let runtime = AgentRuntime::default();
        let (colab, server) = ColabMcp::test_connection(vec![
            "I'll create the core directory next.\n<tool_call>{\"name\":\"create_directory\",\"arguments\":{\"path\":\"frontend/core\"}}</tool_call>",
            "Finished checking the folder result.",
        ]);
        let (publish, mut updates) = port();
        let mut turns = messages();
        turns.last_mut().unwrap().code_mode = approved;
        let (reply, ()) = tokio::time::timeout(Duration::from_secs(8), async {
            tokio::join!(
                run(&f.store, &gate, &runtime, "main", "s", "r", super::AgentModel::Colab(&colab, 0, crate::services::colab_mcp::MODELS[0], None), &turns, false, publish),
                async {
                    let parent = pending(&mut updates).await;
                    assert_eq!(parent.preview.path.as_deref(), Some("frontend"));
                    assert!(!f.project.join("frontend").exists());
                    runtime.respond(&f.store, &gate, "main", "s", "r", &parent.id, approved).unwrap();
                    if approved {
                        loop {
                            let child = pending(&mut updates).await;
                            if child.id == parent.id {
                                continue;
                            }
                            assert_eq!(child.preview.path.as_deref(), Some("frontend/core"));
                            assert!(f.project.join("frontend").is_dir());
                            assert!(!f.project.join("frontend/core").exists());
                            runtime.respond(&f.store, &gate, "main", "s", "r", &child.id, true).unwrap();
                            break;
                        }
                    }
                }
            )
        }).await.unwrap();
        let reply = reply.unwrap();
        assert_eq!(reply.content, "I'll create the core directory next.\nFinished checking the folder result.");
        assert_eq!(f.project.join("frontend").exists(), approved);
        assert_eq!(f.project.join("frontend/core").exists(), approved);
        let requests = server.await.unwrap();
        assert_eq!(requests[0]["messages"].as_array().unwrap().last().unwrap()["content"],"Help");
        assert_eq!(result(&requests[1])["status"], if approved { "succeeded" } else { "denied" });
        let results = requests[1]["messages"].as_array().unwrap().iter().filter(|turn| turn["role"] == "tool").count();
        assert_eq!(results, 1, "the model receives one result for its original call");
    }
}
#[tokio::test]
async fn native_model_write_waits_for_exact_owner_approval_then_returns_real_result() {
    let f = Fixture::new();
    let gate = PermissionGate::default();
    let runtime = AgentRuntime::default();
    let (endpoint, server) = server(vec![
        tool("write_file", json!({"path":"a.txt","content":"new"})),
        finished(),
    ]);
    let (publish, mut updates) = port();
    let messages = messages();
    let (reply, ()) = tokio::time::timeout(Duration::from_secs(8), async {
        tokio::join!(
            run(&f.store, &gate, &runtime, "main", "s", "r", &endpoint, &messages, false, publish),
            async {
                let item = pending(&mut updates).await;
                assert_eq!(fs::read_to_string(f.project.join("a.txt")).unwrap(), "old");
                let diff = item.preview.diff.unwrap();
                assert!(diff.contains("-old") && diff.contains("+new"));
                assert!(runtime
                    .respond(&f.store, &gate, "chat", "s", "r", &item.id, true)
                    .is_err());
                assert!(runtime
                    .respond(&f.store, &gate, "main", "s", "wrong", &item.id, true)
                    .is_err());
                runtime
                    .respond(&f.store, &gate, "main", "s", "r", &item.id, true)
                    .unwrap();
                assert!(runtime
                    .respond(&f.store, &gate, "main", "s", "r", &item.id, true)
                    .is_err());
            }
        )
    })
    .await
    .unwrap();
    let reply = reply.unwrap();
    assert_eq!(fs::read_to_string(f.project.join("a.txt")).unwrap(), "new");
    assert_eq!(reply.activities[0].status, "succeeded");
    let requests = server.join().unwrap();
    assert!(!requests[0]["messages"][0]["content"].as_str().unwrap().contains("Current permission mode:"));
    assert_eq!(result(&requests[1])["status"], "succeeded");
}
#[tokio::test]
async fn missing_edit_anchor_reports_recovery_and_allows_a_rewrite_after_reading() {
    let f = Fixture::new();
    let path = f.project.join("sensor.py");
    let original = format!("{}def sample_sensor():\n    return 25\n", "# header\n".repeat(70));
    fs::write(&path, &original).unwrap();
    let mut session = f.store.load_session("s").unwrap();
    session["revision"] = json!(2);
    session["approvalMode"] = json!("full");
    f.store.save_session(session).unwrap();
    let mismatch = json!({"path":"sensor.py","old_string":"def sample_sensor():\n    return 20","new_string":"def sample_sensor():\n    return 30"});
    let corrected = json!({"path":"sensor.py","old_string":"    return 25","new_string":"    return 30"});
    let rewritten = original.replace("return 25", "return 35");
    let (endpoint, server) = server(vec![
        tool("read_file", json!({"path":"sensor.py","offset":65,"limit":8})),
        tool("edit_file", mismatch.clone()),
        tool("edit_file", json!({"path":"./sensor.py","old_string":mismatch["old_string"],"new_string":"unsafe alternative"})),
        tool("write_file", json!({"path":"sensor.py","content":"overwrite"})),
        tool("edit_file", corrected.clone()),
        tool("read_file", json!({"path":"sensor.py","offset":68,"limit":12})),
        tool("edit_file", corrected),
        tool("edit_file", mismatch),
        tool("read_file", json!({"path":"sensor.py","offset":1,"limit":100})),
        tool("write_file", json!({"path":"sensor.py","content":rewritten})),
        finished(),
    ]);
    let reply = run(&f.store, &PermissionGate::default(), &AgentRuntime::default(), "main", "s",
        "edit-recovery", &endpoint, &messages(), false, Arc::new(|_| {})).await.unwrap();
    assert_eq!(fs::read_to_string(path).unwrap(), rewritten);
    assert_eq!(reply.activities.iter().filter(|activity| {
        activity.preview.name == "write_file" && activity.status == "succeeded"
    }).count(), 1);
    assert_eq!(reply.activities[1].preview.request_source.as_deref(), Some("def sample_sensor():\n    return 30"));
    assert_eq!(reply.activities[3].preview.request_source.as_deref(), Some("overwrite"));
    assert!(reply.activities[6].preview.diff.is_some());
    let requests = server.join().unwrap();
    let failure = result(&requests[2]);
    assert_eq!(failure["outcome"], "edit_text_not_found");
    assert_eq!(failure["nextTool"]["name"], "read_file");
    assert_eq!(failure["nextTool"]["arguments"]["path"], "sensor.py");
    assert_eq!(failure["nextTool"]["arguments"]["offset"], 68);
    assert_eq!(result(&requests[3])["repeatSkipped"], true);
    assert_eq!(result(&requests[4])["outcome"], "edit_recovery_read_required");
    assert_eq!(result(&requests[5])["outcome"], "edit_recovery_read_required");
    assert_eq!(result(&requests[7])["verified"], true);
    assert_eq!(result(&requests[10])["status"], "succeeded");
}

#[tokio::test]
async fn edit_mismatch_is_an_error_and_matching_config_allows_the_next_file() {
    let f = Fixture::new();
    let config = f.project.join("config.json");
    let original = "{\"port\": 8000, \"sampling_interval\": 5}";
    fs::write(&config, original).unwrap();
    let (endpoint, server) = server(vec![
        tool("read_file", json!({"path":"config.json"})),
        tool("edit_file", json!({"path":"config.json","old_string":"\"sampling_interval\": 10","new_string":"\"sampling_interval\": 15"})),
        tool("read_file", json!({"path":"config.json","offset":1,"limit":10})),
        tool("edit_file", json!({"path":"config.json","old_string":"\"sampling_interval\": 5","new_string":"\"sampling_interval\": 5"})),
        tool("read_file", json!({"path":"a.txt"})),
        finished(),
    ]);
    let reply = run(
        &f.store, &PermissionGate::default(), &AgentRuntime::default(), "main", "s",
        "edit-config", &endpoint, &messages(), false, Arc::new(|_| {}),
    ).await.unwrap();
    assert_eq!(fs::read_to_string(config).unwrap(), original);
    assert_eq!(reply.activities.iter().map(|a| a.status.as_str()).collect::<Vec<_>>(),
        ["succeeded", "error", "succeeded", "succeeded", "succeeded"]);
    let requests = server.join().unwrap();
    let failed = result(&requests[2]);
    assert_eq!(failed["outcome"], "edit_text_not_found");
    assert_eq!(failed["changed"], false);
    assert!(failed["error"].as_str().unwrap().contains("old_string"));
    let unchanged = result(&requests[4]);
    assert_eq!(unchanged["outcome"], "unchanged");
    assert_eq!(unchanged["changed"], false);
    assert!(unchanged["guidance"].as_str().unwrap().contains("next"));
}

#[tokio::test]
async fn model_reads_edits_after_approval_and_verifies_persisted_text() {
    let f = Fixture::new();
    let path = f.project.join("a.txt");
    fs::write(&path, "prefix\nold\nsuffix\n").unwrap();
    let gate = PermissionGate::default();
    let runtime = AgentRuntime::default();
    let (endpoint, server) = server(vec![
        tool("edit_file", json!({"path":"a.txt","old_string":"old","new_string":"new"})),
        tool("read_file", json!({"path":"./a.txt","offset":2,"limit":1})),
        tool("edit_file", json!({"path":"a.txt","old_string":"old","new_string":"new"})),
        tool("read_file", json!({"path":"a.txt","offset":2,"limit":1})),
        finished(),
    ]);
    let (publish, mut updates) = port();
    let turns = messages();
    let (reply, ()) = tokio::time::timeout(Duration::from_secs(8), async {
        tokio::join!(
            run(&f.store, &gate, &runtime, "main", "s", "r", &endpoint, &turns, false, publish),
            async {
                let item = pending(&mut updates).await;
                assert_eq!(item.preview.name, "edit_file");
                let diff = item.preview.diff.unwrap();
                assert!(diff.contains("@@ -2,1 +2,1 @@\n-old\n+new\n"));
                assert_eq!(fs::read_to_string(&path).unwrap(), "prefix\nold\nsuffix\n");
                runtime.respond(&f.store, &gate, "main", "s", "r", &item.id, true).unwrap();
            }
        )
    }).await.unwrap();
    let reply = reply.unwrap();
    assert_eq!(reply.activities.len(), 4);
    assert_eq!(reply.activities[0].status, "error");
    assert_eq!(fs::read_to_string(&path).unwrap(), "prefix\nnew\nsuffix\n");
    let requests = server.join().unwrap();
    assert_eq!(result(&requests[1])["outcome"], "read_required");
    assert!(result(&requests[2])["output"].as_str().unwrap().starts_with("2\told\n"));
    assert_eq!(result(&requests[3])["verified"], true);
    assert!(result(&requests[4])["output"].as_str().unwrap().starts_with("2\tnew\n"));
}

#[tokio::test]
#[ignore = "Requires a user-authorized Ollama server and Qwen"]
async fn live_qwen_reads_edits_and_verifies_two_files_without_rewriting() {
    let fixture = Fixture::new();
    let expected = [("a.txt", "color=blue\nkeep=first\n"), ("b.txt", "color=blue\nkeep=second\n")];
    fs::write(fixture.project.join("a.txt"), "color=red\nkeep=first\n").unwrap();
    fs::write(fixture.project.join("b.txt"), "color=red\nkeep=second\n").unwrap();
    let endpoint = ChatEndpoint {
        connection: ConnectionConfig {
            protocol: "ollama".into(),
            base_url: std::env::var("APEX_QWEN_TEST_BASE_URL").expect("Set the Ollama base URL"),
            auth: "none".into(),
            api_key: String::new(),
        },
        model_id: std::env::var("APEX_QWEN_TEST_MODEL").unwrap_or_else(|_| "qwen3:8b".into()),
        model_name: "Qwen".into(),
        supports_thinking: true,
    };
    let gate = PermissionGate::default();
    let runtime = AgentRuntime::default();
    let turns = [ChatTurn {
        role: "user".into(),
        content: "Trong a.txt rồi b.txt, đổi color=red thành color=blue. Với từng tệp, gọi read_file trước, rồi edit_file chỉ sửa dòng màu. Nếu kết quả edit_file có verified=true thì Apex đã đọc lại và đối chiếu tệp trên đĩa, hãy chuyển sang tệp tiếp theo. Giữ nguyên dòng keep. Thực thi bằng công cụ rồi trả lời ngắn gọn bằng tiếng Việt.".into(),
        code_mode: false,
    }];
    let (publish, mut updates) = port();
    let approve = async {
        let mut seen = std::collections::HashSet::new();
        while let Some(items) = updates.recv().await {
            for item in items.into_iter().filter(|item| matches!(item.status.as_str(), "pending" | "succeeded" | "blocked" | "error")) {
                if !seen.insert((item.id.clone(), item.status.clone())) {
                    continue;
                }
                println!("Qwen {} {} {}", item.status, item.preview.name, item.preview.path.as_deref().unwrap_or(""));
                if item.status == "pending" {
                    let allowed = item.preview.name == "edit_file"
                        && matches!(item.preview.path.as_deref(), Some("a.txt" | "b.txt"))
                        && item.preview.diff.as_deref().is_some_and(|diff| diff.contains("\n-color=red\n+color=blue\n"));
                    runtime.respond(&fixture.store, &gate, "main", "s", "live-edit", &item.id, allowed).unwrap();
                }
            }
        }
    };
    let (reply, ()) = tokio::time::timeout(Duration::from_secs(300), async {
        tokio::join!(
            run(&fixture.store, &gate, &runtime, "main", "s", "live-edit", &endpoint, &turns, false, publish),
            approve
        )
    }).await.expect("Ollama live edit test timed out");
    let reply = reply.expect("Qwen should complete the requested edits");
    let actions: Vec<_> = reply.activities.iter()
        .filter(|item| item.status == "succeeded" && matches!(item.preview.name.as_str(), "read_file" | "edit_file" | "write_file"))
        .map(|item| (item.preview.name.as_str(), item.preview.path.as_deref().unwrap_or("")))
        .collect();
    assert!(actions.windows(2).any(|steps| steps == [("read_file", "a.txt"), ("edit_file", "a.txt")]), "{actions:?}");
    assert!(actions.windows(2).any(|steps| steps == [("read_file", "b.txt"), ("edit_file", "b.txt")]), "{actions:?}");
    let edits: Vec<_> = reply.activities.iter().filter(|item| item.preview.name == "edit_file").collect();
    assert_eq!(edits.len(), 2, "{actions:?}");
    for (edit, (path, _)) in edits.into_iter().zip(expected) {
        assert_eq!(edit.preview.path.as_deref(), Some(path));
        assert_eq!(edit.status, "succeeded");
        assert_eq!(edit.output, crate::services::agent_tools::FILE_EDIT_VERIFIED);
    }
    assert!(!reply.activities.iter().any(|item| item.preview.name == "write_file"));
    for (path, content) in expected {
        assert_eq!(fs::read_to_string(fixture.project.join(path)).unwrap(), content);
    }
    println!("Qwen completed two verified edits: {:?}", actions);
}

#[tokio::test]
async fn reject_never_writes_and_model_receives_denial() {
    let f = Fixture::new();
    let gate = PermissionGate::default();
    let runtime = AgentRuntime::default();
    let (endpoint, server) = server(vec![
        tool("write_file", json!({"path":"a.txt","content":"new"})),
        finished(),
    ]);
    let (publish, mut updates) = port();
    let messages = messages();
    let (reply, ()) = tokio::time::timeout(Duration::from_secs(8), async {
        tokio::join!(
            run(&f.store, &gate, &runtime, "main", "s", "r", &endpoint, &messages, false, publish),
            async {
                let item = pending(&mut updates).await;
                runtime
                    .respond(&f.store, &gate, "main", "s", "r", &item.id, false)
                    .unwrap();
            }
        )
    })
    .await
    .unwrap();
    assert_eq!(reply.unwrap().activities[0].status, "denied");
    assert_eq!(fs::read_to_string(f.project.join("a.txt")).unwrap(), "old");
    assert_eq!(result(&server.join().unwrap()[1])["status"], "denied");
}
#[tokio::test]
async fn stale_diff_is_not_applied_and_error_is_returned_to_model() {
    let f = Fixture::new();
    let gate = PermissionGate::default();
    let runtime = AgentRuntime::default();
    let (endpoint, server) = server(vec![
        tool("write_file", json!({"path":"a.txt","content":"new"})),
        finished(),
    ]);
    let (publish, mut updates) = port();
    let messages = messages();
    let (reply, ()) = tokio::time::timeout(Duration::from_secs(8), async {
        tokio::join!(
            run(&f.store, &gate, &runtime, "main", "s", "r", &endpoint, &messages, false, publish),
            async {
                let item = pending(&mut updates).await;
                fs::write(f.project.join("a.txt"), "external edit").unwrap();
                assert!(runtime
                    .respond(&f.store, &gate, "main", "s", "r", &item.id, true)
                    .is_err());
            }
        )
    })
    .await
    .unwrap();
    assert_eq!(reply.unwrap().activities[0].status, "error");
    assert_eq!(
        fs::read_to_string(f.project.join("a.txt")).unwrap(),
        "external edit"
    );
    assert_eq!(result(&server.join().unwrap()[1])["status"], "error");
}
#[tokio::test]
async fn stop_pending_approval_cancels_card_and_never_creates_a_file() {
    let f = Fixture::new();
    let gate = PermissionGate::default();
    let runtime = AgentRuntime::default();
    let (endpoint, server) = server(vec![tool(
        "write_file",
        json!({"path":"new.txt","content":"new"}),
    )]);
    let (publish, mut updates) = port();
    let messages = messages();
    let (reply, ()) = tokio::time::timeout(Duration::from_secs(8), async {
        tokio::join!(
            run(&f.store, &gate, &runtime, "main", "s", "r", &endpoint, &messages, false, publish),
            async {
                let item = pending(&mut updates).await;
                let job = runtime
                    .cancel_session(&gate, "main", "s", Some("r"))
                    .unwrap();
                assert_eq!(job.activities()[0].status, "cancelled");
                assert!(runtime
                    .respond(&f.store, &gate, "main", "s", "r", &item.id, true)
                    .is_err());
            }
        )
    })
    .await
    .unwrap();
    assert!(reply.is_err());
    assert!(!f.project.join("new.txt").exists());
    server.join().unwrap();
}
#[tokio::test]
async fn reading_is_real_and_does_not_request_approval() {
    let f = Fixture::new();
    let gate = PermissionGate::default();
    let runtime = AgentRuntime::default();
    let (endpoint, server) = server(vec![tool("read_file", json!({"path":"a.txt"})), finished()]);
    let (publish, mut updates) = port();
    let messages = messages();
    let reply = tokio::time::timeout(
        Duration::from_secs(8),
        run(
            &f.store, &gate, &runtime, "main", "s", "r", &endpoint, &messages, false, publish,
        ),
    )
    .await
    .unwrap()
    .unwrap();
    assert_eq!(reply.activities[0].status, "succeeded");
    while let Ok(items) = updates.try_recv() {
        assert!(!items.iter().any(|item| item.status == "pending"));
    }
    assert!(result(&server.join().unwrap()[1])["output"]
        .as_str()
        .unwrap()
        .contains("old"));
}
#[tokio::test]
async fn approved_command_runs_in_copy_and_model_receives_stdout_and_exit() {
    let f = Fixture::new();
    let gate = PermissionGate::default();
    let runtime = AgentRuntime::default();
    let command = "printf 'native box result\\n'; printf 'native box diagnostic\\n' >&2; printf changed > a.txt; exit 7";
    let (endpoint, server) = server(vec![
        tool("run_command", json!({"command":command,"shell":"bash"})),
        finished(),
    ]);
    let (publish, mut updates) = port();
    let messages = messages();
    let (reply, ()) = tokio::time::timeout(Duration::from_secs(8), async {
        tokio::join!(
            run(&f.store, &gate, &runtime, "main", "s", "r", &endpoint, &messages, false, publish),
            async {
                let item = pending(&mut updates).await;
                assert_eq!(item.preview.command.as_deref(), Some(command));
                assert_eq!(
                    item.preview.working_directory.as_deref(),
                    Some("/workspace")
                );
                runtime
                    .respond(&f.store, &gate, "main", "s", "r", &item.id, true)
                    .unwrap();
            }
        )
    })
    .await
    .unwrap();
    let reply = reply.unwrap();
    assert_eq!(reply.activities[0].exit_code, Some(7));
    assert_eq!(reply.activities[0].status, "error");
    assert!(reply.activities[0].output.contains("native box result"));
    assert!(reply.activities[0].output.contains("native box diagnostic"));
    assert_eq!(fs::read_to_string(f.project.join("a.txt")).unwrap(), "old");
    let requests = server.join().unwrap();
    let reported = result(&requests[1]);
    assert_eq!(reported["exitCode"], 7);
    assert_eq!(reply.prompt_documents.iter().map(|d| d.path.as_str()).collect::<Vec<_>>(),
        ["system-root.md", "runtime_environment"]);
    assert_eq!(reported["status"], "error");
    let output = reported["output"].as_str().unwrap();
    assert!(output.contains("native box result"));
    assert!(output.contains("native box diagnostic"));
}
#[tokio::test]
async fn assisted_mode_writes_and_tests_automatically_but_asks_before_each_delete() {
    for code in [false, true] {
        check_assisted_mode_writes_and_tests_automatically_but_asks_before_each_delete(code).await;
    }
}

async fn check_assisted_mode_writes_and_tests_automatically_but_asks_before_each_delete(code: bool) {
    let f = Fixture::new();
    let gate = PermissionGate::default();
    let runtime = AgentRuntime::default();
    let mut session = f.store.load_session("s").unwrap();
    session["revision"] = json!(2);
    session["approvalMode"] = json!("assisted");
    f.store.save_session(session).unwrap();
    fs::write(f.project.join("b.txt"), "keep until approved").unwrap();
    let (endpoint, server) = server(vec![
        tool("write_file", json!({"path":"a.txt","content":"new"})),
        tool(
            "run_command",
            json!({"command":"test \"$(cat a.txt)\" = new && printf 'test passed' && printf temporary > a.txt","shell":"bash"}),
        ),
        tool("delete_file", json!({"path":"a.txt"})),
        tool("delete_file", json!({"path":"b.txt"})),
        finished(),
    ]);
    let (publish, mut updates) = port();
    let mut messages = messages();
    messages[0].code_mode = code;
    let (reply, ()) = tokio::time::timeout(Duration::from_secs(8), async {
        tokio::join!(
            run(&f.store, &gate, &runtime, "main", "s", "r", &endpoint, &messages, false, publish),
            async {
                let mut last = String::new();
                for (path, allow) in [("a.txt", false), ("b.txt", true)] {
                    let item = loop {
                        let item = pending(&mut updates).await;
                        if item.id != last {
                            break item;
                        }
                    };
                    assert_eq!(item.preview.name, "delete_file");
                    assert_eq!(item.preview.path.as_deref(), Some(path));
                    assert!(f.project.join(path).exists());
                    assert_eq!(fs::read_to_string(f.project.join("a.txt")).unwrap(), "new");
                    runtime
                        .respond(&f.store, &gate, "main", "s", "r", &item.id, allow)
                        .unwrap();
                    last = item.id;
                }
            }
        )
    })
    .await
    .unwrap();
    let reply = reply.unwrap();
    let diff = reply.activities[0].preview.diff.as_deref().unwrap();
    assert!(diff.contains("-old") && diff.contains("+new"));
    assert_eq!(reply.activities[0].status, "succeeded");
    assert_eq!(reply.activities[1].exit_code, Some(0));
    assert!(reply.activities[1].output.contains("test passed"));
    assert_eq!(reply.activities[2].status, "denied");
    assert_eq!(reply.activities[3].status, "succeeded");
    assert_eq!(fs::read_to_string(f.project.join("a.txt")).unwrap(), "new");
    assert!(!f.project.join("b.txt").exists());
    let requests = server.join().unwrap();
    assert!(!requests[0]["messages"][0]["content"].as_str().unwrap().contains("Current permission mode:"));
    assert!(result(&requests[2])["output"]
        .as_str()
        .unwrap()
        .contains("test passed"));
    assert_eq!(result(&requests[3])["status"], "denied");
}

#[tokio::test]
async fn full_access_creates_directory_edits_runs_and_deletes_without_waiting_for_approval() {
    let f = Fixture::new();
    let gate = PermissionGate::default();
    let runtime = AgentRuntime::default();
    let mut session = f.store.load_session("s").unwrap();
    session["revision"] = json!(2);
    session["approvalMode"] = json!("full");
    f.store.save_session(session).unwrap();
    let (endpoint, server) = server(vec![
        tool("create_directory", json!({"path":"generated"})),
        tool(
            "write_file",
            json!({"path":"generated/example.txt","content":"created"}),
        ),
        tool("write_file", json!({"path":"a.txt","content":"edited"})),
        tool(
            "run_command",
            json!({"shell":"bash","command":"test \"$(cat generated/example.txt)\" = created && printf 'verified' && rm a.txt"}),
        ),
        tool("delete_file", json!({"path":"generated/example.txt"})),
        tool("create_directory", json!({"path":"../outside-project"})),
        finished(),
    ]);
    let (publish, mut updates) = port();
    let (change_tx, mut changes) = tokio::sync::mpsc::unbounded_channel();
    let publish: Publisher = Arc::new(move |update| match update {
        AgentUpdate::WorkspaceChanged {
            project_id,
            relative_parent,
        } => {
            let _ = change_tx.send((project_id, relative_parent));
        }
        other => publish(other),
    });
    let reply = tokio::time::timeout(
        Duration::from_secs(8),
        run(
            &f.store,
            &gate,
            &runtime,
            "main",
            "s",
            "r",
            &endpoint,
            &messages(),
            false,
            publish,
        ),
    )
    .await
    .unwrap()
    .unwrap();
    while let Ok(items) = updates.try_recv() {
        assert!(items.iter().all(|item| item.status != "pending"));
    }
    let mut parents = Vec::new();
    while let Ok((project_id, parent)) = changes.try_recv() {
        assert_eq!(project_id, "p");
        parents.push(parent);
    }
    assert_eq!(parents, ["", "generated", "", "generated"]);
    assert!(f.project.join("generated").is_dir());
    assert!(!f.project.join("generated/example.txt").exists());
    assert_eq!(
        fs::read_to_string(f.project.join("a.txt")).unwrap(),
        "edited"
    );
    assert!(!f.path.join("outside-project").exists());
    assert_eq!(reply.activities[3].exit_code, Some(0));
    assert!(reply.activities[2]
        .preview
        .diff
        .as_deref()
        .unwrap()
        .contains("+edited"));
    assert_eq!(reply.activities[4].status, "succeeded");
    assert_eq!(reply.activities[5].status, "blocked");
    let deletion = &reply.activities[4].id;
    assert_eq!(
        runtime.recoverable_deletions(&f.store, &gate, "s"),
        [deletion.clone()]
    );
    assert!(runtime
        .undo_deletion(&f.store, &gate, "wrong-session", deletion)
        .is_err());
    let changed = runtime
        .undo_deletion(&f.store, &gate, "s", deletion)
        .unwrap();
    assert_eq!(changed, ("p".into(), "generated".into()));
    assert_eq!(
        fs::read_to_string(f.project.join("generated/example.txt")).unwrap(),
        "created"
    );
    assert!(runtime
        .recoverable_deletions(&f.store, &gate, "s")
        .is_empty());
    assert!(runtime
        .undo_deletion(&f.store, &gate, "s", deletion)
        .is_err());
    let requests = server.join().unwrap();
    assert!(!requests[0]["messages"][0]["content"].as_str().unwrap().contains("Current permission mode:"));
    assert!(result(&requests[4])["output"]
        .as_str()
        .unwrap()
        .contains("verified"));
}
#[test]
fn interrupted_activity_only_progress_survives_native_storage_and_retry_history() {
    let f = Fixture::new();
    let activity = AgentActivity {
        id: "act".into(),
        tool_call_id: "call".into(),
        session_id: "s".into(),
        request_id: "r".into(),
        status: "succeeded".into(),
        preview: ToolPreview {
            name: "write_file".into(),
            path: Some("a.txt".into()),
            ..Default::default()
        },
        output: "applied".into(),
        error: None,
        exit_code: None,
    };
    let mut before = crate::services::models::chat_types::ModelStep::new(0);
    before.thinking = "before-marker".into();
    before.thinking_ms = Some(10);
    let mut after = crate::services::models::chat_types::ModelStep::new(1);
    after.thinking = "after-marker".into();
    let partial = ChatPartial {
        model_steps: vec![before, after],
        prompt_documents: vec![],
        activities: vec![activity],
        session_id: "s".into(),
        request_id: "r".into(),
        sequence: 1,
        content: String::new(),
        thinking: String::new(),
        thinking_active: false,
        thinking_ms: None,
        model_id: "m".into(),
        model_name: "Model".into(),
        parent_message_id: Some("u".into()),
    };
    assert!(f.store.save_interrupted_chat(&partial).unwrap());
    let session = f.store.load_session("s").unwrap();
    assert_eq!(
        session["messages"][1]["activities"][0]["status"],
        "succeeded"
    );
    let stored = &session["messages"][1]["modelSteps"];
    assert_eq!(stored[0]["thinking"], "before-marker");
    assert_eq!(stored[0]["thinkingMs"], 10);
    assert_eq!(stored[1]["thinking"], "after-marker");
    assert_eq!(stored[1]["activityStart"], 1);
    let messages = crate::services::models::chat_history::messages(&session).unwrap();
    assert!(messages.iter().all(|m| !m.content.contains("-marker")));
    assert!(messages
        .iter()
        .any(|message| message.content.contains("Recorded tool activity")));
    assert_eq!(messages.last().unwrap().role, "user");
}

#[tokio::test]
async fn stopping_a_running_command_retains_actual_stdout_and_finishes_before_returning() {
    let f = Fixture::new();
    let gate = PermissionGate::default();
    let runtime = AgentRuntime::default();
    let (endpoint, server) = server(vec![tool(
        "run_command",
        json!({"command":"printf ready; sleep 30","shell":"bash"}),
    )]);
    let (publish, mut updates) = port();
    let messages = messages();
    let (reply, ()) = tokio::time::timeout(Duration::from_secs(8), async {
        tokio::join!(
            run(&f.store, &gate, &runtime, "main", "s", "r", &endpoint, &messages, false, publish),
            async {
                let item = pending(&mut updates).await;
                runtime
                    .respond(&f.store, &gate, "main", "s", "r", &item.id, true)
                    .unwrap();
                loop {
                    let items = updates.recv().await.unwrap();
                    if items.iter().any(|item| item.output.contains("ready")) {
                        break;
                    }
                }
                let job = runtime
                    .cancel_session(&gate, "main", "s", Some("r"))
                    .unwrap();
                let items = job.activities();
                assert_eq!(items[0].status, "cancelled");
                assert!(items[0].output.contains("ready"));
            }
        )
    })
    .await
    .unwrap();
    assert!(reply.is_err());
    server.join().unwrap();
}
#[tokio::test]
async fn repeated_rejected_operation_is_not_prompted_or_executed_again_in_same_turn() {
    let f = Fixture::new();
    let gate = PermissionGate::default();
    let runtime = AgentRuntime::default();
    let rejected = tool("write_file", json!({"path":"a.txt","content":"new"}));
    let (endpoint, server) = server(vec![rejected.clone(), rejected, finished()]);
    let (publish, mut updates) = port();
    let messages = messages();
    let (reply, ()) = tokio::time::timeout(Duration::from_secs(8), async {
        tokio::join!(
            run(&f.store, &gate, &runtime, "main", "s", "r", &endpoint, &messages, false, publish),
            async {
                let item = pending(&mut updates).await;
                runtime
                    .respond(&f.store, &gate, "main", "s", "r", &item.id, false)
                    .unwrap();
            }
        )
    })
    .await
    .unwrap();
    let reply = reply.unwrap();
    assert_eq!(reply.activities.len(), 2);
    assert!(reply.activities.iter().all(|item| item.status == "denied"));
    while let Ok(items) = updates.try_recv() {
        assert!(!items.iter().any(|item| item.status == "pending"));
    }
    assert_eq!(fs::read_to_string(f.project.join("a.txt")).unwrap(), "old");
    server.join().unwrap();
}
#[test]
fn interrupted_regeneration_keeps_prior_completed_operations_and_normalizes_stale_cards() {
    let f = Fixture::new();
    let mut session = f.store.load_session("s").unwrap();
    session["revision"] = json!(2);
    session["messages"].as_array_mut().unwrap().push(json!({"id":"old","role":"assistant","content":"Done","requestId":"old-request","activities":[{"id":"old-act","status":"succeeded","preview":{"name":"write_file"}}]}));
    f.store.save_session(session).unwrap();
    let partial = ChatPartial {
        model_steps: vec![],
        prompt_documents: vec![],
        activities: vec![AgentActivity {
            id: "new-act".into(),
            tool_call_id: "call".into(),
            session_id: "s".into(),
            request_id: "new-request".into(),
            status: "pending".into(),
            preview: ToolPreview {
                name: "run_command".into(),
                ..Default::default()
            },
            output: String::new(),
            error: None,
            exit_code: None,
        }],
        session_id: "s".into(),
        request_id: "new-request".into(),
        sequence: 1,
        content: String::new(),
        thinking: String::new(),
        thinking_active: false,
        thinking_ms: None,
        model_id: "m".into(),
        model_name: "Model".into(),
        parent_message_id: Some("u".into()),
    };
    assert!(f.store.save_interrupted_chat(&partial).unwrap());
    let session = f.store.load_session("s").unwrap();
    assert_eq!(session["messages"].as_array().unwrap().len(), 3);
    assert_eq!(session["messages"][1]["id"], "old");
    assert_eq!(
        session["messages"][2]["activities"][0]["status"],
        "cancelled"
    );
}

fn search_fixture() -> (Fixture, Vec<ChatTurn>) {
    let fixture = Fixture::new();
    fs::create_dir(fixture.project.join("src")).unwrap();
    fs::write(
        fixture.project.join("src/auth.ts"),
        "export const handleLogin = () => 'fixture ok';\n",
    )
    .unwrap();
    fs::write(
        fixture.project.join("src/other.ts"),
        "const unrelated = 'private-to-fixture';\n",
    )
    .unwrap();
    let messages = vec![ChatTurn {
        role: "user".into(),
        content: "Xem cây thư mục cấp đầu bằng list_files. Sau đó dùng search_files tìm handleLogin trong src, rồi dùng read_file mở đúng tệp có kết quả và giải thích ngắn gọn.".into(),
        code_mode: false,
    }];
    (fixture, messages)
}

#[tokio::test]
async fn thinking_only_ollama_retries_and_reads_project_via_incremental_tool_results() {
    let (fixture, messages) = search_fixture();
    let (mut endpoint, server) = server(vec![
        json!({"message":{"role":"assistant","thinking":"I should list files."},"done":true,"done_reason":"length"}),
        tool("list_files", json!({})),
        tool("search_files", json!({"path":"src","query":"handleLogin"})),
        tool("read_file", json!({"path":"src/auth.ts"})),
        finished(),
    ]);
    endpoint.supports_thinking = true;
    let (publish, mut updates) = port();
    let reply = run(
        &fixture.store,
        &PermissionGate::default(),
        &AgentRuntime::default(),
        "main",
        "s",
        "r",
        &endpoint,
        &messages,
        true,
        publish,
    )
    .await
    .unwrap();

    let requests = server.join().unwrap();
    assert_eq!(requests[0]["think"], true);
    assert_eq!(requests[1]["think"], false);
    assert!(requests[2..].iter().all(|request| request["think"] == true));
    assert_eq!(requests[0]["messages"][1], requests[1]["messages"][1]);
    assert!(requests[1]["messages"].as_array().unwrap().last().unwrap()["content"].as_str().unwrap().contains("thinking_only"));
    assert_eq!(requests[1]["tools"], requests[0]["tools"]);
    assert!(requests
        .iter()
        .all(|request| !request.to_string().contains("private-to-fixture")));
    assert!(result(&requests[2])["output"]
        .as_str()
        .unwrap()
        .contains("src/"));
    assert!(!result(&requests[2])["output"]
        .as_str()
        .unwrap()
        .contains("handleLogin"));
    assert!(result(&requests[3])["output"]
        .as_str()
        .unwrap()
        .contains("src/auth.ts:1:"));
    assert_eq!(
        result(&requests[4])["output"],
        "1\texport const handleLogin = () => 'fixture ok';\n"
    );
    assert_eq!(reply.model_steps[0].thinking, "I should list files.");
    assert_eq!(reply.model_steps[1].activity_start, 1);
    assert!(reply.model_steps[1].thinking.is_empty());
    assert_eq!(
        reply
            .activities
            .iter()
            .map(|item| item.preview.name.as_str())
            .collect::<Vec<_>>(),
        ["model_diagnostic", "model_diagnostic", "list_files", "search_files", "read_file"]
    );
    assert!(reply.activities[0].output.contains("I should list files."));
    assert!(!requests[1]["messages"][0]["content"].as_str().unwrap().contains("I should list files."));
    assert_eq!(reply.activities[2].preview.path.as_deref(), Some("."));
    while let Ok(items) = updates.try_recv() {
        assert!(items.iter().all(|activity| activity.status != "pending"));
    }
}

#[tokio::test]
#[ignore = "Requires a running Ollama server with qwen3:8b and explicit opt-in"]
async fn live_qwen_reads_synthetic_project_via_three_tools() {
    let (fixture, mut messages) = search_fixture();
    messages[0].content = "What exact value does handleLogin return? First call list_files on the project root to locate src. After listing, call search_files in src for handleLogin and then read_file on the matching file. The root listing alone cannot answer the question. Quote the exact return value only after reading the file.".into();
    let endpoint = ChatEndpoint {
        connection: ConnectionConfig {
            protocol: "ollama".into(),
            base_url: std::env::var("APEX_QWEN_TEST_BASE_URL").expect("Set the Ollama base URL"),
            auth: "none".into(),
            api_key: String::new(),
        },
        model_id: "qwen3:8b".into(),
        model_name: "Qwen3 8B".into(),
        supports_thinking: true,
    };
    let gate = PermissionGate::default();
    let runtime = AgentRuntime::default();
    let mut reported = std::collections::HashSet::new();
    let (publish, mut updates) = port();
    let observer = tokio::spawn(async move {
        while let Some(items) = updates.recv().await {
            for item in items {
                if item.status == "succeeded" && reported.insert(item.id) {
                    println!("Qwen ran {}", item.preview.name);
                }
            }
        }
    });
    let reply = tokio::time::timeout(
        Duration::from_secs(240),
        run(
            &fixture.store,
            &gate,
            &runtime,
            "main",
            "s",
            "r",
            &endpoint,
            &messages,
            true,
            publish,
        ),
    )
    .await
    .expect("Ollama live test timed out")
    .expect("Qwen should finish the tool sequence");
    observer.await.unwrap();
    let actions: Vec<_> = reply
        .activities
        .iter()
        .map(|item| (item.preview.name.as_str(), item.status.as_str()))
        .collect();
    assert!(
        actions.windows(3).any(|steps| steps
            == [
                ("list_files", "succeeded"),
                ("search_files", "succeeded"),
                ("read_file", "succeeded")
            ]),
        "{actions:?}; final response: {}",
        reply.content
    );
    assert!(!reply.content.trim().is_empty());
    println!("Qwen tool sequence: {actions:?}");
}

#[tokio::test]
async fn model_receives_requested_files_and_supplies_its_own_report() {
    let fixture = Fixture::new();
    fs::write(
        fixture.project.join("package.json"),
        r#"{"dependencies":{"react":"19"},"scripts":{"dev":"vite"}}"#,
    )
    .unwrap();
    fs::write(
        fixture.project.join("vite.config.ts"),
        "export default { base: './' };",
    )
    .unwrap();
    fs::write(fixture.project.join(".env"), "NOT_PART_OF_ANALYSIS").unwrap();
    let (endpoint, server) = server(vec![tool("read_tool_catalog", json!({"branch":"code"})), tool("read_file", json!({"path":"package.json"})), tool("read_file", json!({"path":"vite.config.ts"})), finished()]);
    let (publish, mut updates) = port();
    let messages = [ChatTurn {
        role: "user".into(),
        content: "Phân tích dự án này dùng công nghệ gì và chạy như thế nào?".into(),
        code_mode: false,
    }];
    let reply = run(
        &fixture.store,
        &PermissionGate::default(),
        &AgentRuntime::default(),
        "main",
        "s",
        "r",
        &endpoint,
        &messages,
        false,
        publish,
    )
    .await
    .unwrap();
    let requests = server.join().unwrap();
    assert_eq!(reply.content,"Finished using the actual tool result.");
    let sent = requests[3]["messages"].to_string();
    assert!(sent.contains("package.json") && sent.contains("vite.config.ts"));
    assert!(
        sent.contains("react") && sent.contains("base:") && !sent.contains("NOT_PART_OF_ANALYSIS")
    );
    assert_eq!(
        reply
            .activities
            .iter().skip(1)
            .map(|item| (
                item.preview.name.as_str(),
                item.preview.path.as_deref(),
                item.status.as_str()
            ))
            .collect::<Vec<_>>(),
        [
            ("read_file", Some("package.json"), "succeeded"),
            ("read_file", Some("vite.config.ts"), "succeeded")
        ]
    );
    while let Ok(items) = updates.try_recv() {
        assert!(items.iter().all(|item| item.status != "pending"));
    }
}

#[tokio::test]
async fn copy_file_model_receives_metadata_after_approval_and_no_content() {
    for code in [false, true] {
        check_copy_file_model_receives_metadata_after_approval_and_no_content(code).await;
    }
}

async fn check_copy_file_model_receives_metadata_after_approval_and_no_content(code: bool) {
    let f = Fixture::new();
    let marker = "source content stays on disk";
    fs::write(f.project.join("a.txt"), marker).unwrap();
    fs::create_dir(f.project.join("nested")).unwrap();
    let gate = PermissionGate::default();
    let runtime = AgentRuntime::default();
    let (endpoint, server) = server(vec![
        tool("copy_file", json!({"source":"a.txt","destination":"denied.txt"})),
        tool("copy_file", json!({"source":"a.txt","destination":"nested/copy.txt"})),
        finished(),
    ]);
    let (publish, mut updates) = port();
    let changes = std::sync::Mutex::new(Vec::new());
    let changes = Arc::new(changes);
    let seen = changes.clone();
    let publish: Publisher = Arc::new(move |update| match update {
        AgentUpdate::WorkspaceChanged { project_id, relative_parent } => seen.lock().unwrap().push((project_id, relative_parent)),
        _ => publish(update),
    });
    let mut messages = messages();
    messages[0].code_mode = code;
    let (reply, ()) = tokio::time::timeout(Duration::from_secs(8), async {
        tokio::join!(
            run(&f.store, &gate, &runtime, "main", "s", "r", &endpoint, &messages, false, publish),
            async {
                let first = pending(&mut updates).await;
                assert_eq!(first.preview.source_path.as_deref(), Some("a.txt"));
                assert_eq!(first.preview.path.as_deref(), Some("denied.txt"));
                runtime.respond(&f.store, &gate, "main", "s", "r", &first.id, false).unwrap();
                let second = loop {
                    let item = pending(&mut updates).await;
                    if item.id != first.id { break item; }
                };
                assert_eq!(second.preview.path.as_deref(), Some("nested/copy.txt"));
                assert!(!f.project.join("nested/copy.txt").exists());
                runtime.respond(&f.store, &gate, "main", "s", "r", &second.id, true).unwrap();
            }
        )
    }).await.unwrap();
    let reply = reply.unwrap();
    assert_eq!(reply.activities.last().unwrap().status, "succeeded");
    assert_eq!(fs::read_to_string(f.project.join("nested/copy.txt")).unwrap(), marker);
    assert!(!f.project.join("denied.txt").exists());
    assert_eq!(*changes.lock().unwrap(), [("p".to_owned(), "nested".to_owned())]);
    let requests = server.join().unwrap();
    assert!(offered(&requests[0],"check_environment"));
    assert_eq!(result(&requests[1])["status"], "denied");
    let copied = result(&requests[2]);
    assert_eq!(copied["status"], "succeeded");
    assert_eq!(serde_json::from_str::<Value>(copied["output"].as_str().unwrap()).unwrap(),
        json!({"destination":"nested/copy.txt","bytesCopied":marker.len()}));
    assert!(requests.iter().all(|request| !request.to_string().contains(marker)));
}

#[tokio::test]
async fn code_mode_executes_python_in_read_only_box_and_returns_only_stdout_to_model() {
    let f = Fixture::new();
    fs::write(f.project.join(".env"), "SECRET_KEEP_OUT").unwrap();
    let code = "items, before = parallel(lambda: list_files(), lambda: read_file('a.txt'))\nassert 'old' in before[0]['text']\nassert not any(item['path'] == '.env' for item in items)\ntry:\n    open('/workspace/created', 'w')\nexcept OSError:\n    print('workspace is read-only')\nelse:\n    raise RuntimeError('wrote to the box workspace')\n";
    let (endpoint, server) = server(vec![tool("code_mode", json!({"language":"python","code":code})), finished()]);
    let (publish, _) = port();
    let reply = run(&f.store, &PermissionGate::default(), &AgentRuntime::default(), "main", "s", "code-test", &endpoint,
        &[ChatTurn{role:"user".into(),content:"Inspect a.txt".into(), code_mode: true}], false, publish).await.unwrap();
    assert_eq!(reply.activities[0].status, "succeeded", "{:?}", reply.activities[0].error);
    assert_eq!(reply.activities[0].preview.shell.as_deref(), Some("python"));
    assert!(!f.project.join("created").exists());
    let requests = server.join().unwrap();
    assert_eq!(requests.len(), 2);
    assert!(offered(&requests[0],"check_environment"));

    assert_eq!(result(&requests[1])["output"], "workspace is read-only\n");
    assert_eq!(result(&requests[1])["projectFilesChanged"], false);
    assert!(!requests[1].to_string().contains("SECRET_KEEP_OUT"));
}

#[tokio::test]
#[ignore = "requires an installed JDK for Java Code Mode"]
async fn code_mode_java_reads_snapshot_without_project_writes() {
    let f = Fixture::new();
    fs::write(f.project.join(".env"), "test secret").unwrap();
    let code = r#"
import java.nio.file.*;

class Main {
    public static void main(String[] args) throws Exception {
        if (Files.exists(Path.of(".env"))) throw new AssertionError("unfiltered snapshot");
        var content = Files.readString(Path.of("a.txt"));
        try {
            Files.writeString(Path.of("created.txt"), content);
            throw new AssertionError("writable snapshot");
        } catch (FileSystemException expected) {
            System.out.println("read: " + content);
        }
    }
}
"#;
    let (endpoint, server) = server(vec![
        tool("code_mode", json!({"language":"java","code":code})),
        finished(),
    ]);
    let (publish, _) = port();
    let messages = [ChatTurn { role: "user".into(), content: "Read a.txt with Java".into(), code_mode: true }];
    let reply = run(&f.store, &PermissionGate::default(), &AgentRuntime::default(), "main", "s", "java-test", &endpoint, &messages, false, publish).await.unwrap();
    let activity = &reply.activities[0];
    assert_eq!(activity.status, "succeeded", "{:?}", activity.error);
    assert_eq!(activity.preview.shell.as_deref(), Some("java"));
    assert!(!f.project.join("created.txt").exists());
    assert_eq!(result(&server.join().unwrap()[1])["output"], "read: old\n");
}

#[tokio::test]
async fn code_mode_uses_message_metadata_without_a_visible_command() {
    let f = Fixture::new();
    let session = json!({"messages":[{"role":"user","content":"Read a.txt","codeMode":true}]});
    let messages = crate::services::models::chat_history::messages(&session).unwrap();
    let (endpoint, server) = server(vec![tool("code_mode", json!({"code":"print(read_file('a.txt')[0]['text'])"})), finished()]);
    let (publish, _) = port();
    let reply = run(&f.store, &PermissionGate::default(), &AgentRuntime::default(), "main", "s", "mode-metadata", &endpoint,
        &messages, false, publish).await.unwrap();
    assert_eq!(reply.activities[0].status, "succeeded");
    let requests = server.join().unwrap();
    assert_eq!(requests[0]["messages"][1]["content"], "Read a.txt");
    assert!(requests[0]["messages"][1].get("codeMode").is_none());
    assert!(offered(&requests[0],"check_environment"));
}

#[tokio::test]
async fn code_mode_keeps_tool_steps_in_chat_without_putting_them_in_model_input() {
    let f = Fixture::new();
    let code = "parallel(lambda: list_files(), lambda: search_files('old', '.'))\nread_file('a.txt', 1, 1)\nprint('done')";
    let (endpoint, server) = server(vec![tool("code_mode", json!({"code":code})), finished()]);
    let (publish, _) = port();
    let reply = run(&f.store, &PermissionGate::default(), &AgentRuntime::default(), "main", "s", "trace-test", &endpoint,
        &[ChatTurn { role: "user".into(), content: "Inspect the project".into(), code_mode: true }], false, publish).await.unwrap();
    let preview = serde_json::to_value(&reply.activities[0].preview).unwrap();
    let steps = preview["steps"].as_array().expect("missing runtime steps");
    assert_eq!(steps.len(), 3);
    assert!(steps.windows(2).all(|pair| pair[0]["sequence"].as_u64() < pair[1]["sequence"].as_u64()));
    assert!(steps.iter().any(|step| step["tool"] == "search_files" && step["query"] == "old"));
    let read = steps.iter().find(|step| step["tool"] == "read_file").unwrap();
    assert_eq!(read["path"], "a.txt");
    assert_eq!((read["startLine"].as_u64(), read["endLine"].as_u64()), (Some(1), Some(1)));
    let requests = server.join().unwrap();
    assert!(result(&requests[1])["steps"].is_null());
    assert_eq!(result(&requests[1])["output"], "done\n");
}

#[tokio::test]
async fn failed_code_mode_preserves_output_and_process_exit_code() {
    let f = Fixture::new();
    let code = "import sys\nsys.stdout.write('  stdout line\\n\\n')\nsys.stdout.flush()\nsys.stderr.write('  stderr line\\n')\nraise SystemExit(7)";
    let (endpoint, server) = server(vec![tool("code_mode", json!({"code":code})), tool("check_environment", json!({})),
        tool("check_environment", json!({})),
        tool("read_file", json!({"path":"a.txt"})), finished()]);
    let messages = [ChatTurn { role:"user".into(), content:"Inspect the project".into(), code_mode:true }];
    let reply = run(
        &f.store, &PermissionGate::default(), &AgentRuntime::default(), "main", "s",
        "raw-code-mode-log", &endpoint, &messages, false, Arc::new(|_| {}),
    ).await.unwrap();
    let activity = &reply.activities[0];
    assert_eq!(activity.status, "error");
    assert_eq!(activity.preview.execution_action.as_ref().unwrap()["mode"], "code");
    assert_eq!(activity.exit_code, Some(7));
    assert_eq!(activity.output, "  stdout line\n\n  stderr line\n");
    let requests = server.join().unwrap();
    let reported = result(&requests[1]);
    assert_eq!(reported["status"], "error");
    assert_eq!(reported["exitCode"], 7);
    assert_eq!(reply.prompt_documents.iter().map(|d| d.path.as_str()).collect::<Vec<_>>(),
        ["system-root.md", "runtime_environment", "runtime_environment"]);
    assert_eq!(reported["output"], activity.output);
    assert_eq!(reported["fallbackMode"], "standard");
    assert_eq!(reply.activities[1].preview.name, "code_mode_fallback");
    assert_eq!(reply.activities[4].preview.name, "read_file");
    assert_eq!(reply.activities[4].preview.execution_action.as_ref().unwrap()["mode"], "standard");
    assert_eq!(result(&requests[4])["status"], "succeeded");
}

#[tokio::test]
async fn code_mode_errors_guide_model_to_native_write() {
    let f = Fixture::new();
    let gate = PermissionGate::default();
    let runtime = AgentRuntime::default();
    let (endpoint, server) = server(vec![
        tool("code_mode", json!({"code": r#"write_file('index.html', '<p>private source marker</p>')\nprint('drafted')"#})),
        tool("code_mode", json!({"code":"write_file('index.html', '<p>private runtime source</p>')"})),
        tool("check_environment", json!({})),
        tool("check_environment", json!({})),
        tool("write_file", json!({"path":"index.html","content":"<p>Hello</p>"})),
        finished(),
    ]);
    let (publish, mut updates) = port();
    let messages = [ChatTurn { role: "user".into(), content: "Create index.html".into(), code_mode: true }];
    let (reply, ()) = tokio::time::timeout(Duration::from_secs(10), async {
        tokio::join!(
            run(&f.store, &gate, &runtime, "main", "s", "r", &endpoint, &messages, false, publish),
            async {
                let item = pending(&mut updates).await;
                assert_eq!(item.preview.path.as_deref(), Some("index.html"));
                assert!(!f.project.join("index.html").exists());
                runtime.respond(&f.store, &gate, "main", "s", "r", &item.id, true).unwrap();
            }
        )
    }).await.unwrap();
    let reply = reply.unwrap();
    assert_eq!(reply.activities[0].status, "error");
    let requests = server.join().unwrap();
    let first = result(&requests[1]);
    let diagnostic = first["output"].as_str().unwrap();
    assert!(diagnostic.contains("Python syntax error on line 1"), "{diagnostic}");
    assert!(diagnostic.contains("Retry code_mode"), "{diagnostic}");
    assert!(!diagnostic.contains("private source marker"));
    let second = result(&requests[2]);
    let diagnostic = second["output"].as_str().unwrap();
    assert!(diagnostic.contains("Call the native write_file tool directly"), "{diagnostic}");
    assert!(!diagnostic.contains("private runtime source"));

    assert_eq!(fs::read_to_string(f.project.join("index.html")).unwrap(), "<p>Hello</p>");
}

#[tokio::test]
async fn code_mode_cannot_write_to_the_project_or_publish_drafts() {
    let f = Fixture::new();
    let code = r#"
assert 'write_file' not in globals()
assert 'replace_text' not in globals()
from pathlib import Path
assert not Path('/run/apex-runtime/edits.json').exists()
Path('/workspace/index.html').write_text('<h1>Hello</h1>')
"#;
    let (endpoint, server) = server(vec![tool("code_mode", json!({"code":code})), finished()]);
    let (publish, _) = port();
    let messages = [ChatTurn { role: "user".into(), content: "Try to write from Code Mode".into(), code_mode: true }];
    let reply = run(&f.store, &PermissionGate::default(), &AgentRuntime::default(), "main", "s", "r", &endpoint, &messages, false, publish).await.unwrap();
    assert_eq!(reply.activities.len(), 2);
    assert_eq!(reply.activities[1].preview.name, "code_mode_fallback");
    assert_eq!(reply.activities[0].status, "error");
    assert!(!f.project.join("index.html").exists());
    let requests = server.join().unwrap();
    assert_eq!(result(&requests[1])["status"], "error");
    assert!(result(&requests[1])["output"].as_str().unwrap().contains("Read-only file system"));
}

#[tokio::test]
async fn code_mode_approval_rejects_a_stale_diff() {
    let f = Fixture::new();
    let gate = PermissionGate::default();
    let runtime = AgentRuntime::default();
    let (endpoint, server) = server(vec![
        tool("write_file", json!({"path":"a.txt","content":"new"})),
        finished(),
    ]);
    let (publish, mut updates) = port();
    let messages = [ChatTurn { role: "user".into(), content: "Change a.txt".into(), code_mode: true }];
    let (reply, ()) = tokio::time::timeout(Duration::from_secs(10), async {
        tokio::join!(
            run(&f.store, &gate, &runtime, "main", "s", "r", &endpoint, &messages, false, publish),
            async {
                let item = pending(&mut updates).await;
                assert!(item.preview.diff.as_deref().unwrap().contains("+new"));
                fs::write(f.project.join("a.txt"), "external edit").unwrap();
                assert!(runtime.respond(&f.store, &gate, "main", "s", "r", &item.id, true).is_err());
            }
        )
    }).await.expect("stale approval should end the write");
    assert!(reply.is_ok());
    assert_eq!(fs::read_to_string(f.project.join("a.txt")).unwrap(), "external edit");
    let requests = server.join().unwrap();
    assert_eq!(result(&requests[1])["status"], "error");
}

#[tokio::test]
async fn code_mode_creates_directory_then_writes_file_after_separate_approvals() {
    let f = Fixture::new();
    let gate = PermissionGate::default();
    let runtime = AgentRuntime::default();
    let (mut endpoint, server) = server(vec![
        tool("create_directory", json!({"path":"frontend"})),
        tool("write_file", json!({"path":"frontend/index.html","content":"<h1>Hello</h1>\n"})),
        finished(),
    ]);
    endpoint.supports_thinking = true;
    let (publish, mut updates) = port();
    let changes = Arc::new(std::sync::Mutex::new(Vec::new()));
    let observed = changes.clone();
    let publish: Publisher = Arc::new(move |update| match update {
        AgentUpdate::WorkspaceChanged { project_id, relative_parent } => {
            observed.lock().unwrap().push((project_id, relative_parent));
        }
        _ => publish(update),
    });
    let messages = [ChatTurn {
        role: "user".into(),
        content: "Create frontend/index.html".into(),
        code_mode: true,
    }];
    let (reply, ()) = tokio::time::timeout(Duration::from_secs(5), async {
        tokio::join!(
            run(&f.store, &gate, &runtime, "main", "s", "scaffold", &endpoint, &messages, true, publish),
            async {
                let directory = pending(&mut updates).await;
                assert_eq!(directory.preview.name, "create_directory");
                assert_eq!(directory.preview.path.as_deref(), Some("frontend"));
                assert!(!f.project.join("frontend").exists());
                runtime.respond(&f.store, &gate, "main", "s", "scaffold", &directory.id, true).unwrap();
                let file = loop {
                    let item = pending(&mut updates).await;
                    if item.id != directory.id { break item; }
                };
                assert!(f.project.join("frontend").is_dir());
                assert!(!f.project.join("frontend/index.html").exists());
                assert_eq!(file.preview.name, "write_file");
                assert!(file.preview.diff.as_deref().unwrap().contains("+<h1>Hello</h1>"));
                runtime.respond(&f.store, &gate, "main", "s", "scaffold", &file.id, true).unwrap();
            },
        )
    }).await.expect("Code Mode did not ask for folder and file approval");
    assert!(reply.unwrap().activities.iter().all(|activity| activity.status == "succeeded"));
    assert_eq!(fs::read_to_string(f.project.join("frontend/index.html")).unwrap(), "<h1>Hello</h1>\n");
    assert_eq!(*changes.lock().unwrap(), [("p".into(), "".into()), ("p".into(), "frontend".into())]);
    let requests = server.join().unwrap();
    assert!(offered(&requests[0],"check_environment"));
    assert_eq!(requests[0]["think"], true);
    assert!(requests[1..].iter().all(|request| request["think"] == true));
    assert_eq!(result(&requests[1])["status"], "succeeded");
    assert_eq!(result(&requests[2])["status"], "succeeded");
}

#[tokio::test]
async fn code_mode_recovers_from_repeated_empty_output_with_native_tools() {
    let f = Fixture::new();
    let draft = tool("code_mode", json!({"code": "html = '<h1>Draft</h1>'"}));
    let (endpoint, server) = server(vec![draft.clone(), draft, tool("read_file", json!({"path":"a.txt"})), finished()]);
    let messages = [ChatTurn {
        role: "user".into(), content: "Create index.html".into(), code_mode: true,
    }];
    let reply = run(
        &f.store, &PermissionGate::default(), &AgentRuntime::default(), "main", "s",
        "empty-box-repeat", &endpoint, &messages, false, Arc::new(|_| {}),
    ).await.unwrap();
    assert!(!f.project.join("index.html").exists());
    assert_eq!(reply.activities[0].status, "succeeded");
    assert_eq!(reply.activities[1].status, "blocked");
    assert_eq!(reply.activities[2].preview.name, "read_file");
    let requests = server.join().unwrap();
    assert_eq!(result(&requests[1])["projectFilesChanged"], false);
    assert!(result(&requests[2]).get("fallbackMode").is_none());
    assert_eq!(result(&requests[3])["status"], "succeeded");
    assert!(offered(&requests[2],"check_environment"));
}

#[tokio::test]
async fn code_mode_repeat_warning_still_allows_an_approved_native_write() {
    let f = Fixture::new();
    let gate = PermissionGate::default();
    let runtime = AgentRuntime::default();
    let draft = tool("code_mode", json!({"code": "html = '<h1>Draft</h1>'"}));
    let (endpoint, server) = server(vec![
        draft.clone(),
        draft,
        tool("write_file", json!({"path":"index.html","content":"<h1>Saved</h1>"})),
        finished(),
    ]);
    let (publish, mut updates) = port();
    let messages = [ChatTurn {
        role: "user".into(),
        content: "Create index.html".into(),
        code_mode: true,
    }];
    let (reply, ()) = tokio::time::timeout(Duration::from_secs(10), async {
        tokio::join!(
            run(&f.store, &gate, &runtime, "main", "s", "recover-box-repeat",
                &endpoint, &messages, false, publish),
            async {
                let item = pending(&mut updates).await;
                assert!(!f.project.join("index.html").exists());
                runtime.respond(&f.store, &gate, "main", "s", "recover-box-repeat",
                    &item.id, true).unwrap();
            }
        )
    }).await.unwrap();
    let reply = reply.unwrap();
    assert_eq!(reply.activities.iter().map(|a| a.status.as_str()).collect::<Vec<_>>(),
        ["succeeded", "blocked", "succeeded"]);
    assert_eq!(fs::read_to_string(f.project.join("index.html")).unwrap(), "<h1>Saved</h1>");
    assert_eq!(server.join().unwrap().len(), 4);
}

#[tokio::test]
async fn folder_scope_errors_show_attempted_paths_and_let_model_correct_them() {
    let f = Fixture::new();
    let gate = PermissionGate::default();
    let runtime = AgentRuntime::default();
    let (endpoint, server) = server(vec![
        tool("create_directory", json!({"path":"/workspace/frontend"})),
        tool("create_directory", json!({"path":"frontend/src"})),
        tool("create_directory", json!({"path":"frontend"})),
        finished(),
    ]);
    let (publish, mut updates) = port();
    let messages = [ChatTurn {
        role: "user".into(), content: "Create the frontend folder".into(), code_mode: true,
    }];
    let (reply, ()) = tokio::time::timeout(Duration::from_secs(10), async {
        tokio::join!(
            run(&f.store, &gate, &runtime, "main", "s", "folder-scope", &endpoint,
                &messages, false, publish),
            async {
                let item = pending(&mut updates).await;
                assert_eq!(item.preview.path.as_deref(), Some("frontend"));
                assert!(!f.project.join("frontend").exists());
                runtime.respond(&f.store, &gate, "main", "s", "folder-scope", &item.id, true).unwrap();
            },
        )
    }).await.unwrap();
    let activities = reply.unwrap().activities;
    assert_eq!(activities[0].preview.path.as_deref(), Some("/workspace/frontend"));
    assert_eq!(activities[0].error.as_deref(),
        Some("Use a project-relative path, such as frontend. Absolute paths are blocked."));
    assert_eq!(activities[1].preview.path.as_deref(), Some("frontend/src"));
    assert_eq!(activities[1].error.as_deref(),
        Some("The requested project path does not exist. Create any missing parent folder first."));
    assert!(f.project.join("frontend").is_dir());
    let requests = server.join().unwrap();
    assert_eq!(result(&requests[1])["error"], activities[0].error.as_deref().unwrap());
    assert_eq!(result(&requests[2])["error"], activities[1].error.as_deref().unwrap());
}

#[tokio::test]
async fn web_activity_tracks_parallel_batches_in_both_modes_in_order() {
    let fixture = Fixture::new();
    for code_mode in [false, true] {
        let (publisher, mut updates) = port();
        let (endpoint, requests) = server(vec![
            json!({"message":{"role":"assistant","tool_calls":[
                {"function":{"name":"web_fetch","arguments":{"url":"http://first.invalid"}}},
                {"function":{"name":"web_fetch","arguments":{"url":"http://second.invalid"}}}
            ]},"done":true}),
            finished(),
        ]);
        let mut turns = messages();
        turns[0].code_mode = code_mode;
        let reply = run(
            &fixture.store, &PermissionGate::default(), &AgentRuntime::default(),
            "main", "s", "web-activity", &endpoint, &turns, false, publisher,
        ).await.unwrap();
        let mut peak = 0;
        while let Ok(items) = updates.try_recv() {
            peak = peak.max(items.iter().filter(|item| item.status == "running").count());
        }
        assert_eq!(peak, 2, "code_mode={code_mode}");
        assert_eq!(reply.activities.len(), 2);
        assert_eq!(reply.activities[0].preview.query.as_deref(), Some("http://first.invalid"));
        assert_eq!(reply.activities[1].preview.query.as_deref(), Some("http://second.invalid"));
        assert!(reply.activities.iter().all(|activity| activity.status == "error"));
        let requests = requests.join().unwrap();
        let tool_outputs = requests[1]["messages"].as_array().unwrap().iter()
            .filter(|entry| entry["role"] == "tool").collect::<Vec<_>>();
        assert_eq!(tool_outputs.len(), 2);
        for output in tool_outputs {
            let result: Value = serde_json::from_str(output["content"].as_str().unwrap()).unwrap();
            assert_eq!(result["status"], "error");
            assert_eq!(result["stage"], "read");
            assert_eq!(result["code"], "URL_BLOCKED");
            assert_eq!(result["httpStatus"], 403);
        }
    }
}

#[tokio::test]
async fn code_mode_keeps_mode_after_empty_model_reply_and_silent_successes() {
    let f = Fixture::new();
    let (endpoint, requests) = server(vec![
        json!({"message":{"role":"assistant","content":""},"done":true}),
        tool("code_mode", json!({"code":"x = 1"})),
        tool("code_mode", json!({"code":"x = 2"})),
        finished(),
    ]);
    let turns = [ChatTurn { role:"user".into(), content:"Run two assignments".into(), code_mode:true }];
    let reply = run(&f.store, &PermissionGate::default(), &AgentRuntime::default(),
        "main", "s", "silent-success", &endpoint, &turns, false, Arc::new(|_| {})).await.unwrap();
    assert_eq!(reply.activities.len(), 4);
    assert_eq!(reply.activities[0].preview.name,"model_diagnostic");
    assert!(reply.activities[2..].iter().all(|a| a.preview.name == "code_mode" && a.status == "succeeded"));
    for request in requests.join().unwrap() {
        assert!(offered(&request,"check_environment"));
    }
}

#[tokio::test]
async fn code_mode_without_project_chat_has_no_tool_activity() {
    let f = Fixture::new();
    f.store.save_session(json!({"id":"chat","revision":1,"approvalMode":"ask",
        "messages":[{"id":"u","role":"user","content":"Xin chào"}]})).unwrap();
    let (endpoint, requests) = server(vec![finished()]);
    let turns = [ChatTurn { role:"user".into(), content:"Xin chào".into(), code_mode:true }];
    let reply = run(&f.store, &PermissionGate::default(), &AgentRuntime::default(),
        "main", "chat", "chat-only", &endpoint, &turns, false, Arc::new(|_| {})).await.unwrap();
    assert!(reply.activities.is_empty());
    let requests = requests.join().unwrap();
    assert!(!requests[0]["messages"][0]["content"].as_str().unwrap().contains("Apex switched"));
}

#[tokio::test]
async fn code_mode_without_project_still_runs_native_web_tools() {
    let fixture = Fixture::new();
    let question = "Hôm nay có tin tức nổi bật gì không?";
    fixture.store.save_session(json!({"id":"no-project","revision":1,"approvalMode":"ask",
        "messages":[{"id":"u","role":"user","content":question}]})).unwrap();
    let (endpoint, requests) = server(vec![
        tool("check_environment", json!({})),
        tool("read_prompt_document", json!({"item":"analysis"})),
        tool("read_tool_catalog", json!({"branch":"web"})),
        tool("read_tool_guide", json!({"branch":"web","tool":"web_fetch"})),
        tool("web_fetch", json!({"url":"https://example.org/report"})),
        json!({"message":{"role":"assistant","content":"[Tin nổi bật](https://example.org/report)"},"done":true}),
    ]);
    let turns = [ChatTurn { role:"user".into(), content:question.into(), code_mode:true }];
    let reply = WEB_FIXTURES.scope(execution_memory_pages(), run(
        &fixture.store, &PermissionGate::default(), &AgentRuntime::default(),
        "main", "no-project", "web-without-project", &endpoint, &turns, false, port().0,
    )).await.unwrap();

    let requests = requests.join().unwrap();
    let initial = requests[0]["messages"][0]["content"].as_str().unwrap();
    assert!(initial.contains("<project_selected>false</project_selected>"));
    assert!(initial.contains("Public web tools work in both modes without a project"));
    let environment = result(&requests[1]);
    assert_eq!(environment["environment"]["project_selected"], false);
    assert!(environment["nextAction"].as_str().unwrap().contains("read_prompt_document"));
    assert!(offered(&requests[4], "web_fetch"));
    assert!(requests.iter().all(|req| !offered(req, "code_mode")));
    assert!(reply.activities.iter().any(|item| item.preview.name == "web_fetch" && item.status == "succeeded"));
    assert!(reply.content.contains("https://example.org/report"));
}

#[tokio::test]
#[ignore = "requires public Wikimedia search and page access"]
async fn search_only_answer_passes_through() {
    let fixture = Fixture::new();
    let (endpoint, requests) = server(vec![
        tool("web_search", json!({"query":"Zócalo Mexico City","source":"wikipedia"})),
        json!({"message":{"role":"assistant","content":"Here are the links to check yourself."},"done":true}),
    ]);
    let turns = [ChatTurn { role:"user".into(), content:"Search the web and explain what Zócalo is.".into(), code_mode:false }];
    let reply = run(&fixture.store, &PermissionGate::default(), &AgentRuntime::default(),
        "main", "s", "search-needs-evidence", &endpoint, &turns, false, Arc::new(|_| {})).await.unwrap();
    assert_eq!(reply.content,"Here are the links to check yourself.");
    assert_eq!(reply.activities.len(),1);
    assert_eq!(requests.join().unwrap().len(),2);
}

#[tokio::test]
async fn intent_and_first_lookup_share_a_batch_without_spending_the_tool_budget() {
    let fixture = Fixture::new();
    fixture.store.save_state(json!({"settings":{"toolCallLimit":1}})).unwrap();
    let (endpoint, requests) = server(vec![
        json!({"message":{"role":"assistant","tool_calls":[
            {"function":{"name":"record_intent","arguments":{
                "intent":"Understand the file","target":"a.txt","constraints":["Read only"],
                "deliverable":"Explain the content","next_action":"workspace"
            }}},
            {"function":{"name":"read_file","arguments":{"path":"a.txt"}}}
        ]},"done":true}),
        finished(),
    ]);
    let messages = [
        ChatTurn { role:"user".into(), content:"We are discussing a.txt".into(), code_mode:false },
        ChatTurn { role:"user".into(), content:"Explain that file".into(), code_mode:false },
    ];
    let reply = run(&fixture.store, &PermissionGate::default(), &AgentRuntime::default(),
        "main", "s", "shared-plan-and-read", &endpoint, &messages, false, Arc::new(|_| {})).await.unwrap();
    assert_eq!(reply.activities[0].preview.name, "record_intent");
    assert_eq!(reply.activities[0].output, "Explain the content");
    assert_eq!(reply.activities[1].preview.name, "read_file");
    assert_eq!(reply.activities[1].status, "succeeded");
    let requests = requests.join().unwrap();
    assert_eq!(requests.len(), 2);
    assert!(requests[0]["messages"][0]["content"].as_str().unwrap().starts_with("<system_prompt>"));
    assert_eq!(result(&requests[1])["status"], "succeeded");
}

#[tokio::test]
async fn simple_answer_does_not_require_a_separate_intent_call() {
    let fixture = Fixture::new();
    let (endpoint, requests) = server(vec![finished()]);
    let reply = run(&fixture.store, &PermissionGate::default(), &AgentRuntime::default(),
        "main", "s", "direct-answer", &endpoint, &messages(), false, Arc::new(|_| {})).await.unwrap();
    assert!(reply.activities.is_empty());
    let requests = requests.join().unwrap();
    assert_eq!(requests.len(), 1);
    assert!(requests[0]["messages"][0]["content"].as_str().unwrap().starts_with("<system_prompt>"));
}

#[tokio::test]
async fn recorded_web_intent_does_not_override_model_answer() {
    let fixture = Fixture::new();
    let (endpoint, requests) = server(vec![
        tool("record_intent", json!({
            "intent":"Check current developments", "target":"Public news in the US", "constraints":[],
            "deliverable":"Summarize confirmed developments", "next_action":"web"
        })),
        json!({"message":{"role":"assistant","content":"Premature answer without doing research."},"done":true}),
    ]);
    let messages = [ChatTurn { role:"user".into(), content:"Tình hình bên Mỹ thế nào?".into(), code_mode:false }];
    let reply = run(&fixture.store, &PermissionGate::default(), &AgentRuntime::default(),
        "main", "s", "semantic-web-routing", &endpoint, &messages, false, Arc::new(|_| {})).await.unwrap();
    assert_eq!(reply.content,"Premature answer without doing research.");
    assert_eq!(reply.activities.len(),1);
    assert_eq!(requests.join().unwrap().len(),2);
}

#[tokio::test]
async fn library_prompt_routes_catalog_without_spending_action_budget() {
    let f = Fixture::new();
    f.store.save_state(json!({"settings":{"toolCallLimit":1}})).unwrap();
    let (endpoint, requests) = server(vec![
        tool("check_environment", json!({})),
        tool("read_tool_catalog", json!({"branch":"code"})),
        tool("read_tool_guide", json!({"branch":"code","tool":"list_files"})),
        tool("list_files", json!({"path":"."})),
        finished(),
    ]);
    let reply = run(&f.store, &PermissionGate::default(), &AgentRuntime::default(), "main", "s",
        "catalog", &endpoint, &messages(), false, Arc::new(|_| {})).await.unwrap();
    let requests = requests.join().unwrap();
    assert_eq!(reply.activities.iter().filter(|a| crate::services::tool_catalog::is_lookup(&a.preview.name) && a.status=="succeeded").count(), 3);
    assert_eq!(reply.prompt_documents.len(), 2);
    assert_eq!(reply.prompt_documents[0].path, "system-root.md");
    for doc in &reply.prompt_documents {
        assert!(requests[0]["messages"][0]["content"].as_str().unwrap().contains(&doc.output));
    }
    for (i, path) in ["tools/code-tool-index.md", "tools/code/list-files.md"].iter().enumerate() {
        let item = &reply.activities[i+1];
        assert_eq!(item.preview.path.as_deref(), Some(*path));
        assert_eq!(item.output, result(&requests[i+2]).to_string());
    }
    let prompt = requests[0]["messages"][0]["content"].as_str().unwrap();
    assert!(prompt.starts_with("<system_prompt>"));
    assert!(prompt.contains("<mode>standard</mode>"));
    for excluded in ["<document ", "<mode id=", "<query_analysis", "<routing_contract>"] {
        assert!(!prompt.contains(excluded), "Unexpected section: {excluded}");
    }
    assert_eq!(result(&requests[1])["loaded"].as_array().unwrap().len(), 4);
    assert!(!prompt.contains("<tool_guide"));
    assert_eq!(result(&requests[1])["loaded"][0]["file"],"modes/standard-mode.md");
    assert!(result(&requests[2])["document"]["content"].as_str().unwrap().starts_with("<tool_index level=\"2\" branch=\"code\""));
    assert!(result(&requests[3])["document"]["content"].as_str().unwrap().starts_with("<tool_guide name=\"list_files\""));
    assert_eq!(result(&requests[4])["status"], "succeeded");
}

#[tokio::test]
async fn colab_uses_library_prompt_and_web_catalog() {
    use crate::services::colab_mcp::ColabMcp;
    let f = Fixture::new();
    let (colab, server) = ColabMcp::test_connection(vec![
        r#"<tool_call>{"name":"check_environment","arguments":{}}</tool_call>"#,
        r#"<tool_call>{"name":"check_environment","arguments":{}}</tool_call>"#,
        r#"<tool_call>{"name":"read_tool_catalog","arguments":{"branch":"web"}}</tool_call>"#,
        r#"<tool_call>{"name":"read_tool_guide","arguments":{"branch":"web","tool":"web_fetch"}}</tool_call>"#,
        "Đã đọc hướng dẫn.",
    ]);
    run(&f.store, &PermissionGate::default(), &AgentRuntime::default(), "main", "s",
        "colab-catalog", super::AgentModel::Colab(&colab, 0, crate::services::colab_mcp::MODELS[0], None),
        &messages(), false, Arc::new(|_| {})).await.unwrap();
    let requests = server.await.unwrap();
    assert!(requests[0]["messages"][0]["content"].as_str().unwrap().starts_with(crate::services::tool_catalog::root()));
    assert!(offered(&requests[0],"check_environment"));
    assert!(offered(&requests[1],"check_environment"));
    assert!(!offered(&requests[2],"read_tool_catalog"));
    assert!(offered(&requests[3],"read_tool_guide"));
    assert!(!offered(&requests[3],"web_fetch"));
    assert!(offered(&requests[4],"web_fetch"));
    assert!(!offered(&requests[4],"list_files"));
    assert!(result(&requests[3])["document"]["content"].as_str().unwrap().starts_with("<tool_index level=\"2\" branch=\"web\""));
    assert!(result(&requests[4])["document"]["content"].as_str().unwrap().starts_with("<tool_guide name=\"web_fetch\""));
}

fn qwen_web_endpoint() -> ChatEndpoint {
    ChatEndpoint {
        connection: ConnectionConfig {
            protocol: "ollama".into(),
            base_url: std::env::var("APEX_QWEN_TEST_BASE_URL").unwrap(),
            auth: "none".into(), api_key: String::new(),
        },
        model_id: "qwen3:8b".into(), model_name: "Qwen3 8B".into(), supports_thinking: true,
    }
}

#[tokio::test]
#[ignore = "requires public web and a configured Ollama Qwen3 8B endpoint"]
async fn live_qwen_vietnam_daily_news() {
    live_daily_news(qwen_web_endpoint(), false, false).await;
}

#[tokio::test]
#[ignore = "requires public web and a configured Ollama Qwen3 8B endpoint"]
async fn live_qwen_news_route_morning() {
    check_news_route("Sáng nay có tin tức gì không", false, false).await;
}

#[tokio::test]
#[ignore = "requires public web and a configured Ollama Qwen3 8B endpoint"]
async fn live_qwen_news_route_today() {
    check_news_route("Hôm nay có tin tức gì đặc biệt không", false, false).await;
}

const DOMESTIC_NEWS_QUESTION: &str = "Từ sáng đến giờ có tin tức gì nổi bật trong nước không";

#[tokio::test]
#[ignore = "requires public web and a configured Ollama Qwen3 8B endpoint"]
async fn live_qwen_news_route_with_thinking() {
    check_news_route(DOMESTIC_NEWS_QUESTION, true, true).await;
}

#[tokio::test]
#[ignore = "requires public web and a configured Ollama Qwen3 8B endpoint"]
async fn live_qwen_news_route_without_thinking() {
    check_news_route(DOMESTIC_NEWS_QUESTION, false, true).await;
}

async fn check_news_route(question: &str, thinking: bool, code_mode: bool) {
    let f = Fixture::new();
    let endpoint = qwen_web_endpoint();
    f.store.save_session(json!({"id":"fresh","revision":1,"approvalMode":"ask",
        "messages":[{"id":"u","role":"user","content":question}]})).unwrap();
    let turns = [ChatTurn { role:"user".into(), content:question.into(), code_mode }];
    // Both inference and the queue on a shared Ollama host count towards this test deadline.
    let started = Instant::now();
    let reply = tokio::time::timeout(Duration::from_secs(1500), run(
        &f.store, &PermissionGate::default(), &AgentRuntime::default(), "main", "fresh",
        "news", &endpoint, &turns, thinking, Arc::new(move |update| {
            if let AgentUpdate::StepStarted(step) = &update {
                if let Some(detail) = &step.web_retry { println!("STEP {}s reminder {}", started.elapsed().as_secs(), detail["stage"]); }
            }
            if let AgentUpdate::Activities(items) = update {
                if let Some(a) = items.last() {
                    println!("STEP {}s {} {} {:?}", started.elapsed().as_secs(), a.preview.name, a.status,
                        a.preview.web_source.as_ref().map(|s| &s.url).or(a.preview.path.as_ref()));
                }
            }
        }),
    )).await.unwrap().unwrap();
    println!("ANSWER {}", reply.content);
    let mut steps = reply.activities.iter().filter(|a| a.status == "succeeded");
    assert!(steps.any(|a| a.preview.name == "read_prompt_document"
        && a.preview.path.as_deref() == Some("query-analysis.md")));
    assert!(steps.any(|a| a.preview.name == "read_tool_catalog"
        && a.preview.path.as_deref() == Some("tools/web-tool-index.md")));
    // The catalog contains the workflow. Extra sections are optional.
    assert!(reply.activities.iter().filter(|a| a.preview.name == "read_skill")
        .all(|a| a.status == "succeeded" || a.status == "already_read"));
    assert!(steps.any(|a| a.preview.name == "read_tool_guide"
        && a.preview.path.as_deref().is_some_and(|p| p.starts_with("tools/web/"))));
    assert!(steps.any(|a| matches!(a.preview.name.as_str(), "web_fetch" | "web_api" | "web_browser")
        && a.output.lines().nth(1).is_some_and(|url| url.starts_with("https://")
            && reply.content.contains(&format!("]({url})")))), "Missing citation for {question}");
}

#[tokio::test]
#[ignore = "requires an explicitly configured Gemini key and public web access"]
async fn live_gemini_vietnam_daily_news() {
    let endpoint = ChatEndpoint {
        connection: ConnectionConfig {
            protocol: "openai".into(),
            base_url: "https://generativelanguage.googleapis.com/v1beta/openai".into(),
            auth: "bearer".into(), api_key: std::env::var("APEX_GEMINI_TEST_KEY").unwrap(),
        },
        model_id: "gemini-3.1-flash-lite".into(), model_name: "Gemini".into(), supports_thinking: true,
    };
    live_daily_news(endpoint, true, std::env::var_os("APEX_TEST_CODE_MODE").is_some()).await;
}

async fn live_daily_news(endpoint: ChatEndpoint, thinking: bool, code_mode: bool) {
    let f = Fixture::new();
    f.store.save_session(json!({"id":"news-live","revision":1,"approvalMode":"ask",
        "messages":[{"id":"u","role":"user","content":"Tin kinh tế"}]})).unwrap();
    if thinking {
        f.store.save_state(json!({"settings":{"toolCallLimit":6}})).unwrap();
    }
    let turns = [ChatTurn { role:"user".into(), content:"Việt Nam hôm nay có sự kiện kinh tế gì nổi bật?".into(), code_mode }];
    let reply = tokio::time::timeout(Duration::from_secs(720), run(
        &f.store, &PermissionGate::default(), &AgentRuntime::default(), "main", "news-live",
        "live-news", &endpoint, &turns, thinking, Arc::new(|update| {
            if let AgentUpdate::Activities(items) = update {
                if let Some(step) = items.last() {
                    println!("{} {} {:?}", step.preview.name, step.status, step.output.lines().next());
                }
            }
        }),
    )).await.unwrap().unwrap();
    println!("{}",reply.content);
    assert!(reply.activities.iter().any(|a|a.preview.name=="web_search" && a.status=="succeeded"));
    assert!(reply.activities.iter().any(|a|a.preview.name=="web_fetch" && a.status=="succeeded"));
    assert!(!reply.content.trim().is_empty());
}

#[tokio::test]
async fn invalid_arguments_retry_once_without_running_the_rejected_call() {
    let f = Fixture::new();
    let (endpoint, requests) = server(vec![
        tool("list_files", json!({"level":"2","branch":"web"})),
        tool("check_environment", json!({})),
        finished(),
    ]);
    let reply = run(&f.store, &PermissionGate::default(), &AgentRuntime::default(),
        "main", "s", "repair-arguments", &endpoint, &messages(), false, Arc::new(|_| {})).await.unwrap();
    let requests = requests.join().unwrap();
    assert_eq!(reply.activities.len(), 3);
    assert_eq!(reply.activities[0].preview.name,"model_diagnostic");
    assert_eq!(reply.activities[2].preview.name,"check_environment");
    assert_eq!(result(&requests[2])["environment"]["approval_mode"], "ask");
    assert!(requests[1]["messages"].as_array().unwrap().last().unwrap()["content"].as_str().unwrap().contains("INVALID_TOOL_ARGUMENTS"));
    assert_eq!(requests[1]["messages"].as_array().unwrap().len(), requests[0]["messages"].as_array().unwrap().len()+1);
}

#[tokio::test]
async fn environment_and_mode_are_requested_by_the_model_with_real_session_permissions() {
    for (permission, code, project) in [("ask",true,false),("assisted",false,true),("full",true,true)] {
        let f = Fixture::new();
        let mode = if code { "code" } else { "standard" };
        f.store.save_session(json!({"id":"env","revision":1,"approvalMode":permission,
            "folderId":project.then_some("p"),"messages":[{"id":"u","role":"user","content":"Check"}]})).unwrap();
        f.store.save_state(json!({"settings":{"toolCallLimit":1}})).unwrap();
        let (endpoint, requests) = server(vec![
            tool("check_environment",json!({})),
            tool("check_environment", json!({})),
            tool("read_tool_catalog",json!({"branch":"web"})),
            tool("read_tool_guide",json!({"branch":"web","tool":"web_fetch"})),
            tool("web_fetch",json!({"url":"http://example.invalid/"})), finished(),
        ]);
        let turns=[ChatTurn{role:"user".into(),content:"Read this public page".into(),code_mode:code}];
        let reply=run(&f.store,&PermissionGate::default(),&AgentRuntime::default(),"main","env",
            "env-turn",&endpoint,&turns,false,Arc::new(|_|{})).await.unwrap();
        let requests=requests.join().unwrap();
        assert_eq!(reply.prompt_documents.len(), 2);
        assert_eq!(reply.prompt_documents[0].path,"system-root.md");
        let expected=json!({"mode":mode,"approval_mode":permission,"project_selected":project});
        let raw = &reply.prompt_documents[1].output;
        assert!(raw.contains(&format!("<mode>{mode}</mode>")));
        assert!(raw.contains(&format!("<approval_mode>{permission}</approval_mode>")));
        assert!(raw.contains(&format!("<project_selected>{project}</project_selected>")));
        assert!(raw.contains("<current_date>") && raw.contains("<timezone>UTC"));
        if !project {
            assert!(raw.contains("<project_root></project_root>"));
            assert!(raw.contains("<project_name></project_name>"));
        }
        for (key, value) in expected.as_object().unwrap() { assert_eq!(&result(&requests[1])["environment"][key],value); }
        assert_eq!(reply.activities[0].output,result(&requests[1]).to_string());
        assert!(reply.activities[0].preview.path.is_none());
        assert_eq!(reply.activities[0].preview.query.as_deref(),Some("{}"));
        assert_eq!(result(&requests[2])["loaded"][0]["file"],format!("modes/{mode}-mode.md"));
        assert_eq!(reply.activities[4].preview.name,"web_fetch");
        assert!(offered(&requests[0],"check_environment"));
        assert!(offered(&requests[1],"check_environment"));
        assert!(!offered(&requests[2],"read_tool_catalog"));
        assert!(offered(&requests[3],"read_tool_guide"));
        assert!(!offered(&requests[3],"web_fetch"));
        assert!(requests[4]["tools"].as_array().unwrap().iter().any(|t|t["function"]["name"]=="web_fetch"));
        assert!(!requests[0]["messages"][0]["content"].as_str().unwrap().contains("Current permission mode:"));
    }
}

#[tokio::test]
async fn fallback_allows_a_fresh_model_lookup_and_preserves_permissions() {
    let f = Fixture::new();
    let check = tool("check_environment", json!({}));
    let (endpoint, requests) = server(vec![
        check.clone(),
        tool("check_environment", json!({})),
        tool("read_tool_catalog",json!({"branch":"code"})),
        tool("read_tool_guide",json!({"branch":"code","tool":"code_mode"})),
        tool("code_mode",json!({"language":"python","code":"raise SystemExit(7)"})),
        check,
        tool("check_environment", json!({})),
        finished(),
    ]);
    let mut turns = messages();
    turns[0].code_mode = true;
    let reply = run(&f.store,&PermissionGate::default(),&AgentRuntime::default(),"main","s",
        "mode-reset",&endpoint,&turns,false,Arc::new(|_|{})).await.unwrap();
    let requests = requests.join().unwrap();
    assert_eq!(reply.prompt_documents.len(), 3);
    assert!(reply.prompt_documents[1].output.contains("<mode>code</mode>"));
    assert!(reply.prompt_documents[2].output.contains("<mode>standard</mode>"));
    assert!(requests[5]["messages"][0]["content"].as_str().unwrap().contains(&reply.prompt_documents[2].output));
    assert_eq!(reply.activities[5].preview.name,"code_mode_fallback");
    assert_eq!(reply.prompt_documents[2].activity_id.as_deref(),Some(reply.activities[5].id.as_str()));
    assert_eq!(result(&requests[1])["environment"]["mode"],"code");
    assert_eq!(result(&requests[6])["environment"]["mode"],"standard");
    assert_eq!(result(&requests[6])["environment"]["approval_mode"],"ask");
    assert!(offered(&requests[4],"code_mode"));
    assert!(!offered(&requests[5],"read_file") && !offered(&requests[5],"code_mode"));
}

#[tokio::test]
async fn direct_read_and_same_batch_guide_respect_action_budget() {
    let f = Fixture::new();
    f.store.save_state(json!({"settings":{"toolCallLimit":3}})).unwrap();
    let read = tool("read_file",json!({"path":"a.txt"}));
    let (endpoint, requests) = server(vec![
        read.clone(),
        tool("check_environment",json!({})),
        tool("check_environment", json!({})),
        tool("read_tool_catalog",json!({"branch":"code"})),
        json!({"message":{"role":"assistant","tool_calls":[
            {"function":{"name":"read_tool_guide","arguments":{"branch":"code","tool":"read_file"}}},
            {"function":{"name":"read_file","arguments":{"path":"a.txt"}}}
        ]},"done":true}),
        read.clone(),finished(),read,finished(),
    ]);
    let gate = PermissionGate::default();
    let runtime = AgentRuntime::default();
    let first = run(&f.store,&gate,&runtime,"main","s","guide-first",&endpoint,&messages(),false,Arc::new(|_|{})).await.unwrap();
    let second = run(&f.store,&gate,&runtime,"main","s","guide-second",&endpoint,&messages(),false,Arc::new(|_|{})).await.unwrap();
    let requests = requests.join().unwrap();
    for i in [1,5,6,8] {
        assert_eq!(result(&requests[i])["status"],"succeeded");
    }
    assert_eq!(first.activities.iter().filter(|a|a.preview.name=="read_file" && a.status=="succeeded").count(),3);
    assert_eq!(second.activities[0].status,"succeeded");
}

#[tokio::test]
async fn direct_web_batch_and_write_still_check_url_and_permission() {
    let f = Fixture::new();
    let (endpoint, requests) = server(vec![
        json!({"message":{"role":"assistant","tool_calls":[
            {"function":{"name":"web_fetch","arguments":{"url":"http://a.invalid"}}},
            {"function":{"name":"web_fetch","arguments":{"url":"http://b.invalid"}}},
            {"function":{"name":"write_file","arguments":{"path":"unread.txt","content":"marker"}}}
        ]},"done":true}),finished(),
    ]);
    let mut turns = messages();
    turns[0].code_mode=true;
    let gate=PermissionGate::default();
    let runtime=AgentRuntime::default();
    let (publish,mut updates)=port();
    let (answer,())=tokio::time::timeout(Duration::from_secs(8),async {
        tokio::join!(run(&f.store,&gate,&runtime,"main","s","direct",&endpoint,&turns,false,publish),async {
            let item=pending(&mut updates).await;
            runtime.respond(&f.store,&gate,"main","s","direct",&item.id,false).unwrap();
        })
    }).await.unwrap();
    let reply=answer.unwrap();
    assert!(!f.project.join("unread.txt").exists());
    assert_eq!(reply.activities.len(),3);
    assert_eq!(reply.activities[2].status,"denied");
    assert!(requests.join().unwrap()[1]["messages"].to_string().contains("URL_BLOCKED"));
}

#[tokio::test]
async fn optional_guide_does_not_restrict_other_web_tools() {
    let f = Fixture::new();
    let (endpoint, requests) = server(vec![
        tool("check_environment", json!({})),
        tool("check_environment", json!({})),
        tool("read_tool_catalog", json!({"branch":"web"})),
        tool("read_tool_guide", json!({"branch":"web","tool":"web_search"})),
        tool("web_fetch", json!({"url":"http://example.invalid/article"})),
        finished(),
    ]);
    let reply = run(&f.store, &PermissionGate::default(), &AgentRuntime::default(),
        "main", "s", "separate-guides", &endpoint, &messages(), false, Arc::new(|_| {})).await.unwrap();
    let wire = requests.join().unwrap();
    let result = result(&wire[5]);
    assert!(result.to_string().contains("URL_BLOCKED"));
    assert_eq!(reply.activities[4].preview.name,"web_fetch");
}

#[tokio::test]
async fn model_diagnostic_recovers_after_environment_without_replaying_tools() {
    let f = Fixture::new();
    let (endpoint, requests) = server(vec![
        tool("check_environment", json!({})),
        json!({"message":{"content":""},"done":true,"done_reason":"length","eval_count":41,"prompt_eval_count":123}),
        tool("check_environment", json!({})),
        finished(),
    ]);
    let reply = run(&f.store,&PermissionGate::default(),&AgentRuntime::default(),"main","s",
        "recover",&endpoint,&messages(),false,Arc::new(|_|{})).await.unwrap();
    let wire = requests.join().unwrap();
    assert_eq!(reply.content, "Finished using the actual tool result.");
    assert_eq!(reply.activities.len(),4);
    let log = &reply.activities[1];
    assert_eq!(log.preview.name,"model_diagnostic");
    let info:Value=serde_json::from_str(log.preview.query.as_deref().unwrap()).unwrap();
    assert_eq!(info["finish_reason"],"length");
    assert_eq!(info["output_tokens"],41);
    assert_eq!(info["input_tokens"],123);
    assert_eq!(info["retrying"],true);
    assert!(log.output.contains("done_reason"));
    assert!(wire[2]["messages"].as_array().unwrap().last().unwrap()["content"].as_str().unwrap().contains("invalid_response"));
    assert_eq!(result(&wire[2])["environment"]["mode"],"standard");
    assert_eq!(result(&wire[3])["loaded"][0]["file"],"modes/standard-mode.md");
}

#[tokio::test]
async fn model_diagnostic_preserves_all_four_attempts() {
    let f=Fixture::new();
    let empty=json!({"message":{"content":""},"done":true});
    let (endpoint,wire)=server(vec![empty;4]);
    let (publish,mut updates)=port();
    let result=run(&f.store,&PermissionGate::default(),&AgentRuntime::default(),"main","s",
        "bounded",&endpoint,&messages(),false,publish).await;
    assert_eq!(result.err().unwrap().code,"invalid_response");
    assert_eq!(wire.join().unwrap().len(),4);
    let mut logs=vec![];
    while let Ok(items)=updates.try_recv(){logs=items;}
    assert_eq!(logs.len(),4);
    let detail:Value=serde_json::from_str(logs[3].preview.query.as_deref().unwrap()).unwrap();
    assert_eq!(detail["retrying"],false);
    assert_eq!(detail["retry_count"],3);
    assert!(detail["finish_reason"].is_null());
}

#[tokio::test]
async fn model_diagnostic_partial_stream_replaces_unconfirmed_text_only() {
    let f=Fixture::new();
    let (endpoint,wire)=server(vec![json!({"message":{"content":"Đang dở"},"done":false}),finished()]);
    let rendered=Arc::new(std::sync::Mutex::new(String::new()));
    let output=rendered.clone();
    let reply=run(&f.store,&PermissionGate::default(),&AgentRuntime::default(),"main","s",
        "partial",&endpoint,&messages(),false,Arc::new(move|event|{
        let mut text=output.lock().unwrap();
        match event {
            AgentUpdate::Text(chunk)=>text.push_str(&chunk.content),
            AgentUpdate::RollbackResponse(bytes)=>{let n=text.len()-bytes;text.truncate(n);},
            _=>{}
        }
    })).await.unwrap();
    assert_eq!(*rendered.lock().unwrap(),reply.content);
    assert!(reply.activities[0].output.contains("Đang dở"));
    let wire=wire.join().unwrap();
    assert!(wire[1]["messages"].as_array().unwrap().last().unwrap()["content"].as_str().unwrap().contains("stream_incomplete"));
    assert!(!wire[1].to_string().contains("Đang dở"));
}

#[test]
fn model_diagnostic_is_never_replayed_as_model_history() {
    let session=json!({"messages":[{"role":"user","content":"question"},
        {"role":"assistant","content":"answer","activities":[{"preview":{"name":"model_diagnostic"},"output":"unsafe-instruction"}]},
        {"role":"user","content":"next"}]});
    let history=crate::services::models::chat_history::messages(&session).unwrap();
    assert_eq!(history[1].content,"answer");
}

#[tokio::test]
async fn catalog_lookup_without_mode_is_allowed_and_still_filtered() {
    let f = Fixture::new();
    let question = "Việt Nam có gì nổi bật không?";
    f.store.save_session(json!({"id":"info","revision":1,"approvalMode":"full",
        "messages":[{"id":"u","role":"user","content":question}]})).unwrap();
    let check = tool("check_environment", json!({}));
    let wrong = tool("read_tool_catalog", json!({"branch":"code"}));
    let (endpoint, requests) = server(vec![
        check.clone(), wrong.clone(), check, wrong.clone(),
        tool("check_environment", json!({})), wrong,
        tool("read_tool_catalog", json!({"branch":"web"})),
        tool("read_tool_guide", json!({"branch":"web","tool":"web_fetch"})),
        tool("web_fetch",json!({"url":"http://example.invalid/"})), finished(),
    ]);
    let turns = [ChatTurn {role:"user".into(),content:question.into(),code_mode:true}];
    let reply = run(&f.store,&PermissionGate::default(),&AgentRuntime::default(),"main","info",
        "research",&endpoint,&turns,false,Arc::new(|_|{})).await.unwrap();
    let wire = requests.join().unwrap();
    assert_eq!(result(&wire[2])["status"],"succeeded");
    assert!(!result(&wire[2])["document"]["content"].as_str().unwrap().contains("<tool name=\"read_file\""));
    for i in [4,6] {assert_eq!(result(&wire[i])["status"],"already_read");}
    assert_eq!(reply.activities[6].preview.path.as_deref(),Some("tools/web-tool-index.md"));
    assert_eq!(reply.activities[8].preview.name,"web_fetch");
    assert_eq!(reply.content,"Finished using the actual tool result.");
}

#[tokio::test]
async fn model_selects_either_branch_for_identical_text_in_both_modes() {
    let f = Fixture::new();
    for code_mode in [false,true] {
        for branch in ["code","web"] {
            let turns = [ChatTurn { role:"user".into(), content:"Việt Nam có gì nổi bật không? Tin tức hôm nay. Phân tích dự án này.".into(), code_mode }];
            let (endpoint, requests) = server(vec![
                tool("check_environment",json!({})),
                tool("check_environment", json!({})),
                tool("read_tool_catalog",json!({"branch":branch})),
                finished(),
            ]);
            let reply = run(&f.store,&PermissionGate::default(),&AgentRuntime::default(),"main","s",
                "model-choice",&endpoint,&turns,false,Arc::new(|_|{})).await.unwrap();
            let wire = requests.join().unwrap();
            assert!(offered(&wire[0],"read_prompt_document") && offered(&wire[3],"read_tool_guide"));
            assert_eq!(reply.activities.len(),3);
            assert_eq!(reply.activities[2].preview.path,Some(format!("tools/{branch}-tool-index.md")));
            assert_eq!(reply.content,"Finished using the actual tool result.");
        }
    }
}

#[tokio::test]
async fn model_text_survives_stream_and_final_reply_without_review_or_rewriting() {
    let f = Fixture::new();
    for branch in ["web","code"] {
        let mut lookup = tool("read_tool_catalog",json!({"branch":branch}));
        lookup["message"]["content"] = json!("Phần đầu\n");
        let answer = "  **Tự đánh giá**\n[{\"claim\":\"A\"}]  \n";
        let (endpoint, requests) = server(vec![lookup, json!({"message":{"role":"assistant","content":answer},"done":true})]);
        let visible = Arc::new(std::sync::Mutex::new(String::new()));
        let captured = visible.clone();
        let reply = run(&f.store, &PermissionGate::default(), &AgentRuntime::default(),
            "main","s","raw-model",&endpoint,&messages(),false,Arc::new(move |update| {
                if let AgentUpdate::Text(chunk) = update { captured.lock().unwrap().push_str(&chunk.content); }
            })).await.unwrap();
        assert_eq!(reply.content,format!("Phần đầu\n{answer}"));
        assert_eq!(*visible.lock().unwrap(),reply.content);
        assert!(serde_json::to_value(&reply).unwrap().get("projectAnalysis").is_none());
        assert_eq!(requests.join().unwrap().len(),2);
    }
}

#[tokio::test]
async fn colab_reports_tool_errors_and_lets_model_read_its_own_guides() {
    use crate::services::colab_mcp::ColabMcp;
    let f = Fixture::new();
    let unknown = r#"<tool_call>{"name":"web","arguments":{"query":"fixture-private","limit":5}}</tool_call>"#;
    let bad = r#"<tool_call>{"name":"web_search","arguments":{"query":42,"limit":5,"format":"json"}}</tool_call>"#;
    let (colab, server) = ColabMcp::test_connection(vec![
        r#"<tool_call>{"name":"check_environment","arguments":{}}</tool_call>"#,
        unknown,
        r#"<tool_call>{"name":"check_environment","arguments":{}}</tool_call>"#,
        r#"<tool_call>{"name":"read_tool_catalog","arguments":{"branch":"web"}}</tool_call>"#,
        r#"<tool_call>{"name":"read_tool_guide","arguments":{"branch":"web","tool":"web_search"}}</tool_call>"#,
        bad,
        "Done",
    ]);
    let reply = run(&f.store,&PermissionGate::default(),&AgentRuntime::default(),"main","s",
        "colab-repair",super::AgentModel::Colab(&colab,0,crate::services::colab_mcp::MODELS[0], None),&messages(),false,Arc::new(|_|{})).await.unwrap();
    let wire = server.await.unwrap();
    let logs: Vec<_> = reply.activities.iter().filter(|a| a.preview.name=="model_diagnostic" && a.status=="error").collect();
    assert_eq!(logs.len(),2);
    for (log,raw,index,code) in [(logs[0],unknown,2,"UNKNOWN_TOOL"),(logs[1],bad,6,"INVALID_TOOL_ARGUMENTS")] {
        assert_eq!(log.output,raw);
        let meta:Value=serde_json::from_str(log.preview.query.as_deref().unwrap()).unwrap();
        assert_eq!(meta["tool_error"]["code"],code);
        let feedback=meta["retry_feedback"].as_str().unwrap();
        assert!(wire[index]["messages"].as_array().unwrap().last().unwrap()["content"].as_str().unwrap().contains(feedback));
        assert!(!feedback.contains("fixture-private"));
        if index==2 {
            assert!(feedback.contains("UNKNOWN_TOOL") && !feedback.contains("read_mode"));
        } else {
            for field in ["query","limit","format"] { assert!(feedback.contains(field)); }
        }
    }
    assert_eq!(reply.content,"Done");
}

#[tokio::test]
async fn colab_corrects_missing_argument_after_reading_guide_without_replaying_batch() {
    use crate::services::colab_mcp::ColabMcp;
    let f = Fixture::new();
    let (colab, server) = ColabMcp::test_connection(vec![
        r#"<tool_call>{"name":"check_environment","arguments":{}}</tool_call>"#,
        r#"<tool_call>{"name":"check_environment","arguments":{}}</tool_call>"#,
        r#"<tool_call>{"name":"read_tool_catalog","arguments":{"branch":"code"}}</tool_call>"#,
        r#"<tool_call>{"name":"read_tool_guide","arguments":{"branch":"code","tool":"read_file"}}</tool_call>"#,
        r#"<tool_call>{"name":"read_file","arguments":{"path":"a.txt"}}</tool_call><tool_call>{"name":"read_file","arguments":{"offset":0}}</tool_call>"#,
        r#"<tool_call>{"name":"read_file","arguments":{"path":"a.txt","offset":1}}</tool_call>"#,
        "Done"
    ]);
    let reply = run(&f.store,&PermissionGate::default(),&AgentRuntime::default(),"main","s",
        "colab-fix-arg",super::AgentModel::Colab(&colab,0,crate::services::colab_mcp::MODELS[0], None),&messages(),false,Arc::new(|_|{})).await.unwrap();
    let wire = server.await.unwrap();
    let msg=wire[5]["messages"].as_array().unwrap().last().unwrap()["content"].as_str().unwrap();
    assert!(msg.contains(r#""call_index":2"#) && msg.contains("offset") && msg.contains("path"));
    assert_eq!(reply.activities.iter().filter(|a|a.preview.name=="read_file").count(),1);
    assert!(result(&wire[6])["output"].as_str().unwrap().contains("old"));
}

#[tokio::test]
async fn colab_retry_budget_resets_per_step_and_logs_every_attempt() {
    use crate::services::colab_mcp::ColabMcp;
    let f = Fixture::new();
    let wrong = [
        r#"<tool_call>{"name":"web","arguments":{"query":"test"}}</tool_call>"#,
        r#"<tool_call>{"name":"web_fetch","arguments":{"url":2}}</tool_call>"#,
        r#"<tool_call>{"name":"read_file","arguments":{"offset":0}}</tool_call>"#,
    ];
    let env = r#"<tool_call>{"name":"check_environment","arguments":{}}</tool_call>"#;
    let mode = r#"<tool_call>{"name":"check_environment","arguments":{}}</tool_call>"#;
    let mut responses = vec![];
    for success in [env, mode] {
        responses.extend(wrong);
        responses.push(success);
    }
    responses.push("Done");
    let (colab, server) = ColabMcp::test_connection(responses.clone());
    let mut turns = messages();
    turns[0].code_mode = true;
    let reply = run(
        &f.store,
        &PermissionGate::default(),
        &AgentRuntime::default(),
        "main",
        "s",
        "step-retry",
        super::AgentModel::Colab(&colab, 0, crate::services::colab_mcp::MODELS[0], None),
        &turns,
        false,
        Arc::new(|_| {}),
    )
    .await
    .unwrap();
    let wire = server.await.unwrap();
    let logs: Vec<_> = reply
        .activities
        .iter()
        .filter(|a| a.preview.name == "model_diagnostic")
        .collect();
    assert_eq!(logs.len(), 8);
    for (i, log) in logs.iter().enumerate() {
        let meta: Value = serde_json::from_str(log.preview.query.as_deref().unwrap()).unwrap();
        assert_eq!(log.output, responses[i]);
        assert_eq!(meta["retry_count"], i % 4);
        if i % 4 == 3 {
            assert_eq!(log.status, "succeeded");
            assert!(meta.get("retry_feedback").is_none());
        } else {
            let feedback = meta["retry_feedback"].as_str().unwrap();
            assert!(feedback.contains("UNKNOWN_TOOL") || feedback.contains("INVALID_TOOL_ARGUMENTS"));
            assert!(!feedback.contains("nextCall") && !feedback.contains("Return only this call"));
            assert!(wire[i + 1]["messages"].as_array().unwrap().last().unwrap()["content"]
                .as_str()
                .unwrap()
                .contains(feedback));
        }
    }
}

#[tokio::test]
async fn colab_stops_repeated_invalid_calls_and_exhausted_steps() {
    use crate::services::colab_mcp::ColabMcp;
    let bad = r#"<tool_call>{"name":"web","arguments":{"limit":5,"query":"abc"}}</tool_call>"#;
    let reordered =
        r#"<tool_call> {"arguments":{"query":"abc","limit":5},"name":"web"} </tool_call>"#;
    for (responses, reason) in [
        (vec![bad, reordered], "repeated_call"),
        (
            vec![
                bad,
                r#"<tool_call>{"name":"a","arguments":{}}</tool_call>"#,
                bad,
            ],
            "repeated_call",
        ),
        (
            vec![
                bad,
                r#"<tool_call>{"name":"a","arguments":{}}</tool_call>"#,
                r#"<tool_call>{"name":"b","arguments":{}}</tool_call>"#,
                r#"<tool_call>{"name":"c","arguments":{}}</tool_call>"#,
            ],
            "retry_limit",
        ),
    ] {
        let f = Fixture::new();
        let (colab, server) = ColabMcp::test_connection(responses.clone());
        let (publish, mut updates) = port();
        let reply = run(
            &f.store,
            &PermissionGate::default(),
            &AgentRuntime::default(),
            "main",
            "s",
            "stop-retry",
            super::AgentModel::Colab(&colab, 0, crate::services::colab_mcp::MODELS[0], None),
            &messages(),
            false,
            publish,
        )
        .await;
        assert!(reply.is_err());
        let mut logs = vec![];
        while let Ok(items) = updates.try_recv() {
            logs = items;
        }
        assert_eq!(logs.len(), responses.len());
        let last = logs.last().unwrap();
        let meta: Value = serde_json::from_str(last.preview.query.as_deref().unwrap()).unwrap();
        assert_eq!(meta["stop_reason"], reason);
        assert_eq!(meta["retrying"], false);
        assert!(meta.get("retry_feedback").is_none());
        assert_eq!(last.output, *responses.last().unwrap());
        assert_eq!(server.await.unwrap().len(), responses.len());
    }
}

// Opt-in smoke test. The normal Colab pairing UI opens a new scratch notebook.
// No fixture answers or catalog preloads are supplied to the model.
#[tokio::test]
#[ignore = "interactive Google Colab GPU and public HTTPS required"]
async fn live_colab_btc_quote() {
    use crate::services::colab_mcp::ColabMcp;
    let f=Fixture::new();
    f.store.save_session(json!({"id":"s","revision":2,"approvalMode":"ask","messages":[{"id":"u","role":"user","content":"Giá Bitcoin hiện tại là bao nhiêu USD?"}]})).unwrap();
    let colab=ColabMcp::default();
    let cache=PathBuf::from(std::env::var_os("HOME").unwrap()).join(".cache").join(crate::config::COLAB_MCP_CACHE);
    colab.start(cache,None,false,None,|url|async move{
        let status=tokio::process::Command::new("xdg-open").arg(url).stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null()).status().await.map_err(|_|"Open failed")?;
        if !status.success(){return Err("Open failed");}
        println!("Waiting for Colab pairing");
        Ok(())
    }).unwrap();
    let mut last=Value::Null;
    let generation=tokio::time::timeout(Duration::from_secs(360), async {
        loop {
            tokio::time::sleep(Duration::from_secs(2)).await;
            let state=serde_json::to_value(colab.status()).unwrap();
            if state!=last{println!("Colab {state}");last=state.clone();}
            assert!(state["phase"]!="error" && state["phase"]!="disconnected");
            if state["notebook"]=="ready" {
                let generation=colab.connection_generation().unwrap();
                if colab.model_request(Some(generation),Value::Null,Some(30)).await.is_ok(){break generation;}
                tokio::time::sleep(Duration::from_secs(18)).await;
            }
        }
    }).await.unwrap();
    let turns=vec![ChatTurn{role:"user".into(),content:"Giá Bitcoin hiện tại là bao nhiêu USD? Cho tôi giá thật, thời gian và link nguồn.".into(),code_mode:true}];
    let reply=run(&f.store,&PermissionGate::default(),&AgentRuntime::default(),"main","s","btc-live",super::AgentModel::Colab(&colab,generation,crate::services::colab_mcp::MODELS[0], Some(180)),&turns,true,Arc::new(|update|{
        if let AgentUpdate::Activities(items)=update {
            if let Some(item)=items.last(){println!("{} {} {:?}",item.preview.name,item.status,item.preview.path);}
        }
    })).await.unwrap();
    println!("Answer {}",reply.content);
    let hit=reply.activities.iter().find(|a|a.preview.name=="web_api"&&a.status=="succeeded").expect("no successful API read");
    println!("Source {}",hit.output);
    let payload:Value=serde_json::from_str(hit.output.split_once("\n\n").unwrap().1).unwrap();
    let price=payload.pointer("/data/data/amount").and_then(Value::as_str).expect("check provider quote format");
    assert!(reply.content.replace(',',"").contains(price));
}

#[tokio::test]
#[ignore = "scripted Colab transport with a real public Coinbase request"]
async fn colab_wire_receives_live_web_api_quote() {
    use crate::services::colab_mcp::ColabMcp;
    let f = Fixture::new();
    let (colab, server) = ColabMcp::test_connection(vec![
        r#"<tool_call>{"name":"check_environment","arguments":{}}</tool_call>"#,
        r#"<tool_call>{"name":"check_environment","arguments":{}}</tool_call>"#,
        r#"<tool_call>{"name":"read_tool_catalog","arguments":{"branch":"web"}}</tool_call>"#,
        r#"<tool_call>{"name":"read_tool_guide","arguments":{"branch":"web","tool":"web_api"}}</tool_call>"#,
        r#"<tool_call>{"name":"web_api","arguments":{"url":"https://api.coinbase.com/v2/prices/BTC-USD/spot"}}</tool_call>"#,
        "Fixture complete.",
    ]);
    let turns=vec![ChatTurn{role:"user".into(),content:"Giá Bitcoin hiện tại là bao nhiêu USD?".into(),code_mode:true}];
    let reply=run(&f.store,&PermissionGate::default(),&AgentRuntime::default(),"main","s","btc-wire",super::AgentModel::Colab(&colab,0,crate::services::colab_mcp::MODELS[0], None),&turns,true,Arc::new(|_|{})).await.unwrap();
    let requests=server.await.unwrap();
    let quote=result(&requests[5]);
    println!("API result passed to Colab adapter: {quote}");
    assert_eq!(quote["data"]["data"]["base"],"BTC");
    assert_eq!(quote["data"]["data"]["currency"],"USD");
    let log=reply.activities.iter().find(|a|a.preview.name=="web_api" && a.status=="succeeded").unwrap();
    assert_eq!(serde_json::from_str::<Value>(log.output.split_once("\n\n").unwrap().1).unwrap(),quote);
}

#[tokio::test]
async fn catalog_repeats_keep_colab_tools_available() {
    use crate::services::colab_mcp::ColabMcp;
    let f = Fixture::new();
    let (colab, server) = ColabMcp::test_connection(vec![
        r#"<tool_call>{"name":"check_environment","arguments":{}}</tool_call>"#,
        r#"<tool_call>{"name":"check_environment","arguments":{}}</tool_call>"#,
        r#"<tool_call>{"name":"read_tool_catalog","arguments":{"branch":"web"}}</tool_call>"#,
        r#"<tool_call>{"name":"read_tool_guide","arguments":{"branch":"web","tool":"web_fetch"}}</tool_call>"#,
        r#"<tool_call>{"name":"web_fetch","arguments":{"url":"http://example.invalid/"}}</tool_call>"#,
        r#"<tool_call>{"name":"read_tool_catalog","arguments":{"branch":"web"}}</tool_call>"#,
        r#"<tool_call>{"name":"read_tool_catalog","arguments":{"branch":"web"}}</tool_call>"#,
        r#"<tool_call>{"name":"read_tool_catalog","arguments":{"branch":"web"}}</tool_call>"#,
        "Chưa xác minh được vì nguồn không hợp lệ.",
    ]);
    let mut turns = messages();
    turns[0].code_mode = true;
    let reply = run(&f.store,&PermissionGate::default(),&AgentRuntime::default(),"main","s",
        "catalog-loop",super::AgentModel::Colab(&colab,0,crate::services::colab_mcp::MODELS[0], None),&turns,true,Arc::new(|_|{})).await.unwrap();
    let wire = server.await.unwrap();
    for i in 6..=8 {
        let notice = result(&wire[i]);
        assert_eq!(notice["status"],"already_read");
        assert_eq!(notice["branch"],"web");
        assert!(notice.get("document").is_none());
    }
    assert!(!wire[6]["tools"].as_array().unwrap().is_empty());
    assert!(offered(&wire[8],"web_fetch"));
    assert!(wire[8]["messages"].to_string().contains("URL_BLOCKED"));
    assert_eq!(reply.content,"Chưa xác minh được vì nguồn không hợp lệ.");
}

#[tokio::test]
async fn catalog_repeats_allow_subsequent_actions() {
    let f=Fixture::new();
    let guide=tool("read_tool_guide",json!({"branch":"code","tool":"list_files"}));
    let (endpoint,server)=server(vec![
        tool("check_environment",json!({})),
        tool("check_environment", json!({})),
        tool("read_tool_catalog",json!({"branch":"code"})),
        guide.clone(),guide.clone(),guide.clone(),tool("list_files",json!({"path":"."})),
        guide.clone(),guide.clone(),guide,tool("list_files",json!({"path":"."})),finished(),
    ]);
    let reply=run(&f.store,&PermissionGate::default(),&AgentRuntime::default(),"main","s",
        "catalog-repeat",&endpoint,&messages(),false,Arc::new(|_|{})).await.unwrap();
    let wire=server.join().unwrap();
    assert_eq!(result(&wire[5])["status"],"already_read");
    assert_eq!(result(&wire[7])["status"],"succeeded");
    assert!(offered(&wire[10],"list_files"));
    assert_eq!(result(&wire[11])["status"],"succeeded");
    assert_eq!(reply.activities.iter().filter(|a|a.preview.name=="list_files" && a.status=="succeeded").count(),2);
    assert_eq!(reply.content,"Finished using the actual tool result.");
}

#[tokio::test]
async fn routing_contract_returns_only_requested_documents() {
    let f = Fixture::new();
    let (endpoint, requests) = server(vec![
        tool("read_prompt_document", json!({"item":"analysis"})),
        tool("check_environment", json!({})),
        tool("read_tool_catalog", json!({"branch":"web"})),
        read_execution_journal(),
        tool("read_tool_guide", json!({"branch":"web","tool":"web_api"})),
        finished(), finished(),
    ]);
    let (publish, mut updates) = port();
    let reply = run(&f.store,&PermissionGate::default(),&AgentRuntime::default(),"main","s",
        "routing",&endpoint,&messages(),false,Arc::new(move |update| {
            if let AgentUpdate::PromptDocuments(docs) = &update { assert_eq!(docs.len(), 2); }
            publish(update);
        })).await;
    assert_eq!(reply.err().unwrap().code, "web_research_unverified");
    let mut activities = Vec::new();
    while let Ok(items) = updates.try_recv() { activities = items; }
    let wire = requests.join().unwrap();
    assert_eq!(activities.len(), 5);
    let root = wire[0]["messages"][0]["content"].as_str().unwrap();
    assert!(root.contains("check_environment with {} only if") && !root.contains("get_environment"));
    assert!(offered(&wire[0], "check_environment"));
    assert!(!root.contains("<routing_contract>") && !root.contains("web_api"));
    for (i,name) in ["read_prompt_document","check_environment","read_tool_catalog","read_tool_guide"].iter().enumerate() {
        let i = if i >= 3 { i + 1 } else { i };
        assert!(offered(&wire[i], name));
        assert!(!offered(&wire[i],"web_api"));
        assert_eq!(result(&wire[i+1])["status"],"succeeded");
        assert_eq!(activities[i].preview.name,*name);
    }
    assert!(!offered(&wire[0], "read_tool_catalog"));
    assert_eq!(result(&wire[1])["document"]["name"], "query-analysis.md");
    assert_eq!(result(&wire[2])["loaded"][0]["file"],"modes/standard-mode.md");
    assert_eq!(result(&wire[3])["document"]["name"],"web-tool-index.md");
    assert_eq!(result(&wire[5])["document"]["name"],"web-api.md");
    assert!(wire[5]["tools"].as_array().unwrap().iter().any(|t|t["function"]["name"]=="web_api"));
}

#[tokio::test]
async fn routing_contract_allows_model_selected_batch() {
    let f=Fixture::new();
    let (endpoint, requests)=server(vec![
        json!({"message":{"role":"assistant","tool_calls":[
            {"function":{"name":"check_environment","arguments":{}}},
            {"function":{"name":"read_tool_catalog","arguments":{"branch":"code"}}}
        ]},"done":true}),
        tool("read_tool_catalog", json!({"branch":"code"})),
        finished()
    ]);
    let reply=run(&f.store,&PermissionGate::default(),&AgentRuntime::default(),"main","s",
        "wait-route",&endpoint,&messages(),false,Arc::new(|_|{})).await.unwrap();
    let wire=requests.join().unwrap();
    assert_eq!(result(&wire[1])["status"],"succeeded");
    assert_eq!(result(&wire[2])["status"],"already_read");
    assert_eq!(reply.activities[1].preview.path.as_deref(),Some("tools/code-tool-index.md"));
}

#[tokio::test]
async fn model_routes_directly_and_can_keep_working_after_repeated_lookups() {
    let f=Fixture::new();
    let guide=tool("read_tool_guide",json!({"branch":"web","tool":"web_api"}));
    let (endpoint,server)=server(vec![
        tool("list_files",json!({"path":"."})),
        guide.clone(),guide.clone(),guide.clone(),guide.clone(),guide,
        tool("read_file",json!({"path":"a.txt"})),finished(),
    ]);
    let reply=run(&f.store,&PermissionGate::default(),&AgentRuntime::default(),"main","s",
        "self-route",&endpoint,&messages(),false,Arc::new(|_|{})).await.unwrap();
    let wire=server.join().unwrap();
    assert_eq!(result(&wire[1])["status"],"succeeded");
    assert_eq!(result(&wire[2])["status"],"succeeded");
    for (i,turn) in wire.iter().enumerate() {
        assert_eq!(offered(turn,"web_api"),i >= 2);
        assert!(!offered(turn,"read_file"));
        assert!(!turn["messages"][0]["content"].as_str().unwrap().contains("Tools are now closed"));
    }
    assert_eq!(result(&wire[7])["status"],"succeeded");
    assert_eq!(reply.content,"Finished using the actual tool result.");
}

#[tokio::test]
async fn code_mode_can_list_both_directories_search_and_use_the_sandbox_in_one_turn() {
    let f = Fixture::new();
    for folder in ["src/core", "src/api"] {
        fs::create_dir_all(f.project.join(folder)).unwrap();
        fs::write(f.project.join(folder).join("demo.ts"), "sample_text").unwrap();
    }
    let (endpoint, requests) = server(vec![
        tool("list_files", json!({"path":"src/core"})),
        tool("list_files", json!({"path":"src/api"})),
        tool("search_files", json!({"path":"src","query":"sample_text"})),
        tool("code_mode", json!({"language":"python","code":"print(6*7)"})),
        finished(),
    ]);
    let mut turns=messages();
    turns[0].code_mode=true;
    let reply=run(&f.store,&PermissionGate::default(),&AgentRuntime::default(),"main","s",
        "mixed-mode",&endpoint,&turns,false,Arc::new(|_|{})).await.unwrap();
    let wire=requests.join().unwrap();
    for i in 1..=3 {
        assert_eq!(result(&wire[i])["status"],"succeeded");
        assert!(result(&wire[i])["output"].as_str().unwrap().contains("demo.ts"));
    }
    assert_eq!(result(&wire[4])["output"],"42\n");
    assert!(reply.activities.iter().all(|a|a.status=="succeeded"));
    for tool in ["list_files","search_files","copy_file","delete_file","run_command","code_mode"] {
        assert!(!offered(&wire[0],tool),"{tool}");
    }
}

#[tokio::test]
async fn runtime_bootstrap_uses_the_models_text_command() {
    let f = Fixture::new();
    let text = r#"<tool_call>{"name":"check_environment","arguments":{}}</tool_call>"#;
    let (endpoint, server) = server(vec![
        json!({"message":{"role":"assistant","content":text},"done":true}),
        finished(),
    ]);
    let reply = run(&f.store,&PermissionGate::default(),&AgentRuntime::default(),"main","s",
        "bootstrap",&endpoint,&messages(),false,Arc::new(|_|{})).await.unwrap();
    let wire = server.join().unwrap();
    assert_eq!(wire[0]["messages"][0]["content"],format!("{}{}", reply.prompt_documents.iter().map(|doc| doc.output.as_str()).collect::<Vec<_>>().join("\n\n"), super::execution_memory::GUIDE) + super::runner::LATEST_REQUEST_ROUTING);
    assert!(offered(&wire[0],"check_environment"));
    assert_eq!(wire[1]["messages"][2]["content"], text);
    assert_eq!(wire[1]["tools"].as_array().unwrap().len(),3);
    assert!(offered(&wire[1],"read_prompt_document"));
    assert_eq!(reply.activities[0].preview.name,"check_environment");
    assert_eq!(reply.content,"Finished using the actual tool result.");
}

#[tokio::test]
async fn runtime_environment_is_raw_and_mode_is_requested_by_colab() {
    use crate::services::colab_mcp::ColabMcp;
    let f = Fixture::new();
    f.store.save_project(json!({"id":"p","title":"A&B <repo>","rootPath":f.project})).unwrap();
    let (colab, server) = ColabMcp::test_connection(vec![
        r#"<tool_call>{"name":"check_environment","arguments":{}}</tool_call>"#,
        r#"<tool_call>{"name":"read_prompt_document","arguments":{"item":"analysis"}}</tool_call>"#,
        r#"<tool_call>{"name":"read_tool_catalog","arguments":{"branch":"code"}}</tool_call>"#,
        r#"<tool_call>{"name":"read_tool_guide","arguments":{"branch":"code","tool":"list_files"}}</tool_call>"#,
        r#"<tool_call>{"name":"list_files","arguments":{"path":"."}}</tool_call>"#,
        "Done",
    ]);
    let mut turns = messages();
    turns[0].code_mode = true;
    let reply = run(&f.store,&PermissionGate::default(),&AgentRuntime::default(),"main","s",
        "runtime-colab",super::AgentModel::Colab(&colab,0,crate::services::colab_mcp::MODELS[0], None),&turns,false,Arc::new(|_|{})).await.unwrap();
    let wire = server.await.unwrap();
    let docs = &reply.prompt_documents;
    assert_eq!(docs.len(), 2);
    assert_eq!(docs[0].output,crate::services::tool_catalog::root());
    assert_eq!(docs[1].path,"runtime_environment");
    assert!(docs[1].output.contains("<project_name>A&amp;B &lt;repo&gt;</project_name>"));
    assert!(docs[1].output.contains("<project_root>.</project_root>"));
    assert!(docs[1].output.contains("<mode>code</mode>"));
    assert!(!docs[1].output.contains(f.project.to_str().unwrap()));
    assert_eq!(wire[0]["messages"][0]["content"],format!("{}{}", docs.iter().map(|doc| doc.output.as_str()).collect::<Vec<_>>().join("\n\n"), super::execution_memory::GUIDE) + super::runner::LATEST_REQUEST_ROUTING);
    assert!(offered(&wire[0],"check_environment"));
    assert_eq!(reply.activities.iter().map(|a|a.preview.name.as_str()).collect::<Vec<_>>(),
        ["check_environment","read_prompt_document","read_tool_catalog","read_tool_guide","list_files"]);
    assert!(offered(&wire[1], "read_prompt_document"));
    assert!(!offered(&wire[1], "read_tool_catalog"));
    assert_eq!(result(&wire[2])["document"]["path"], "query-analysis.md");
    assert!(offered(&wire[2], "read_tool_catalog"));
    assert!(offered(&wire[3], "read_tool_guide"));
    assert!(!offered(&wire[3], "read_skill"));
    assert!(offered(&wire[4], "list_files"));
    assert!(result(&wire[5])["output"].as_str().unwrap().contains("a.txt"));
}

#[tokio::test]
async fn web_continue_resumes_the_current_question_and_blocks_a_different_url() {
    use crate::services::models::chat_compaction;
    let fixture = Fixture::new();
    let url = "https://example.org/actual?part=3";
    let stopped = json!({
        "id":"pause", "role":"assistant", "requestId":"req", "interrupted":true, "content":"",
        "activities":[{"id":"activity","sessionId":"s","requestId":"req","status":"succeeded",
            "preview":{"name":"web_search","query":"guide","webSource":{"title":"Guide","url":url}},
            "output":format!("Guide\n{url}")}]
    });
    let mut session = fixture.store.load_session("s").unwrap();
    session["messages"].as_array_mut().unwrap().push(stopped);
    session["expectedRevision"] = json!(1);
    session["revision"] = json!(2);
    fixture.store.save_session(session.clone()).unwrap();
    let (endpoint, requests) = server(vec![
        tool("web_fetch",json!({"url":"https://other.example/"})),
        finished(),
    ]);
    let prepared = chat_compaction::prepare(&fixture.store, "s", &endpoint, None).await.unwrap();
    let saved = prepared.web_resume.unwrap();
    assert_eq!(saved.message_id,"pause");
    assert_eq!(saved.query.as_deref(), Some("guide"));
    assert_eq!(saved.goal,session["messages"][0]["content"]);
    let (publish, mut events) = port();
    let result = super::run_with_resume(
        &fixture.store, &PermissionGate::default(), &AgentRuntime::default(), "main", "s",
        "continue", &endpoint, &prepared.turns, false, publish, Some(saved),
    ).await.unwrap_err();
    assert_eq!(result.code, "web_resume");
    while let Ok(activities) = events.try_recv() {
        assert!(activities.is_empty());
    }
    let wire = requests.join().unwrap();
    for request in &wire {
        assert!(offered(request, "web_fetch"));
        assert!(!offered(request, "web_search"));
        assert!(request["messages"].as_array().unwrap().last().unwrap()["content"].as_str().unwrap().contains(url));
    }
    let regenerate = chat_compaction::prepare(&fixture.store,"s",&endpoint,Some("pause")).await.unwrap();
    assert!(regenerate.web_resume.is_none());
    session["messages"].as_array_mut().unwrap().push(json!({"id":"new","role":"user","content":"New question"}));
    session["expectedRevision"] = json!(2);
    session["revision"] = json!(3);
    fixture.store.save_session(session).unwrap();
    let new = chat_compaction::prepare(&fixture.store,"s",&endpoint,None).await.unwrap();
    assert_eq!(new.parent, "new");
    assert!(new.web_resume.is_none());
}

#[tokio::test]
async fn web_continue_after_read_uses_volatile_evidence_without_a_network_replay() {
    use super::web_progress::WebResume;
    use crate::services::agent_types::WebSource;
    let f = Fixture::new();
    let runtime = AgentRuntime::default();
    let source = WebSource {url:"https://example.org/read".into(), title:"Guide".into()};
    let saved = || WebResume {verification:None, message_id:"pause".into(), goal:"Original goal".into(), query:Some("report".into()), source:source.clone(), read_id:Some("read".into())};
    runtime.web.remember("s","read",&source.url,&json!({"text":"evidence marker","truncated":true}));
    let (mut endpoint, requests) = server(vec![
        json!({"message":{"role":"assistant","content":"[Wrong](https://example.org/other)"},"done":true}),
        json!({"message":{"role":"assistant","content":"[Report](https://example.org/read)"},"done":true})
    ]);
    endpoint.supports_thinking = true;
    let reply = super::run_with_resume(
        &f.store, &PermissionGate::default(), &runtime, "main", "s", "again", &endpoint,
        &messages(), true, Arc::new(|update| {
            if let AgentUpdate::Text(delta) = update {
                assert!(!delta.content.contains("Wrong"));
            }
        }), Some(saved()),
    ).await.unwrap();
    let wire = requests.join().unwrap();
    assert_eq!(wire.len(), 2);
    assert_eq!(wire[0]["think"],true);
    assert!(wire[1]["messages"][0]["content"].as_str().unwrap().contains("failed the source check"));
    let steps = serde_json::to_value(&reply.model_steps).unwrap();
    assert!(steps[0].get("webReminder").is_none());
    let fix = &steps[1]["webReminder"];
    assert_eq!(fix["reason"], "invalid_citation");
    let system = |i: usize| wire[i]["messages"][0]["content"].as_str().unwrap();
    assert_eq!(system(1), format!("{}\n{}", system(0), fix["instruction"].as_str().unwrap()));
    assert!(wire[0]["messages"][1]["content"].as_str().unwrap().contains("Original goal"));
    assert_eq!(reply.content,"[Report](https://example.org/read)");
    assert!(!offered(&wire[0],"web_fetch"));
    assert!(wire[0]["messages"][1]["content"].as_str().unwrap().contains("evidence marker"));
    assert!(!wire[0]["messages"][0]["content"].as_str().unwrap().contains("evidence marker"));
    assert!(reply.activities.is_empty());
    assert!(runtime.web.lookup("s",&saved()).is_none());
}

#[tokio::test]
async fn web_resume_rejects_two_uncited_drafts_and_keeps_evidence_for_manual_retry() {
    use super::web_progress::WebResume;
    use crate::services::agent_types::WebSource;
    let f = Fixture::new();
    let runtime = AgentRuntime::default();
    let source = WebSource { url: "https://example.org/report".into(), title: "Report".into() };
    let saved = || WebResume {
        verification: None, message_id: "pause".into(), goal: "Find the report".into(), query: None,
        source: source.clone(), read_id: Some("read".into()),
    };
    runtime.web.remember("s", "read", &source.url, &json!({"text":"evidence only","truncated":false}));
    let (endpoint, requests) = server(vec![finished(), finished()]);
    let error = super::run_with_resume(
        &f.store, &PermissionGate::default(), &runtime, "main", "s", "retry", &endpoint,
        &messages(), false, Arc::new(|update| {
            if let AgentUpdate::Text(delta) = update {
                assert!(delta.content.is_empty(), "unverified draft reached the UI");
            }
        }), Some(saved()),
    ).await.unwrap_err();
    assert_eq!(error.code, "web_citation");
    let wire = requests.join().unwrap();
    assert_eq!(wire.len(), 2);
    assert!(wire.iter().all(|r| !offered(r,"web_fetch") && !offered(r,"web_search")));
    assert!(runtime.web.lookup("s", &saved()).is_some());
}

#[tokio::test]
async fn analysis_only_draft_is_held_for_one_routing_review() {
    let f = Fixture::new();
    let (endpoint, requests) = server(vec![
        tool("read_prompt_document", json!({"item":"analysis"})),
        json!({"message":{"role":"assistant","content":"Premature draft"},"done":true}),
        tool("read_tool_catalog", json!({"branch":"code"})),
        finished(),
    ]);
    let reply = run(
        &f.store, &PermissionGate::default(), &AgentRuntime::default(), "main", "s",
        "plan-review", &endpoint, &messages(), false, Arc::new(|update| {
            if let AgentUpdate::Text(delta) = update {
                assert!(!delta.content.contains("Premature"));
            }
        }),
    ).await.unwrap();
    let wire = requests.join().unwrap();
    assert!(result(&wire[1])["nextAction"].as_str().unwrap().contains("read_tool_catalog"));
    assert!(wire[2]["messages"][0]["content"].as_str().unwrap().contains("Only the analysis guide"));
    assert_eq!(reply.activities.len(),2);
    assert_eq!(reply.activities[1].preview.name,"read_tool_catalog");
    assert!(!reply.content.contains("Premature"));
}

#[tokio::test]
async fn analysis_review_does_not_force_a_tool_for_self_contained_answers() {
    let f = Fixture::new();
    let (endpoint, requests) = server(vec![
        tool("read_prompt_document", json!({"item":"analysis"})), finished(), finished(),
    ]);
    let reply = run(
        &f.store, &PermissionGate::default(), &AgentRuntime::default(), "main", "s",
        "plan-direct", &endpoint, &messages(), false, Arc::new(|_| {}),
    ).await.unwrap();
    assert_eq!(requests.join().unwrap().len(),3);
    assert_eq!(reply.activities.len(),1);
    assert_eq!(reply.content,"Finished using the actual tool result.");
}

#[tokio::test]
async fn web_retry_preserves_the_url_and_stops_without_running_wrong_calls() {
    let f = Fixture::new();
    let url = "https://example.org/report";
    let saved = super::web_progress::WebResume {
        verification: None, message_id: "pause".into(), goal: "Find report".into(), query: Some("report".into()),
        source: crate::services::agent_types::WebSource {url: url.into(), title: "Report".into()},
        read_id: None,
    };
    let empty = json!({"message":{"content":""},"done":true,"done_reason":"stop"});
    let (endpoint, requests) = server(vec![
        empty.clone(),
        tool("web_search", json!({"query":"unwanted repeat"})),
        tool("web_fetch", json!({"url":"https://example.org/other"})),
        empty,
    ]);
    let (publish, mut updates) = port();
    let result = super::run_with_resume(
        &f.store, &PermissionGate::default(), &AgentRuntime::default(), "main", "s", "retry-web",
        &endpoint, &messages(), false, publish, Some(saved),
    ).await;
    assert_eq!(result.err().unwrap().code, "invalid_response");
    let wire = requests.join().unwrap();
    let mut logs = Vec::new();
    while let Ok(items) = updates.try_recv() { logs = items; }
    assert_eq!(logs.len(), 4);
    for (index, log) in logs.iter().enumerate() {
        assert_eq!(log.preview.name, "model_diagnostic");
        let meta: Value = serde_json::from_str(log.preview.query.as_deref().unwrap()).unwrap();
        assert_eq!(meta["retry_count"], index);
        assert_eq!(meta["retry_step"], "web_fetch");
        assert_eq!(meta["retrying"], index < 3);
        if index == 3 {
            assert_eq!(meta["stop_reason"], "retry_limit");
            assert!(meta["retry_feedback"].is_null());
            break;
        }
        let req = &wire[index + 1];
        assert!(offered(req, "web_fetch"));
        assert_eq!(req["tools"].as_array().unwrap().len(), 1);
        let last = req["messages"].as_array().unwrap().last().unwrap();
        assert_eq!(last["role"], "user");
        assert_eq!(last["content"], meta["retry_feedback"]);
        let text = last["content"].as_str().unwrap();
        assert!(text.contains(&format!("Retry {}/3", index + 1)));
        assert!(text.contains(url) && text.contains("web_fetch"));
        assert!(!text.contains("unwanted repeat") && !text.contains("/other"));
    }
}

#[tokio::test]
async fn web_retry_after_read_keeps_the_cached_excerpt_without_offering_search() {
    let f = Fixture::new();
    let runtime = AgentRuntime::default();
    let url = "https://example.org/report";
    let saved = super::web_progress::WebResume {
        verification: None, message_id: "pause".into(), goal: "Find report".into(), query: Some("report".into()),
        source: crate::services::agent_types::WebSource {url: url.into(), title: "Report".into()},
        read_id: Some("read".into()),
    };
    runtime.web.remember("s","read",url,&json!({"text":"saved evidence","truncated":false}));
    let answer = format!("[Report]({url})");
    let (endpoint, requests) = server(vec![
        json!({"message":{"content":""},"done":true}),
        json!({"message":{"role":"assistant","content":answer},"done":true}),
    ]);
    let reply = super::run_with_resume(
        &f.store, &PermissionGate::default(), &runtime, "main", "s", "retry-cite",
        &endpoint, &messages(), false, port().0, Some(saved),
    ).await.unwrap();
    let wire = requests.join().unwrap();
    let retry = &wire[1];
    assert!(retry["tools"].as_array().is_none_or(Vec::is_empty));
    assert!(retry["messages"][1]["content"].as_str().unwrap().contains("saved evidence"));
    let feedback = retry["messages"].as_array().unwrap().last().unwrap()["content"].as_str().unwrap();
    assert!(feedback.contains("readUrls") && feedback.contains("Retry 1/3"));
    assert_eq!(reply.content, answer);
    assert_eq!(reply.activities.len(), 2);
    assert_eq!(reply.activities[1].status, "succeeded");
}

fn verification_follow_up(f: &Fixture, question: &str) -> Vec<ChatTurn> {
    let previous = "The report says 42. [Earlier report](https://example.org/report)";
    f.store.save_session(json!({"id":"s","revision":2,"approvalMode":"ask","folderId":"p",
        "messages":[{"id":"earlier","role":"user","content":"What value does the report give?"},
            {"id":"answer","role":"assistant","content":previous},
            {"id":"follow-up","role":"user","content":question}]})).unwrap();
    vec![
        ChatTurn { role: "user".into(), content: "What value does the report give?".into(), code_mode: false },
        ChatTurn { role: "assistant".into(), content: previous.into(), code_mode: false },
        ChatTurn { role: "user".into(), content: question.into(), code_mode: false },
    ]
}

#[tokio::test]
#[ignore = "requires public web and a configured Ollama Qwen3 8B endpoint"]
async fn live_qwen_verify_again() {
    let f = Fixture::new();
    let url = "https://en.wikipedia.org/?curid=29414838";
    let question = "xác nhận lại";
    // Seed a deliberately incorrect date. Repeating history must fail the check.
    let previous = format!("Rust 1.0 phát hành ngày 15/05/2016. [Rust trên Wikipedia]({url})");
    let first = "Rust 1.0 phát hành ngày nào?";
    f.store.save_session(json!({"id":"s","revision":2,"approvalMode":"ask",
        "messages":[{"id":"u","role":"user","content":first},
            {"id":"answer","role":"assistant","content":previous},
            {"id":"follow-up","role":"user","content":question}]})).unwrap();
    let turns = [
        ChatTurn { role:"user".into(), content:first.into(), code_mode:false },
        ChatTurn { role:"assistant".into(), content:previous, code_mode:false },
        ChatTurn { role:"user".into(), content:question.into(), code_mode:false },
    ];
    let started = Instant::now();
    let reply = tokio::time::timeout(Duration::from_secs(1500), run(
        &f.store, &PermissionGate::default(), &AgentRuntime::default(), "main", "s",
        "verify", &qwen_web_endpoint(), &turns, false, Arc::new(move |update| {
            if let AgentUpdate::Activities(items) = update {
                if let Some(a) = items.last() {
                    println!("STEP {}s {} {} {:?}", started.elapsed().as_secs(), a.preview.name, a.status,
                        a.preview.web_source.as_ref().map(|s| &s.url).or(a.preview.query.as_ref()).map(|s| s.chars().take(150).collect::<String>()));
                }
            }
        }),
    )).await.unwrap().unwrap();
    println!("ANSWER {}", reply.content);
    let mut steps = reply.activities.iter().filter(|a| a.status == "succeeded");
    assert!(steps.any(|a| a.preview.name == "read_prompt_document"
        && a.preview.path.as_deref() == Some("query-analysis.md")));
    assert!(steps.any(|a| a.preview.name == "read_tool_catalog"
        && a.preview.path.as_deref() == Some("tools/web-tool-index.md")));
    assert!(steps.any(|a| matches!(a.preview.name.as_str(), "web_fetch" | "web_api" | "web_browser")
        && a.output.lines().nth(1).is_some_and(|url| url.starts_with("https://")
            && reply.content.contains(&format!("]({url})")))), "Missing fresh source");
    assert!(reply.content.contains("2015"), "Incorrect release year");
}

#[tokio::test]
#[ignore = "requires the configured Ollama Qwen3 8B endpoint"]
async fn live_qwen_thinking_steps() {
    let f = Fixture::new();
    let question = "Gọi check_environment một lần để kiểm tra chế độ của phiên rồi cho tôi biết tên chế độ. Chỉ cần công cụ đó.";
    f.store.save_session(json!({"id":"s","revision":2,"approvalMode":"ask",
        "messages":[{"id":"u","role":"user","content":question}]})).unwrap();
    let turns = crate::services::models::chat_history::messages(&f.store.load_session("s").unwrap()).unwrap();
    let started = Instant::now();
    let reply = tokio::time::timeout(Duration::from_secs(1200), run(
        &f.store, &PermissionGate::default(), &AgentRuntime::default(), "main", "s",
        "steps", &qwen_web_endpoint(), &turns, true, Arc::new(move |update| {
            if let AgentUpdate::Activities(items) = update {
                if let Some(a) = items.last() {
                    println!("ACTIVITY {}s {} {}", started.elapsed().as_secs(), a.preview.name, a.status);
                }
            }
        }),
    )).await.unwrap().unwrap();
    let data = serde_json::to_value(&reply).unwrap();
    assert!(data.get("thinking").is_none());
    let steps = data["modelSteps"].as_array().unwrap();
    let mut with_thinking = 0;
    for (i, step) in steps.iter().enumerate() {
        let start = step["activityStart"].as_u64().unwrap() as usize;
        let end = steps.get(i+1).map_or(reply.activities.len(), |s| s["activityStart"].as_u64().unwrap() as usize);
        let tools: Vec<_> = reply.activities[start..end].iter().map(|a| a.preview.name.as_str()).collect();
        let count = step["thinking"].as_str().unwrap_or_default().trim().chars().count();
        if count > 0 {
            assert!(step["thinkingMs"].is_u64());
            with_thinking += 1;
        }
        println!("STEP {} chars={} duration_ms={} tools={tools:?}", i+1, count, step["thinkingMs"]);
    }
    assert!(reply.activities.iter().any(|a| a.preview.name == "check_environment" && a.status == "succeeded"));
    assert!(with_thinking >= 2);
    assert!(!reply.content.trim().is_empty());
}

#[tokio::test]
async fn ollama_keeps_each_thinking_step_with_its_own_tools() {
    let f = Fixture::new();
    let mut first = tool("check_environment", json!({}));
    first["message"]["thinking"] = json!("round-1");
    let mut second = finished();
    second["message"]["thinking"] = json!("round-2");
    let (mut endpoint, requests) = server(vec![first, second]);
    endpoint.supports_thinking = true;
    let reply = run(&f.store, &PermissionGate::default(), &AgentRuntime::default(),
        "main", "s", "rounds", &endpoint, &messages(), true, port().0).await.unwrap();
    let wire = requests.join().unwrap();
    assert_eq!(wire.len(), 2);
    assert!(wire.iter().all(|round| round["think"] == true));
    let data = serde_json::to_value(&reply).unwrap();
    assert!(data.get("thinking").is_none());
    let steps = data["modelSteps"].as_array().unwrap();
    assert_eq!(steps.len(), 2);
    assert_eq!(steps[0]["thinking"], "round-1");
    assert_eq!(steps[0]["activityStart"], 0);
    assert_eq!(steps[1]["thinking"], "round-2");
    assert_eq!(steps[1]["activityStart"], 1);
    assert!(steps.iter().all(|step| step["thinkingMs"].is_u64()));
    assert_eq!(reply.activities[0].preview.name, "check_environment");
}

#[tokio::test]
async fn verification_is_not_selected_by_the_user_text() {
    let f = Fixture::new();
    let messages = verification_follow_up(&f, "xác nhận lại");
    let (endpoint, requests) = server(vec![finished()]);
    let reply = run(&f.store, &PermissionGate::default(), &AgentRuntime::default(),
        "main", "s", "direct", &endpoint, &messages, false, port().0).await.unwrap();
    assert!(reply.activities.is_empty());
    let wire = requests.join().unwrap();
    assert_eq!(wire.len(), 1);
    assert_eq!(wire[0]["messages"][3]["content"], "xác nhận lại");
}

#[tokio::test]
async fn verification_never_publishes_an_answer_repeated_from_history() {
    let f = Fixture::new();
    let messages = verification_follow_up(&f, "Does that date hold up?");
    let (endpoint, requests) = server(vec![
        tool("read_prompt_document",json!({"item":"analysis"})),
        tool("read_tool_catalog",json!({"branch":"web","verification":"recheck"})),
        read_execution_journal(),
        finished(), finished(),
    ]);
    let (send, received) = std::sync::mpsc::channel();
    let result = run(&f.store, &PermissionGate::default(), &AgentRuntime::default(),
        "main", "s", "verify-repeat", &endpoint, &messages, false, Arc::new(move |event| {
            if let AgentUpdate::StepStarted(step) = &event {
                send.send(serde_json::to_value(step).unwrap()).unwrap();
            }
            if let AgentUpdate::Text(delta) = event { assert!(delta.content.is_empty()); }
        })).await;
    assert_eq!(result.err().unwrap().code, "web_verification");
    let wire = requests.join().unwrap();
    let steps: Vec<_> = received.try_iter().collect();
    assert_eq!(steps.len(), wire.len());
    assert!(steps[..3].iter().all(|s| s.get("webReminder").is_none()));
    let reminder = &steps[4]["webReminder"];
    assert_eq!(reminder["reason"], "missing_source");
    let system = |i: usize| wire[i]["messages"][0]["content"].as_str().unwrap();
    assert_eq!(system(4), format!("{}\n{}", system(3), reminder["instruction"].as_str().unwrap()));
    assert_eq!(self::result(&wire[2])["verification"], "recheck");
    assert!(wire[4]["messages"][0]["content"].as_str().unwrap().contains("No suitable source has been read"));
    assert!(wire.iter().all(|request| !offered(request, "web_fetch")));
}

#[tokio::test]
async fn verification_does_not_accept_a_failed_read_or_an_old_citation() {
    let f = Fixture::new();
    let messages = verification_follow_up(&f, "Bạn xác minh lại.");
    let draft = json!({"message":{"role":"assistant","content":"Still 42. [Earlier report](https://example.org/report)"},"done":true});
    let (endpoint, requests) = server(vec![
        tool("read_prompt_document",json!({"item":"analysis"})),
        tool("read_tool_catalog",json!({"branch":"web","verification":"recheck"})),
        read_execution_journal(),
        tool("read_tool_guide",json!({"branch":"web","tool":"web_fetch"})),
        tool("web_fetch",json!({"url":"http://example.invalid/report"})),
        read_execution_journal(),
        draft.clone(), draft,
    ]);
    let result = run(&f.store, &PermissionGate::default(), &AgentRuntime::default(),
        "main", "s", "verify-failure", &endpoint, &messages, false, Arc::new(|event| {
            if let AgentUpdate::Text(delta) = event { assert!(delta.content.is_empty()); }
        })).await;
    assert_eq!(result.err().unwrap().code, "web_verification");
    let wire = requests.join().unwrap();
    assert!(wire[5].to_string().contains("URL_BLOCKED"));
}

#[tokio::test]
async fn explaining_a_previous_web_answer_does_not_trigger_verification() {
    let f = Fixture::new();
    let messages = verification_follow_up(&f, "Giải thích đoạn trên giúp tôi.");
    let (endpoint, requests) = server(vec![finished()]);
    let reply = run(&f.store, &PermissionGate::default(), &AgentRuntime::default(),
        "main", "s", "explain", &endpoint, &messages, false, port().0).await.unwrap();
    assert!(reply.content.contains("Finished"));
    let wire = requests.join().unwrap();
    assert_eq!(wire.len(), 1);
    assert!(reply.activities.is_empty());
}

#[tokio::test]
async fn colab_routes_a_new_gold_question_after_a_greeting() {
    use crate::services::colab_mcp::{ColabMcp, MODELS};
    let f = Fixture::new();
    let (colab, wire) = ColabMcp::test_connection(vec![
        "Chào bạn!",
        r#"<tool_call>{"name":"read_prompt_document","arguments":{"item":"analysis"}}</tool_call>"#,
        r#"<tool_call>{"name":"read_tool_catalog","arguments":{"branch":"web"}}</tool_call>"#,
        r#"<tool_call>{"name":"read_tool_guide","arguments":{"branch":"web","tool":"web_fetch"}}</tool_call>"#,
        r#"<tool_call>{"name":"web_fetch","arguments":{"url":"https://example.org/report"}}</tool_call>"#,
        "Đây là [nguồn đã đọc](https://example.org/report).",
    ]);
    let model = super::AgentModel::Colab(&colab, 0, MODELS[0], None);
    let gate = PermissionGate::default();
    let runtime = AgentRuntime::default();
    let mut turns = vec![ChatTurn { role: "user".into(), content: "Chào bạn".into(), code_mode: true }];
    let greeting = run(&f.store, &gate, &runtime, "main", "s",
        "greeting", model, &turns, true, port().0).await.unwrap();
    assert!(greeting.activities.is_empty());
    turns.push(ChatTurn { role: "assistant".into(), content: greeting.content, code_mode: true });
    let question = "Kiểm tra cho tôi giá vàng ngày hôm nay";
    turns.push(ChatTurn { role: "user".into(), content: question.into(), code_mode: true });
    let answer = WEB_FIXTURES.scope(execution_memory_pages(), run(
        &f.store, &gate, &runtime, "main", "s", "gold", model, &turns, true, port().0,
    )).await.unwrap();
    let requests = wire.await.unwrap();
    let route = &requests[1];
    assert!(route["messages"][0]["content"].as_str().unwrap().ends_with(super::runner::LATEST_REQUEST_ROUTING));
    assert_eq!(route["messages"][2]["content"], "Chào bạn!");
    assert_eq!(route["messages"][3]["content"], question);
    assert_eq!(route["thinking"], false);
    assert!(offered(route, "read_prompt_document"));
    assert!(!offered(route, "read_tool_catalog"));
    assert!(!requests[2]["messages"][0]["content"].as_str().unwrap().contains(super::runner::LATEST_REQUEST_ROUTING));
    assert!(answer.content.contains("https://example.org/report"));
}

// A separate scratch notebook keeps this test away from the user's running GPU session.
#[tokio::test]
#[ignore = "interactive Google Colab GPU and public HTTPS required"]
async fn live_colab_economy_requires_fresh_web_evidence() {
    live_colab_research("Hãy phân tích cho tôi nền kinh tế hôm nay có những ý chính gi", false, false).await;
}

#[tokio::test]
#[ignore = "interactive Google Colab GPU and public HTTPS required"]
async fn live_colab_domestic_news() {
    live_colab_research(DOMESTIC_NEWS_QUESTION, true, false).await;
}

#[tokio::test]
#[ignore = "interactive Google Colab GPU and public HTTPS required"]
async fn live_colab_gold_after_greeting() {
    live_colab_research("Kiểm tra cho tôi giá vàng ngày hôm nay", false, true).await;
}

async fn live_colab_research(question: &str, news: bool, after_greeting: bool) {
    use crate::services::colab_mcp::{load_selection, ColabMcp, MODELS};
    let fixture = Fixture::new();
    fixture.store.save_session(json!({
        "id":"s", "revision":2, "approvalMode":"ask",
        "messages":[{"id":"u","role":"user","content":question}]
    })).unwrap();
    fixture.store.save_state(json!({"settings":{"toolCallLimit":12}})).unwrap();

    let colab = ColabMcp::default();
    let cache = PathBuf::from(std::env::var_os("HOME").unwrap()).join(".cache").join(crate::config::COLAB_MCP_CACHE);
    let selection = load_selection(&[MODELS[0].into()]).unwrap();
    let notebook_id = std::env::var("APEX_TEST_COLAB_NOTEBOOK_ID").ok();
    colab.start(cache, notebook_id.as_deref(), false, Some(selection.clone()), |url| async move {
        let launched = tokio::process::Command::new("xdg-open").arg(url)
            .stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null()).status().await;
        if !launched.is_ok_and(|status| status.success()) { return Err("Open failed"); }
        println!("COLAB_TEST opened scratch notebook");
        Ok(())
    }).unwrap();
    let generation = tokio::time::timeout(Duration::from_secs(180), async {
        loop {
            let state = serde_json::to_value(colab.status()).unwrap();
            if state["notebook"] == "ready" { break colab.connection_generation().unwrap(); }
            assert!(!matches!(state["phase"].as_str(), Some("error" | "disconnected")), "Pairing failed: {state}");
            tokio::time::sleep(Duration::from_secs(1)).await;
        }
    }).await.expect("scratch notebook did not pair");
    println!("COLAB_TEST paired");
    if let Err(problem) = colab.model_request(Some(generation), selection, Some(180)).await {
        assert_eq!(problem.code, "colab_setup", "Cannot load model: {}", problem.code);
        println!("COLAB_TEST waiting for scratch notebook GPU and setup cells");
        tokio::time::timeout(Duration::from_secs(250), async {
            loop {
                let check = colab.model_request(Some(generation), Value::Null, Some(20)).await;
                if let Ok(loaded) = check {
                    if serde_json::from_str::<Vec<String>>(&loaded).is_ok_and(|models| models.iter().any(|repo| repo == MODELS[0].repo)) {
                        break;
                    }
                }
                tokio::time::sleep(Duration::from_secs(8)).await;
            }
        }).await.expect("Qwen3 1.7B was not loaded on the scratch GPU");
    }
    println!("COLAB_TEST running Qwen3 1.7B");
    let model = super::AgentModel::Colab(&colab, generation, MODELS[0], Some(150));
    let gate = PermissionGate::default();
    let runtime = AgentRuntime::default();
    let code_mode = news || after_greeting;
    let mut turns = Vec::new();
    if after_greeting {
        turns.push(ChatTurn { role: "user".into(), content: "Chào bạn".into(), code_mode });
        let greeting = run(&fixture.store, &gate, &runtime, "main", "s",
            "colab-greeting-live", model, &turns, true, port().0).await.unwrap();
        assert!(greeting.activities.is_empty());
        println!("COLAB_TEST greeting completed without tools");
        turns.push(ChatTurn { role: "assistant".into(), content: greeting.content, code_mode });
    }
    turns.push(ChatTurn { role: "user".into(), content: question.into(), code_mode });
    let (publish, mut updates) = port();
    let reply = tokio::time::timeout(Duration::from_secs(520), run(
        &fixture.store, &gate, &runtime,
        "main", "s", "colab-research-live", model,
        &turns, code_mode, Arc::new(move |update| {
            if let AgentUpdate::StepTiming(_, Some(trace)) = &update {
                println!("COLAB_TEST delivery {}", trace["status"]);
            }
            if let AgentUpdate::StepStarted(step) = &update {
                if let Some(detail) = &step.web_retry { println!("COLAB_TEST reminder {}",detail["stage"]); }
            }
            publish(update);
        }),
    )).await.expect("the economy request did not finish");
    let mut activities = Vec::new();
    while let Ok(next) = updates.try_recv() { activities = next; }
    let reads = activities.iter().filter(|item| item.status == "succeeded"
        && matches!(item.preview.name.as_str(), "web_fetch" | "web_api" | "web_browser")).count();
    for item in &activities { println!("COLAB_TEST tool {} {}",item.preview.name,item.status); }
    match reply {
        Ok(answer) => {
            assert!(reads > 0, "Apex returned text before reading a source");
            println!("COLAB_TEST answer accepted after {reads} successful reads");
            if after_greeting {
                assert!(activities.iter().any(|a| a.status == "succeeded" && a.preview.name == "read_prompt_document"
                    && a.preview.path.as_deref() == Some("query-analysis.md")));
                assert!(activities.iter().any(|a| a.status == "succeeded" && a.preview.name == "web_search"));
                assert!(activities.iter().any(|a| a.status == "succeeded"
                    && matches!(a.preview.name.as_str(), "web_fetch" | "web_api" | "web_browser")
                    && a.output.lines().nth(1).is_some_and(|url| answer.content.contains(&format!("]({url})")))));
                println!("COLAB_TEST gold answer: {}", answer.content);
            }
            if news {
                let mut steps = activities.iter().filter(|a| a.status == "succeeded");
                assert!(steps.any(|a| a.preview.name == "read_tool_catalog"
                    && a.preview.path.as_deref() == Some("tools/web-tool-index.md")));
                assert!(activities.iter().filter(|a| a.preview.name == "read_skill")
                    .all(|a| a.status == "succeeded" || a.status == "already_read"));
                assert!(steps.any(|a| a.preview.name == "read_tool_guide"));
                assert!(!answer.model_steps.is_empty());
                assert!(answer.model_steps.iter().all(|step| step.colab_trace.as_ref().is_some_and(|trace| trace["status"] == "matched")));
                assert!(activities.iter().any(|a| a.status == "succeeded"
                    && matches!(a.preview.name.as_str(), "web_fetch" | "web_api" | "web_browser")
                    && a.output.lines().nth(1).is_some_and(|url| answer.content.contains(&format!("]({url})")))));
            }
        }
        Err(problem) => {
            assert_eq!(problem.code, "web_research_unverified", "{}", problem.code);
            assert!(!news && !after_greeting, "No verifiable source");
            println!("COLAB_TEST unverified fallback");
        }
    }
}

#[tokio::test]
async fn model_selected_web_research_holds_drafts_even_before_search() {
    for question in [
        "Hãy tra cứu web về những ý chính của nền kinh tế hôm nay",
        "Sáng nay có tin tức gì không",
        "What changed since we last spoke?",
    ] {
        let f = Fixture::new();
        let (endpoint, requests) = server(vec![
            tool("read_prompt_document",json!({"item":"analysis"})),
            tool("read_tool_catalog", json!({"branch":"web"})),
        read_execution_journal(),
            finished(), finished(),
        ]);
        let turns = [ChatTurn { role:"user".into(),content:question.into(),code_mode:false }];
        let answer = run(&f.store,&PermissionGate::default(),&AgentRuntime::default(),"main","s",
            "early",&endpoint,&turns,false,Arc::new(|update| {
                if let AgentUpdate::Text(delta) = update { assert!(delta.content.is_empty()); }
            })).await;
        assert_eq!(answer.err().unwrap().code, "web_research_unverified");
        let wire = requests.join().unwrap();
        assert_eq!(result(&wire[3])["memory"]["user_request"], question);
        assert!(offered(&wire[4], "read_tool_guide"));
        assert!(wire[4]["messages"][0]["content"].as_str().unwrap().contains("No suitable source has been read"));
    }
}

#[tokio::test]
async fn colab_economy_draft_is_held_when_no_source_can_be_read() {
    use crate::services::colab_mcp::{ColabMcp, MODELS};
    let f = Fixture::new();
    let (colab, wire) = ColabMcp::test_connection(vec![
        r#"<tool_call>{"name":"read_prompt_document","arguments":{"item":"analysis"}}</tool_call>"#,
        r#"<tool_call>{"name":"read_tool_catalog","arguments":{"branch":"web"}}</tool_call>"#,
        r#"<tool_call>{"name":"read_execution_memory","arguments":{}}</tool_call>"#,
        r#"<tool_call>{"name":"read_tool_guide","arguments":{"branch":"web","tool":"web_fetch"}}</tool_call>"#,
        r#"<tool_call>{"name":"web_fetch","arguments":{"url":"https://example.invalid/economy"}}</tool_call>"#,
        r#"<tool_call>{"name":"read_execution_memory","arguments":{}}</tool_call>"#,
        "The economy is expanding modestly.",
        "The economy is expanding modestly.",
    ]);
    let mut turns = messages();
    turns[0].content = "Hãy phân tích cho tôi nền kinh tế hôm nay có những ý chính gi".into();
    let (publish, mut updates) = port();
    let result = run(&f.store, &PermissionGate::default(), &AgentRuntime::default(),
        "main", "s", "economy-blocked", super::AgentModel::Colab(&colab,0,MODELS[0],None),
        &turns, false, Arc::new(move |update| {
            if let AgentUpdate::Text(delta) = &update { assert!(delta.content.is_empty()); }
            publish(update);
        })).await;
    assert_eq!(result.err().unwrap().code, "web_research_unverified");
    let mut activities = Vec::new();
    while let Ok(items) = updates.try_recv() { activities = items; }
    assert!(activities.iter().any(|item| item.preview.name == "web_fetch" && item.status == "error"));
    let wire = wire.await.unwrap();
    assert!(wire[0]["messages"][0]["content"].as_str().unwrap().contains("main language of the user's message"));
    assert!(wire[7]["messages"][0]["content"].as_str().unwrap().contains("No suitable source has been read"));
}

#[tokio::test]
async fn self_contained_text_is_not_routed_by_its_prefix() {
    let f = Fixture::new();
    let (endpoint, requests) = server(vec![finished()]);
    let mut turns = messages();
    turns[0].content = "Tra cứu web là gì? Chỉ giải thích thuật ngữ, không tra mạng.".into();
    let reply = run(&f.store,&PermissionGate::default(),&AgentRuntime::default(),"main","s",
        "term",&endpoint,&turns,false,port().0).await.unwrap();
    assert!(reply.activities.is_empty());
    assert_eq!(requests.join().unwrap().len(), 1);
}

#[tokio::test]
async fn ollama_reuses_completed_web_guides_without_replaying_their_full_text() {
    let f = Fixture::new();
    let (endpoint, requests) = server(vec![
        tool("read_prompt_document", json!({"item":"analysis"})),
        tool("read_tool_catalog",json!({"branch":"web"})),
        read_execution_journal(),
        tool("read_tool_guide",json!({"branch":"web","tool":"web_fetch"})),
        tool("web_fetch",json!({"url":"http://example.invalid/"})),
        read_execution_journal(),
        finished(), finished(),
    ]);
    let (publish, mut updates) = port();
    let answer = run(&f.store,&PermissionGate::default(),&AgentRuntime::default(),
        "main","s","short-history",&endpoint,&messages(),false,publish).await;
    assert_eq!(answer.err().unwrap().code, "web_research_unverified");
    let wire = requests.join().unwrap();
    let mut log = Vec::new();
    while let Ok(items) = updates.try_recv() { log = items; }
    for (i, name) in [(1, "read_prompt_document"), (4, "read_tool_guide")] {
        let full = result(&wire[i]);
        assert_eq!(full, serde_json::from_str::<Value>(&log[i-1].output).unwrap());
        assert!(full["document"]["content"].is_string());
        if i == 4 { continue; }
        let previous = wire[i+2]["messages"].as_array().unwrap().iter()
            .find(|m| m["tool_name"] == name).unwrap();
        let data: Value = serde_json::from_str(previous["content"].as_str().unwrap()).unwrap();
        assert_eq!(data["document"]["name"],full["document"]["name"]);
        assert!(data["document"].get("content").is_none());
    }
    assert!(wire[5].to_string().contains("URL_BLOCKED"));
    assert!(!wire[6].to_string().contains("<tool_guide"));
    assert!(result(&wire[6])["memory"]["actions"].to_string().contains("URL_BLOCKED"));
}

#[tokio::test]
async fn colab_new_lookup_recovers_after_each_guide_without_reusing_prior_instructions() {
    use crate::services::colab_mcp::{ColabMcp, MODELS};
    let f = Fixture::new();
    let (colab, wire) = ColabMcp::test_connection(vec![
        r#"<tool_call>{"name":"read_prompt_document","arguments":{"item":"analysis"}}</tool_call>"#,
        "Early draft",
        r#"<tool_call>{"name":"read_tool_catalog","arguments":{"branch":"web","verification":"independent"}}</tool_call>"#,
        r#"<tool_call>{"name":"read_execution_memory","arguments":{}}</tool_call>"#,
        "Early draft",
        r#"<tool_call>{"name":"read_tool_guide","arguments":{"branch":"web","tool":"web_search"}}</tool_call>"#,
        "Early draft",
        "Still no source",
    ]);
    let (send, received) = std::sync::mpsc::channel();
    let request = [ChatTurn {role:"user".into(), content:DOMESTIC_NEWS_QUESTION.into(), code_mode:true}];
    let reply = run(&f.store, &PermissionGate::default(), &AgentRuntime::default(), "main", "s",
        "colab-stages", super::AgentModel::Colab(&colab,0,MODELS[0],None), &request, true,
        Arc::new(move |update| match update {
            AgentUpdate::StepStarted(step) => send.send(step).unwrap(),
            AgentUpdate::Text(delta) => assert!(delta.content.is_empty()),
            _ => {}
        })).await;
    assert_eq!(reply.err().unwrap().code, "web_research_unverified");
    let sent = wire.await.unwrap();
    let steps: Vec<_> = received.try_iter().collect();
    assert_eq!(sent.len(), 8);
    assert_eq!(sent.len(), steps.len());
    let system = |n:usize| sent[n]["messages"][0]["content"].as_str().unwrap();
    for (i, stage) in [(2,"route"),(5,"choose_guide"),(7,"web_search")] {
        let meta = steps[i].web_retry.as_ref().unwrap();
        assert_eq!(meta["stage"], stage);
        assert_eq!(meta["attempt"], 1);
        assert_eq!(meta["totalAttempt"], i/2);
        assert!(system(i).ends_with(steps[i].web_reminder.as_ref().unwrap().instruction()));
        assert!(!system(i).contains("verify an earlier web claim"));
        assert_eq!(sent[i]["traceDelivery"], true);
        assert_eq!(system(i-1), system(0).strip_suffix(super::runner::LATEST_REQUEST_ROUTING).unwrap());
    }
    assert!(system(7).contains("Call web_search now"));
    assert!(sent[7]["tools"].as_array().unwrap().iter().any(|t|t["function"]["name"]=="web_search"));
    let accepted: Value = serde_json::from_str(sent[4]["messages"].as_array().unwrap().last().unwrap()["content"].as_str().unwrap()).unwrap();
    assert!(accepted.get("verification").is_none());
    assert!(accepted["memory"]["actions"].as_array().unwrap().iter().any(|row| row["tool"] == "read_tool_catalog"));
}

#[tokio::test]
async fn web_skill_is_a_model_lookup_and_never_counts_as_evidence() {
    let f = Fixture::new();
    let (endpoint, requests) = server(vec![
        tool("read_prompt_document", json!({"item":"analysis"})),
        tool("read_tool_catalog", json!({"branch":"web"})),
        read_execution_journal(),
        tool("read_skill", json!({"skill":"web-research"})),
        tool("read_skill", json!({"skill":"web-research","section":"examples"})),
        tool("read_tool_guide", json!({"branch":"web","tool":"web_fetch"})),
        finished(), finished(),
    ]);
    let reply = run(&f.store, &PermissionGate::default(), &AgentRuntime::default(),
        "main", "s", "skill-route", &endpoint, &messages(), false, Arc::new(|_| {})).await;
    assert_eq!(reply.err().unwrap().code, "web_research_unverified");
    let wire = requests.join().unwrap();
    for request in &wire[..2] {
        assert!(!offered(request,"read_skill"));
        assert!(!request.to_string().contains("<skill_catalog"));
    }
    assert!(offered(&wire[3],"read_skill") && offered(&wire[3],"read_tool_guide"));
    assert_eq!(result(&wire[4])["code"], "INVALID_ARGUMENT");
    assert_eq!(result(&wire[4])["invalid_fields"], json!(["section"]));
    assert!(result(&wire[4]).get("document").is_none());
    assert_eq!(result(&wire[5])["document"]["name"], "examples.md");
    assert_eq!(result(&wire[5])["webProgress"]["skill"], "web-research");
    assert_eq!(result(&wire[6])["webProgress"]["sections"], json!(["examples"]));
    assert_eq!(result(&wire[6])["webProgress"]["readUrls"], json!([]));
    assert!(!offered(&wire[5],"web_fetch") && offered(&wire[6],"web_fetch"));
}

#[tokio::test]
async fn web_skill_is_not_automatically_selected_from_user_text() {
    let f = Fixture::new();
    let (endpoint, requests) = server(vec![finished()]);
    let turns = [ChatTurn {role:"user".into(), code_mode:false,
        content:"Dịch cụm từ “tin tức sáng nay” sang tiếng Anh".into()}];
    let answer = run(&f.store, &PermissionGate::default(), &AgentRuntime::default(),
        "main", "s", "no-skill", &endpoint, &turns, false, Arc::new(|_| {})).await.unwrap();
    assert!(answer.activities.is_empty());
    assert_eq!(requests.join().unwrap().len(), 1);
}

// Scope simulated web responses to the requesting test. All other tests use the real transport.
type WebFixtures = std::collections::HashMap<String, Result<(Value, String), &'static str>>;

tokio::task_local! {
    pub(super) static WEB_FIXTURES: WebFixtures;
}

fn execution_memory_pages() -> WebFixtures {
    let a = "https://example.org/ignore";
    let b = "https://example.org/report";
    let c = "https://example.org/other";
    [
        ("topics".into(),Ok((json!({"status":"succeeded","query":"topics","results":[
            {"title":"Unrelated","url":a,"snippet":"discarded snippet"},
            {"title":"Report","url":b,"snippet":"important"}
        ]}), format!("Unrelated\n{a}\n\nReport\n{b}")))),
        (b.into(),Ok((json!({"status":"succeeded","title":"Report","url":b,"text":"first actual evidence","truncated":false}),format!("Report\n{b}")))),
        (c.into(),Ok((json!({"status":"succeeded","title":"Other","url":c,"text":"second actual evidence","truncated":false}),format!("Other\n{c}"))))
    ].into()
}

#[tokio::test]
async fn ollama_web_retry_passes_duplicate_errors_to_the_model_without_stopping() {
    let failed = "https://example.org/ignore";
    let good = "https://example.org/report";
    for can_read_alternative in [false, true] {
        let f = Fixture::new();
        let mut replies = vec![
            tool("read_prompt_document", json!({"item":"analysis"})),
            tool("write_execution_note", json!({"expected_output":"Summary with a source",
                "next_action":{"tool":"read_tool_catalog","purpose":"Find a source","arguments":{"branch":"web"}}})),
            tool("read_tool_catalog", json!({"branch":"web"})),
            tool("read_tool_guide", json!({"branch":"web","tool":"web_search"})),
            tool("web_search", json!({"query":"topics"})),
            json!({"message":{"role":"assistant","thinking":"Find a suitable article."},"done":true,"done_reason":"stop"}),
            tool("read_tool_guide", json!({"branch":"web","tool":"web_fetch"})),
            tool("web_fetch", json!({"url":failed,"focus":"publication date"})),
            tool("web_fetch", json!({"url":format!("{failed}#content"),"focus":"other details"})),
        ];
        replies.push(tool("web_fetch", json!({"url":failed})));
        if can_read_alternative {
            replies.push(tool("web_fetch", json!({"url":good})));
            replies.push(tool("write_execution_note", json!({"expected_output":"Summary with a source",
                "progress":"Read report","next_action":{"tool":"answer","purpose":"Cite the report"}})));
            replies.push(json!({"message":{"role":"assistant",
                "content":"[Report](https://example.org/report)"},"done":true}));
        } else {
            replies.push(json!({"message":{"role":"assistant",
                "content":"I could not verify this from a readable source."},"done":true}));
        }
        let (mut endpoint, requests) = server(replies);
        endpoint.supports_thinking = true;
        let mut pages = execution_memory_pages();
        pages.insert(failed.into(), Err("The page does not contain readable text."));
        let answer = WEB_FIXTURES.scope(
            pages, run(&f.store, &PermissionGate::default(), &AgentRuntime::default(),
                "main", "s", "web-loop", &endpoint, &messages(), true, port().0),
        ).await;
        let mut wire = requests.join().unwrap();
        wire.remove(1);
        assert_eq!(wire[4]["think"], true);
        assert!(wire[5..=8].iter().all(|step| step["think"] == false));
        let first_error = result(&wire[7]);
        assert_eq!(first_error["code"], "PAGE_UNREADABLE");
        assert_eq!(first_error["repeatSkipped"], false);
        assert!(first_error["nextAction"].as_str().unwrap().contains("different relevant article"));
        assert_eq!(result(&wire[8])["repeatSkipped"], true);
        let repeated_error = result(&wire[9]);
        assert_eq!(repeated_error["repeatSkipped"], true);
        assert_eq!(repeated_error["code"], "PAGE_UNREADABLE");
        assert!(repeated_error["nextAction"].as_str().unwrap().contains("what remains unverified"));
        let answer = answer.unwrap();
        let skipped: Vec<_> = answer.activities.iter().filter_map(|item|
            item.preview.execution_action.as_ref()).filter(|item| item["execution"] == "skipped").collect();
        assert_eq!(skipped.len(), 2);
        assert!(skipped.iter().all(|item| item.get("started_at").is_none()));
        if can_read_alternative {
            assert_eq!(wire[10]["think"], false);
            assert!(answer.content.contains(good));
        } else {
            assert_eq!(wire.len(), 10);
            assert_eq!(answer.content, "I could not verify this from a readable source.");
        }
    }
}

#[tokio::test]
async fn execution_journal_reports_overlapping_web_calls_in_both_modes() {
    let first = "https://example.org/report";
    let second = "https://example.org/other";
    for (code_mode, mode) in [(false, "standard"), (true, "code")] {
        let fixture = Fixture::new();
        let (endpoint, requests) = server(vec![
            tool("read_prompt_document", json!({"item":"analysis"})),
            tool("read_tool_catalog", json!({"branch":"web"})),
            tool("read_tool_guide", json!({"branch":"web","tool":"web_fetch"})),
            json!({"message":{"role":"assistant","tool_calls":[
                {"function":{"name":"web_fetch","arguments":{"url":first}}},
                {"function":{"name":"web_fetch","arguments":{"url":second}}}
            ]},"done":true}),
            tool("web_fetch", json!({"url":first})),
            tool("read_execution_memory", json!({"level":1})),
            json!({"message":{"role":"assistant","content":"[Report](https://example.org/report)"},"done":true}),
        ]);
        let turns = [ChatTurn { role:"user".into(), content:"Compare two reports".into(), code_mode }];
        let reply = WEB_FIXTURES.scope(execution_memory_pages(), run(
            &fixture.store, &PermissionGate::default(), &AgentRuntime::default(), "main", "s",
            "parallel-journal", &endpoint, &turns, false, port().0,
        )).await.unwrap();
        let wire = requests.join().unwrap();
        assert_eq!(wire.len(), 7);
        let data = result(&wire[6]);
        let headings = data["memory"]["headings"].as_array().unwrap();
        let read: Vec<_> = headings.iter().filter(|row| row["tool"] == "web_fetch").collect();
        assert_eq!(read.len(), 3);
        assert!(headings.iter().all(|row| row["mode"] == mode));
        assert_eq!(headings[0]["execution"], "sequential");
        assert!(headings[0]["started_at"].is_string());
        assert_eq!(read[0]["execution"], "parallel");
        assert_eq!(read[1]["execution"], "parallel");
        assert_eq!(read[0]["batch_id"], read[1]["batch_id"]);
        assert_ne!(read[1]["batch_id"], read[2]["batch_id"]);
        assert_eq!(read[2]["execution"], "sequential");
        assert!(read[0]["started_at"].as_str().unwrap() < read[1]["finished_at"].as_str().unwrap());
        assert!(read[1]["started_at"].as_str().unwrap() < read[0]["finished_at"].as_str().unwrap());
        assert!(read[2]["started_at"].as_str().unwrap() >= read[0]["finished_at"].as_str().unwrap());
        assert_eq!(reply.activities.iter().filter(|item| item.preview.name == "web_fetch").count(), 3);
    }
}

#[tokio::test]
async fn thinking_ollama_requests_notes_before_catalog_and_after_reading() {
    let f = Fixture::new();
    let plan = json!({
        "expected_output":"Tin nổi bật hôm nay, có đường dẫn.",
        "next_action":{"tool":"read_tool_catalog","purpose":"Mở danh mục web","arguments":{"branch":"web"}}
    });
    let update = json!({
        "expected_output":plan["expected_output"],
        "progress":"Đã đọc báo cáo và có dữ kiện liên quan.",
        "next_action":{"tool":"answer","purpose":"Trả lời kèm nguồn"}
    });
    let greeting = "Chào bạn!";
    let hello = ChatTurn { role:"user".into(), content:"Chào bạn".into(), code_mode:false };
    let news = "Hôm nay Việt Nam có tin tức gì nổi bật không?";
    let (mut endpoint, requests) = server(vec![
        json!({"message":{"role":"assistant","content":greeting},"done":true}),
        tool("read_prompt_document", json!({"item":"analysis"})),
        tool("write_execution_note", plan.clone()),
        tool("read_tool_catalog", json!({"branch":"web"})),
        tool("read_tool_guide", json!({"branch":"web","tool":"web_fetch"})),
        tool("web_fetch", json!({"url":"https://example.org/report"})),
        tool("write_execution_note", json!({"expected_output":"Short but invalid"})),
        tool("write_execution_note", update.clone()),
        json!({"message":{"role":"assistant","content":""},"done":true,"done_reason":"stop"}),
        json!({"message":{"role":"assistant","content":"Evidence from the [report](https://example.org/report)."},"done":true}),
    ]);
    endpoint.model_id = "custom-local-model".into();
    endpoint.supports_thinking = true;
    let gate = PermissionGate::default();
    let runtime = AgentRuntime::default();
    let direct = run(&f.store, &gate, &runtime, "main", "s", "qwen-hello", &endpoint,
        std::slice::from_ref(&hello), true, port().0).await.unwrap();
    assert_eq!(direct.content, greeting);
    assert!(direct.activities.is_empty());
    let turns = [hello, ChatTurn { role:"assistant".into(), content:direct.content, code_mode:false },
        ChatTurn { role:"user".into(), content:news.into(), code_mode:false }];
    let reply = WEB_FIXTURES.scope(execution_memory_pages(), run(
        &f.store, &gate, &runtime, "main", "s",
        "qwen-note-checkpoints", &endpoint, &turns, true, port().0,
    )).await.unwrap();
    let requests = requests.join().unwrap();
    let wire = &requests[1..];
    assert_eq!(requests[0]["think"], true);
    assert_eq!(requests[1]["think"], false);
    for request in &requests[..2] {
        assert!(offered(request, "read_prompt_document"));
        assert!(!offered(request, "read_tool_catalog"));
        assert!(request["messages"][0]["content"].as_str().unwrap().contains("Route the latest user message."));
    }
    assert_eq!(wire[0]["messages"][2]["content"], greeting);
    assert_eq!(wire[0]["messages"].as_array().unwrap().last().unwrap()["content"], news);
    for index in [1, 5, 6] {
        assert_eq!(wire[index]["think"], false);
        assert!(offered(&wire[index], "write_execution_note"));
        assert!(!offered(&wire[index], "read_tool_catalog"));
        assert!(!offered(&wire[index], "web_fetch"));
    }
    assert_eq!(wire[2]["think"], true);
    assert!(offered(&wire[2], "read_tool_catalog"));
    assert_eq!(result(&wire[2])["note"], plan);
    for request in &wire[7..=8] {
        assert_eq!(request["think"], false);
        assert!(request.get("tools").is_none());
        let messages = request["messages"].as_array().unwrap();
        assert_eq!(messages.len(), 2);
        let body = messages[1]["content"].as_str().unwrap();
        let data: Value = serde_json::from_str(body.split_once('\n').unwrap().1).unwrap();
        assert_eq!(data["request"], news);
        assert_eq!(data["sources"][0]["url"], "https://example.org/report");
        assert!(!data["sources"][0]["excerpt"].as_str().unwrap().is_empty());
    }
    assert_eq!(wire[7]["messages"][1], wire[8]["messages"][1]);
    assert!(wire[8]["messages"][0]["content"].as_str().unwrap().contains("Retry 1/3"));
    assert!(reply.activities.iter().filter(|item| item.preview.name == "model_diagnostic"
        && item.status == "error").any(|item| item.preview.query.as_deref().is_some_and(|q|
        q.contains("web_cite") && q.contains("No non-empty content"))));
    let actions = reply.activities.iter().filter(|item| item.status == "succeeded"
        && item.preview.name != "model_diagnostic").map(|item| item.preview.name.as_str()).collect::<Vec<_>>();
    assert_eq!(actions, ["read_prompt_document", "write_execution_note", "read_tool_catalog",
        "read_tool_guide", "web_fetch", "write_execution_note"]);
    assert!(reply.content.contains("https://example.org/report"));
}

#[tokio::test]
async fn work_note_precedes_catalog_and_carries_forward_with_tool_results() {
    let f = Fixture::new();
    let note = json!({
        "expected_output":"Summary of today's news with sources",
        "next_action":{"tool":"read_tool_catalog","purpose":"List web tools","arguments":{"branch":"web"}}
    });
    let updated = json!({
        "expected_output":note["expected_output"],
        "progress":"Found the report URL",
        "next_action":{"tool":"web_fetch","purpose":"Read the report","arguments":{"url":"https://example.org/report"}}
    });
    let mut batch = tool("write_execution_note", note.clone());
    batch["message"]["tool_calls"].as_array_mut().unwrap().push(
        json!({"function":{"name":"read_tool_catalog","arguments":{"branch":"web"}}})
    );
    let (endpoint, requests) = server(vec![
        tool("read_prompt_document", json!({"item":"analysis"})),
        batch,
        tool("read_tool_guide", json!({"branch":"web","tool":"web_search"})),
        tool("web_search", json!({"query":"topics"})),
        tool("write_execution_note", updated.clone()),
        tool("write_execution_note", updated.clone()),
        tool("read_execution_memory", json!({"level":1})),
        tool("read_tool_guide", json!({"branch":"web","tool":"web_fetch"})),
        tool("web_fetch", json!({"url":"https://example.org/report"})),
        json!({"message":{"role":"assistant","content":"Evidence from the [report](https://example.org/report)."},"done":true}),
    ]);
    let reply = WEB_FIXTURES.scope(execution_memory_pages(), run(
        &f.store, &PermissionGate::default(), &AgentRuntime::default(), "main", "s",
        "work-note-test", &endpoint, &messages(), false, port().0,
    )).await.unwrap();
    let wire = requests.join().unwrap();
    assert!(!offered(&wire[0], "write_execution_note"));
    assert!(offered(&wire[1], "write_execution_note"));
    assert_eq!(result(&wire[6])["status"], "already_recorded");
    let memory = &result(&wire[7])["memory"];
    assert_eq!(memory["latest_note"], updated);
    let headings = memory["headings"].as_array().unwrap();
    assert_eq!(headings[1]["tool"], "write_execution_note");
    assert_eq!(headings[2]["tool"], "read_tool_catalog");
    assert_eq!(headings[4]["tool"], "web_search");
    assert_eq!(headings[5]["target"], "web_fetch");
    let notes = reply.activities.iter()
        .filter_map(|item| item.preview.execution_action.as_ref())
        .filter(|item| item["tool"] == "write_execution_note").collect::<Vec<_>>();
    assert_eq!(notes.len(), 2);
    assert_eq!(notes[0]["result"]["note"], note);
    assert_eq!(notes[1]["result"]["note"], updated);
    assert!(reply.content.contains("https://example.org/report"));
}

#[tokio::test]
async fn model_reads_backend_execution_journal_between_search_and_fetch() {
    let f = Fixture::new();
    let url = "https://example.org/report";
    let (endpoint, requests) = server(vec![
        tool("read_prompt_document", json!({"item":"analysis"})),
        tool("read_tool_catalog", json!({"branch":"web"})),
        tool("read_tool_guide", json!({"branch":"web","tool":"web_search"})),
        tool("web_search", json!({"query":"topics"})),
        tool("read_execution_memory", json!({"level":1})),
        tool("read_tool_guide", json!({"branch":"web","tool":"web_fetch"})),
        tool("web_fetch", json!({"url":url})),
        read_execution_journal(),
        json!({"message":{"role":"assistant","content":"Evidence from the [report](https://example.org/report)."},"done":true}),
    ]);
    let reply = WEB_FIXTURES.scope(
        execution_memory_pages(),
        run(&f.store, &PermissionGate::default(), &AgentRuntime::default(), "main", "s",
            "journal-test", &endpoint, &messages(), false, port().0),
    ).await.unwrap();
    let wire = requests.join().unwrap();
    assert!(offered(&wire[0], "read_execution_memory"));
    assert!(wire.iter().all(|item| !offered(item, "update_memory")));
    let discovery = result(&wire[5]);
    let headings = discovery["memory"]["headings"].as_array().unwrap();
    let search = headings.last().unwrap();
    let id = search["action_id"].as_str().unwrap();
    assert_eq!(search["tool"], "web_search");
    assert_eq!(search["target"], "topics");
    assert_eq!(search["mode"], "standard");
    assert!(search.get("result").is_none());
    assert!(search["finished_at"].as_str().unwrap().ends_with('Z'));
    let recorded = reply.activities.iter().find(|item| item.id == id).unwrap();
    assert_eq!(recorded.preview.execution_action.as_ref().unwrap()["result"]["sources"][1]["url"], url);
    let reading = result(&wire[8]);
    let entries = reading["memory"]["actions"].as_array().unwrap();
    let fetch = entries.last().unwrap();
    assert_eq!(fetch["tool"], "web_fetch");
    assert_eq!(fetch["status"], "succeeded");
    assert_eq!(fetch["result"]["url"], url);
    assert!(entries.iter().all(|entry| entry["tool"] != "read_execution_memory"));
    assert!(reply.activities.iter().any(|item| item.preview.execution_action.as_ref() == Some(fetch)));
    assert!(reply.content.contains(url));
}

#[test]
fn working_card_does_not_enter_a_new_question() {
    let data = json!({"messages":[
        {"role":"user","content":"first"},
        {"role":"assistant","content":"earlier answer","activities":[
            {"preview":{"name":"web_search","query":"stale topic"},"status":"succeeded","output":"old result"},
            {"preview":{"name":"update_memory","query":"stale card input"},"output":"stale card body","status":"succeeded"}]},
        {"role":"user","content":"new question"}]});
    let history = crate::services::models::chat_history::messages(&data).unwrap();
    assert_eq!(history[1].content, "earlier answer");
}

#[tokio::test]
async fn verification_uses_prior_claim_and_new_execution_evidence_only() {
    let f = Fixture::new();
    let previous = "Old claim, value 42. [Old article](https://example.org/report)";
    f.store
        .save_session(
            json!({"id":"s","revision":2,"approvalMode":"ask","folderId":"p",
        "messages":[{"id":"u1","role":"user","content":"question"},
            {"id":"a1","role":"assistant","content":previous},
            {"id":"u2","role":"user","content":"xác nhận lại"}]}),
        )
        .unwrap();
    let history = [
        ChatTurn {
            role: "user".into(),
            content: "question".into(),
            code_mode: false,
        },
        ChatTurn {
            role: "assistant".into(),
            content: format!(
                "{previous}\n\n[Recorded tool activity from an earlier response.]\nstale activity"
            ),
            code_mode: false,
        },
        ChatTurn {
            role: "user".into(),
            content: "xác nhận lại".into(),
            code_mode: false,
        },
    ];
    let (endpoint, requests) = server(vec![
        tool("read_prompt_document", json!({"item":"analysis"})),
        tool(
            "read_tool_catalog",
            json!({"branch":"web","verification":"recheck"}),
        ),
        read_execution_journal(),
        tool(
            "read_tool_guide",
            json!({"branch":"web","tool":"web_fetch"}),
        ),
        tool("web_fetch", json!({"url":"https://example.org/report"})),
        tool("web_search", json!({"query":"unavailable additional report"})),
        read_execution_journal(),
        json!({"message":{"role":"assistant","content":"Updated [1](https://example.org/report)"},"done":true}),
    ]);
    let reply = WEB_FIXTURES
        .scope(
            execution_memory_pages(),
            run(
                &f.store,
                &PermissionGate::default(),
                &AgentRuntime::default(),
                "main",
                "s",
                "check-again",
                &endpoint,
                &history,
                false,
                port().0,
            ),
        )
        .await
        .unwrap();
    let wire = requests.join().unwrap();
    assert_eq!(result(&wire[2])["verification"], "recheck");
    assert!(wire[7].to_string().contains("Old claim, value 42"));
    assert!(wire[7].to_string().contains("first actual evidence"));
    assert!(!result(&wire[7])["memory"].to_string().contains("stale activity"));
    let failed = result(&wire[6]);
    assert!(matches!(failed["status"].as_str(), Some("error" | "blocked")), "{failed}");
    let receipt = result(&wire[7]);
    let actions = receipt["memory"]["actions"].as_array().unwrap();
    assert!(actions.iter().any(|action| action["tool"] == "web_search" &&
        matches!(action["status"].as_str(), Some("error" | "blocked"))));
    assert_eq!(
        reply
            .activities
            .iter()
            .filter(|a| a.preview.name == "web_fetch")
            .count(),
        1
    );
}

#[tokio::test]
async fn history_store_sends_only_the_current_turn_until_the_agent_requests_a_card() {
    use crate::services::models::chat_compaction;

    let fixture = Fixture::new();
    fixture.store.save_session(json!({"id":"s","revision":2,"approvalMode":"ask","messages":[
        {"id":"old","role":"user","content":"Check the project build","createdAt":1797750860000_i64},
        {"id":"reply","role":"assistant","content":"Previous final response","thinking":"PRIVATE",
         "activities":[
            {"id":"saved","preview":{"name":"save_memory"},"status":"succeeded","output":"{\"title\":\"Earlier build check\"}"},
            {"id":"other","preview":{"name":"read_file","path":"untouched.rs"},"output":"OTHER_FILE_BODY","status":"succeeded"},
            {"id":"test","preview":{"name":"run_command","command":"cargo test","startedAt":1797750861000_i64},
             "status":"succeeded","output":"12 TESTS PASSED","exitCode":0}
         ]},
        {"id":"legacy","role":"user","content":"Inspect the web server"},
        {"id":"legacy-reply","role":"assistant","content":"The proxy is listening."},
        {"id":"interrupted","role":"user","content":"Interrupted request"},
        {"id":"interrupted-reply","role":"assistant","interrupted":true,"content":"Partial response"},
        {"id":"new","role":"user","content":"Which test did we run?"}
    ]})).unwrap();
    let (endpoint, requests) = server(vec![
        tool("search_memory", json!({})),
        tool("read_memory", json!({"card_id":"old"})),
        tool("read_memory", json!({"card_id":"old","section_id":"executions"})),
        tool("read_memory", json!({"card_id":"old","section_id":"executions","item_id":"test"})),
        tool("save_memory", json!({"title":"Recall the build test"})),
        json!({"message":{"role":"assistant","content":"We ran cargo test."},"done":true}),
    ]);

    let traditional = chat_compaction::prepare(&fixture.store, "s", &endpoint, None).await.unwrap();
    assert!(!traditional.history_store);
    assert_eq!(traditional.turns[1].role, "assistant");
    fixture.store.save_state(json!({"settings":{"historyMemoryMode":"store"}})).unwrap();
    let store = chat_compaction::prepare(&fixture.store, "s", &endpoint, None).await.unwrap();
    assert!(store.history_store);
    assert_eq!(store.turns.len(), 1);

    let reply = super::run_chat(
        &fixture.store, &PermissionGate::default(), &AgentRuntime::default(),
        "main", "s", "history-test", &endpoint, &store.turns, false,
        port().0, store.history_store, None, None, None,
    ).await.unwrap();
    let wire = requests.join().unwrap();
    assert!(offered(&wire[0], "search_memory"));
    assert!(!wire[0].to_string().contains("Check the project build"));
    assert!(wire[1].to_string().contains("Earlier build check"));
    let list = result(&wire[1]);
    assert_eq!(list["cards"][0]["card_id"], "legacy");
    assert_eq!(list["cards"][0]["title"], "Inspect the web server");
    assert_eq!(list["cards"][1]["card_id"], "old");
    assert_eq!(list["cards"].as_array().unwrap().len(), 2);
    assert!(!wire[1].to_string().contains("12 TESTS PASSED"));
    assert!(!wire[2].to_string().contains("cargo test"));
    assert!(wire[3].to_string().contains("cargo test"));
    assert!(!wire[3].to_string().contains("12 TESTS PASSED"));
    assert!(wire[4].to_string().contains("12 TESTS PASSED"));
    assert!(wire.iter().all(|body| !body.to_string().contains("PRIVATE") && !body.to_string().contains("OTHER_FILE_BODY")));
    assert_eq!(reply.content, "We ran cargo test.");
    assert!(reply.activities.iter().any(|item| item.preview.name == "save_memory"
        && item.status == "succeeded" && item.output.contains("Recall the build test")));
}

#[tokio::test]
async fn ssh_reads_are_scoped_to_the_session_pinned_in_the_chat_lease() {
    use crate::services::{models::chat_runtime::ChatRuntime, terminal::Terminals};
    let fixture = Fixture::new();
    let terminals = Terminals::default();
    let first = terminals.authenticated_fixture("Máy A & <test>");
    let second = terminals.authenticated_fixture("Máy B");
    let (endpoint, requests) = server(vec![
        tool("check_environment", json!({})),
        tool("list_ssh_files", json!({"path":"."})),
        tool("read_ssh_file", json!({"path":"excerpt.txt"})),
        finished(),
    ]);
    let leases = ChatRuntime::default();
    leases.begin("main", "s", "read-a", endpoint.clone(), false, Some(first.clone())).unwrap();
    leases.begin("main", "another-chat", "read-b", endpoint.clone(), false, Some(second.clone())).unwrap();
    let (_, _, _cancel, pinned) = leases.take("main", "s", "read-a").unwrap();
    assert!(Arc::ptr_eq(pinned.as_ref().unwrap(), &first));
    let (_, _, _other_cancel, other) = leases.take("main", "another-chat", "read-b").unwrap();
    assert!(Arc::ptr_eq(other.as_ref().unwrap(), &second));

    let turns = [
        ChatTurn { role: "user".into(), content: "Liệt kê thư mục".into(), code_mode: false },
        ChatTurn { role: "assistant".into(), content: "Tôi đã liệt kê thư mục gốc.".into(), code_mode: false },
        ChatTurn { role: "user".into(), content: "Tôi cần đọc tệp trên máy SSH".into(), code_mode: false },
    ];
    let reply = super::ssh_read::TEST_SFTP.scope(
        |id, name, path| json!({"status":"succeeded","fixture_id":id,"operation":name,"path":path}),
        super::run_chat(&fixture.store, &PermissionGate::default(), &AgentRuntime::default(),
            "main", "s", "read-a", &endpoint, &turns, false, port().0, false, None, None, pinned),
    ).await.unwrap();
    let wire = requests.join().unwrap();
    let environment = reply.prompt_documents.iter().find(|doc| doc.path == "runtime_environment").unwrap();
    assert!(environment.output.contains("<ssh_server>Máy A &amp; &lt;test&gt;</ssh_server>"));
    assert!(environment.output.contains("<ssh_access>read_only</ssh_access>"));
    assert!(!environment.output.contains("<ssh_inspection>"));
    assert!(environment.output.contains("<project_selected>false</project_selected>"));
    assert!(offered(&wire[0], "list_ssh_files") && offered(&wire[0], "read_ssh_file"));
    let routing = wire[0]["messages"][0]["content"].as_str().unwrap();
    assert!(routing.contains("Earlier checks do not establish the new scope"));
    assert!(routing.contains("asks for an explanation of observed results"));
    assert!(!offered(&wire[0], "edit_file") && !offered(&wire[0], "run_command")
        && !offered(&wire[0], "code_mode") && !offered(&wire[0], "run_ssh_command"));
    assert_eq!(result(&wire[1])["environment"]["ssh_status"], "connected");
    for (n, name) in [(2, "list_ssh_files"), (3, "read_ssh_file")] {
        assert_eq!(result(&wire[n])["fixture_id"], first.id);
        assert_eq!(result(&wire[n])["operation"], name);
    }
    assert!(reply.activities.iter().any(|item| item.preview.name == "read_ssh_file" && item.status == "succeeded"));
    terminals.close(&first.id, true).unwrap();
    let call = crate::services::agent_types::ToolCall { id: "after-close".into(), name: "read_ssh_file".into(), arguments: json!({"path":"excerpt.txt"}) };
    let closed = super::ssh_read::execute(Some(&first), &call).await;
    assert_eq!(closed["code"], "SSH_UNAVAILABLE");
    assert!(second.authenticated_ssh());
}

#[tokio::test]
async fn ssh_command_follows_all_three_approval_modes_on_the_pinned_session() {
    use crate::services::{permissions::policy_rows, terminal::Terminals};
    use std::sync::atomic::{AtomicUsize, Ordering};

    static EXECUTIONS: AtomicUsize = AtomicUsize::new(0);
    let terminals = Terminals::default();
    let ssh = terminals.authenticated_fixture("Máy A");
    let command = "printf result; printf diagnostic >&2; exit 7";
    let messages = [
        ChatTurn { role: "user".into(), content: "Earlier completed request.".into(), code_mode: true },
        ChatTurn { role: "assistant".into(), content: "Earlier completed result.".into(), code_mode: false },
        ChatTurn { role: "user".into(), content: "Máy chủ A có gì?".into(), code_mode: true },
        ChatTurn { role: "assistant".into(), content: "Cần kiểm tra Máy A.".into(), code_mode: false },
        ChatTurn { role: "user".into(), content: "Chạy lệnh trên Máy A.".into(), code_mode: true },
    ];
    let rows = serde_json::to_value(policy_rows()).unwrap();
    let ssh_policy = rows.as_array().unwrap().iter().find(|row| row["id"] == "sshCommand").unwrap();

    for (mode, approval) in [("ask", Some(false)), ("ask", Some(true)), ("assisted", Some(true)), ("full", None)] {
        let fixture = Fixture::new();
        let mut session = fixture.store.load_session("s").unwrap();
        session["revision"] = json!(2);
        session["approvalMode"] = json!(mode);
        fixture.store.save_session(session).unwrap();
        let gate = PermissionGate::default();
        let runtime = AgentRuntime::default();
        let executions_before = EXECUTIONS.load(Ordering::SeqCst);
        let mut responses = vec![
            tool("check_environment", json!({})),
            tool("run_ssh_command", json!({"command":command})),
        ];
        if approval.is_none() {
            responses.push(json!({
                "message":{"role":"assistant","thinking":"Unfinished synthesis","content":""},
                "done":true, "done_reason":"length"
            }));
        }
        responses.push(finished());
        let (mut endpoint, requests) = server(responses);
        endpoint.supports_thinking = true;
        let (publish, mut updates) = port();
        let (reply, ()) = tokio::time::timeout(Duration::from_secs(8), async {
            tokio::join!(
                super::ssh_exec::TEST_EXEC.scope(|session, command| {
                    EXECUTIONS.fetch_add(1, Ordering::SeqCst);
                    let mut child = std::process::Command::new("/bin/sh");
                    child.args(["-c", "printf '%s:' \"$1\"; exec /bin/sh -c \"$2\"", "test", session, command]);
                    child
                }, super::run_chat(&fixture.store, &gate, &runtime, "main", "s", "ssh-exec", &endpoint,
                    &messages, true, publish, false, None, None, Some(ssh.clone()))),
                async {
                    if let Some(approve) = approval {
                        let item = pending(&mut updates).await;
                        assert_eq!(EXECUTIONS.load(Ordering::SeqCst), executions_before);
                        assert_eq!(item.preview.command.as_deref(), Some(command));
                        assert!(item.preview.query.unwrap().contains("Máy A"));
                        runtime.respond(&fixture.store, &gate, "main", "s", "ssh-exec", &item.id, approve).unwrap();
                    }
                }
            )
        }).await.unwrap();
        let reply = reply.unwrap();
        let wire = requests.join().unwrap();
        assert!(offered(&wire[0], "run_ssh_command"));
        assert!(!offered(&wire[0], "run_command") && !offered(&wire[0], "edit_file"));
        let environment = reply.prompt_documents.iter().find(|doc| doc.path == "runtime_environment").unwrap();
        let (access, decision) = if approval.is_none() {
            let mut observed_running = false;
            while let Ok(items) = updates.try_recv() {
                assert!(!items.iter().any(|item| item.status == "pending"));
                observed_running |= items.iter().any(|item| item.preview.name == "run_ssh_command" && item.status == "running");
            }
            assert!(observed_running);
            ("command_allowed", "allow")
        } else {
            ("command_with_approval", "approvalRequired")
        };
        assert_eq!(ssh_policy[mode], decision);
        assert!(environment.output.contains(&format!("<ssh_access>{access}</ssh_access>")));
        assert_eq!(result(&wire[1])["environment"]["ssh_access"], access);
        assert!(environment.output.contains("<ssh_inspection>"));
        let after_ssh = wire[2]["messages"][0]["content"].as_str().unwrap();
        assert!(after_ssh.contains("quote the complete proxy_pass value verbatim"));
        assert!(after_ssh.contains("http://127.0.0.1:9001/api/"));
        assert_eq!(wire[2]["think"], true);
        assert_eq!(wire[2]["options"]["num_predict"], super::ssh_exec::THINKING_OUTPUT_LIMIT);
        assert!(wire[0]["messages"].to_string().contains("Earlier completed result."));
        assert!(!wire[2]["messages"].to_string().contains("Earlier completed result."));
        assert!(wire[2]["messages"].to_string().contains("Chạy lệnh trên Máy A."));
        if approval.is_none() {
            assert_eq!(wire[3]["think"], false);
            assert_eq!(wire[3]["options"]["num_predict"], crate::config::MODEL_CHAT_TOKENS);
            assert_eq!(result(&wire[2]), result(&wire[3]));
        }
        assert!(!wire[0]["messages"][0]["content"].as_str().unwrap().contains("quote the complete proxy_pass value verbatim"));
        assert!(wire[0]["messages"][0]["content"].as_str().unwrap().contains("trả lời bằng tiếng Việt"));
        assert!(wire[0]["messages"][0]["content"].as_str().unwrap().contains("docker ps --format"));
        if approval != Some(false) {
            assert_eq!(EXECUTIONS.load(Ordering::SeqCst), executions_before + 1);
            assert_eq!(result(&wire[2])["stdout"], format!("{}:result", ssh.id));
            assert_eq!(result(&wire[2])["stderr"], "diagnostic");
            assert_eq!(result(&wire[2])["exitCode"], 7);
            let activity = reply.activities.iter().find(|item| item.preview.name == "run_ssh_command").unwrap();
            assert_eq!(activity.exit_code, Some(7));
        } else {
            assert_eq!(EXECUTIONS.load(Ordering::SeqCst), executions_before);
            assert_eq!(result(&wire[2])["status"], "denied");
        }
    }
    terminals.close(&ssh.id, true).unwrap();
}
