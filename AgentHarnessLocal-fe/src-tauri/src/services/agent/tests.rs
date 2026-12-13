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
    assert!(requests[0]["messages"][0]["content"]
        .as_str()
        .unwrap()
        .contains("Ask for approval"));
    assert_eq!(result(&requests[1])["status"], "succeeded");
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
    let command = "printf 'native box result'; printf changed > a.txt; exit 7";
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
    assert!(reply.activities[0].output.contains("native box result"));
    assert_eq!(fs::read_to_string(f.project.join("a.txt")).unwrap(), "old");
    let requests = server.join().unwrap();
    assert_eq!(result(&requests[1])["exitCode"], 7);
}
#[tokio::test]
async fn assisted_mode_writes_and_tests_automatically_but_asks_before_each_delete() {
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
    let messages = messages();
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
    assert!(requests[0]["messages"][0]["content"]
        .as_str()
        .unwrap()
        .contains("Approve for me"));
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
    assert!(requests[0]["messages"][0]["content"]
        .as_str()
        .unwrap()
        .contains("Full access"));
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
    let partial = ChatPartial {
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
    let messages = crate::services::models::chat_history::messages(&session).unwrap();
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
    assert!(requests[1..]
        .iter()
        .all(|request| request["think"] == false));
    assert_eq!(requests[0]["messages"], requests[1]["messages"]);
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
        "export const handleLogin = () => 'fixture ok';\n"
    );
    assert_eq!(reply.thinking.as_deref(), Some("I should list files."));
    assert_eq!(
        reply
            .activities
            .iter()
            .map(|item| item.preview.name.as_str())
            .collect::<Vec<_>>(),
        ["list_files", "search_files", "read_file"]
    );
    assert_eq!(reply.activities[0].preview.path.as_deref(), Some("."));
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
async fn project_analysis_reads_manifest_and_config_before_any_model_conclusion() {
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
    let (endpoint, server) = server(vec![finished()]);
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
    let sent = requests[0]["messages"].to_string();
    assert!(sent.contains("package.json") && sent.contains("vite.config.ts"));
    assert!(
        sent.contains("react") && sent.contains("base:") && !sent.contains("NOT_PART_OF_ANALYSIS")
    );
    assert_eq!(
        reply
            .activities
            .iter()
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
async fn project_analysis_with_no_successful_read_does_not_stream_or_return_a_guess() {
    let fixture = Fixture::new();
    let (endpoint, server) = server(vec![finished()]);
    let visible = Arc::new(std::sync::Mutex::new(String::new()));
    let captured = visible.clone();
    let publish: Publisher = Arc::new(move |update| {
        if let AgentUpdate::Text(chunk) = update {
            captured.lock().unwrap().push_str(&chunk.content);
        }
    });
    let messages = [ChatTurn {
        role: "user".into(),
        content: "What framework does this project use?".into(),
        code_mode: false,
    }];
    let error = run(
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
    .unwrap_err();
    assert_eq!(error.code, "project_analysis_unverified");
    assert!(visible.lock().unwrap().is_empty());
    server.join().unwrap();
}

#[tokio::test]
async fn project_analysis_keeps_verified_evidence_and_marks_an_unreadable_config() {
    let fixture = Fixture::new();
    fs::write(
        fixture.project.join("package.json"),
        r#"{"dependencies":{"react":"19"}}"#,
    )
    .unwrap();
    fs::write(fixture.project.join("vite.config.ts"), [0xff, 0]).unwrap();
    let (endpoint, server) = server(vec![]);
    let (publish, _) = port();
    let messages = [ChatTurn {
        role: "user".into(),
        content: "Dự án này dùng framework nào?".into(),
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
    assert!(reply.content.is_empty());
    let report = serde_json::to_value(reply.project_analysis.unwrap()).unwrap();
    assert_eq!(report["unverifiedFiles"], json!(["vite.config.ts"]));
    assert_eq!(report["dependencies"][0]["declared"], "19");
    assert!(server.join().unwrap().is_empty());
}

#[tokio::test]
#[ignore = "Set APEX_ANALYSIS_TEST_PROJECT to the local Harness-frontend folder"]
async fn project_evidence_matches_the_selected_harness_frontend_files() {
    let fixture = Fixture::new();
    let root = PathBuf::from(
        std::env::var_os("APEX_ANALYSIS_TEST_PROJECT").expect("Project path is required"),
    );
    fixture
        .store
        .save_project(json!({"id":"p","title":"Harness-frontend","rootPath":root}))
        .unwrap();
    let (endpoint, server) = server(vec![finished()]);
    let (publish, _) = port();
    let messages = [ChatTurn {
        role: "user".into(),
        content: "Phân tích dự án này dùng công nghệ gì và cách chạy.".into(),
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
    let report = serde_json::to_value(reply.project_analysis.unwrap()).unwrap();
    let observed = server.join().unwrap();
    assert_eq!(observed.len(), 1);
    for dependency in report["dependencies"].as_array().unwrap() {
        for field in ["declaredSource", "lockedSource"] {
            if let Some(citation) = dependency.get(field) {
                assert_source_line(&root, citation);
            }
        }
    }
    for section in ["scripts", "configurations"] {
        for finding in report[section].as_array().unwrap() {
            assert_source_line(&root, &finding["source"]);
        }
    }
    let lock = fs::read_to_string(root.join("package-lock.json")).unwrap();
    let package_lock: Value = serde_json::from_str(&lock).unwrap();
    for name in ["react", "react-router-dom", "typescript", "vite"] {
        let dependencies = report["dependencies"].as_array().unwrap();
        let fact = dependencies
            .iter()
            .find(|dependency| dependency["name"] == name)
            .unwrap();
        assert_eq!(
            fact["locked"],
            package_lock["packages"][format!("node_modules/{name}")]["version"]
        );
        println!(
            "{name}: declared {}, locked {}, sources {} / {}",
            fact["declared"],
            fact["locked"],
            fact["declaredSource"]["line"],
            fact["lockedSource"]["line"]
        );
    }
    println!(
        "Verified configuration sources: {}",
        report["configurations"]
    );
    println!("Unverified: {}", report["unverified"]);
    let user = observed[0]["messages"]
        .as_array()
        .unwrap()
        .iter()
        .find(|turn| turn["role"] == "user")
        .unwrap()["content"]
        .as_str()
        .unwrap();
    assert!(
        !user.contains(&lock) && !user.contains("\"integrity\""),
        "The raw lockfile and transitive entries must stay local"
    );
    assert!(user.contains("Verified point-in-time project evidence"));
}

fn assert_source_line(root: &std::path::Path, citation: &Value) {
    let path = citation["path"].as_str().unwrap();
    let line = citation["line"].as_u64().unwrap() as usize;
    let source = fs::read_to_string(root.join(path)).unwrap();
    assert_eq!(
        source.lines().nth(line - 1).unwrap().trim(),
        citation["anchor"]
    );
}

#[tokio::test]
async fn copy_file_model_receives_metadata_after_approval_and_no_content() {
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
    let messages = messages();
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
    assert!(requests[0]["tools"].as_array().unwrap().iter().any(|tool|
        tool["function"]["name"] == "copy_file" && tool["function"]["parameters"]["required"] == json!(["source","destination"])));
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
    let (endpoint, server) = server(vec![tool("code_mode", json!({"code":code})), finished()]);
    let (publish, _) = port();
    let reply = run(&f.store, &PermissionGate::default(), &AgentRuntime::default(), "main", "s", "code-test", &endpoint,
        &[ChatTurn{role:"user".into(),content:"Inspect a.txt".into(), code_mode: true}], false, publish).await.unwrap();
    assert_eq!(reply.activities[0].status, "succeeded", "{:?}", reply.activities[0].error);
    assert_eq!(reply.activities[0].preview.shell.as_deref(), Some("python"));
    assert!(!f.project.join("created").exists());
    let requests = server.join().unwrap();
    assert_eq!(requests.len(), 2);
    assert_eq!(requests[0]["tools"].as_array().unwrap().len(), 3);
    assert_eq!(requests[0]["tools"][0]["function"]["name"], "code_mode");
    assert_eq!(requests[0]["tools"][1]["function"]["name"], "write_file");
    assert_eq!(requests[0]["tools"][2]["function"]["name"], "create_directory");
    assert_eq!(result(&requests[1])["output"], "workspace is read-only\n");
    assert!(!requests[1].to_string().contains("SECRET_KEEP_OUT"));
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
    assert_eq!(requests[0]["tools"][0]["function"]["name"], "code_mode");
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
async fn code_mode_syntax_error_gives_model_a_short_retry_instruction() {
    let f = Fixture::new();
    let gate = PermissionGate::default();
    let runtime = AgentRuntime::default();
    let (endpoint, server) = server(vec![
        tool("code_mode", json!({"code": r#"write_file('index.html', '<p>private source marker</p>')\nprint('drafted')"#})),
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
    let diagnostic = first["error"].as_str().unwrap();
    assert!(diagnostic.contains("Python syntax error on line 1"), "{diagnostic}");
    assert!(diagnostic.contains("Retry code_mode"), "{diagnostic}");
    assert!(!diagnostic.contains("private source marker"));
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
    assert_eq!(reply.activities.len(), 1);
    assert_eq!(reply.activities[0].status, "error");
    assert!(!f.project.join("index.html").exists());
    let requests = server.join().unwrap();
    assert_eq!(result(&requests[1])["status"], "error");
    assert!(result(&requests[1])["error"].as_str().unwrap().contains("Read-only file system"));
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
    assert!(requests[0]["tools"].as_array().unwrap().iter().any(|tool|
        tool["function"]["name"] == "write_file" && tool["function"]["parameters"]["required"] == json!(["path","content"])));
    assert_eq!(requests[0]["think"], true);
    assert!(requests[1..].iter().all(|request| request["think"] == false));
    assert_eq!(requests[0]["tools"][1]["function"]["name"], "write_file");
    assert_eq!(requests[0]["tools"][2]["function"]["name"], "create_directory");
    assert_eq!(result(&requests[1])["status"], "succeeded");
    assert_eq!(result(&requests[2])["status"], "succeeded");
}
