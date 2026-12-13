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
