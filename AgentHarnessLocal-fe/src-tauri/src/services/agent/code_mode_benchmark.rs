//! Opt-in live A/B entry point for scripts/benchmark-code-mode.mjs.
use super::{run, runtime::AgentRuntime};
use crate::{
    services::{
        models::{
            chat_types::{ChatEndpoint, ChatTurn},
            types::ConnectionConfig,
        },
        permissions::PermissionGate,
    },
    storage::Store,
};
use serde_json::{json, Value};
use std::{
    env, fs,
    path::PathBuf,
    sync::Arc,
    time::{Duration, Instant},
};

const ROUTE_FILE: &str = "src/config/routes.ts";
const MANIFEST_FILE: &str = "package.json";
const TASK: &str = "Tell me the exact ROUTES.accountDetail template, the encoder called by accountDetailPath, and the declared React range. Return only one JSON object with four string fields: source (only the route file path, no line number), template (the complete path), encoder (only the function name), and react (preserve the version prefix, such as ^).";

struct ScratchStore(PathBuf);

impl ScratchStore {
    fn new() -> Self {
        let path =
            env::temp_dir().join(format!("apex-code-mode-benchmark-{}", uuid::Uuid::new_v4()));
        fs::create_dir(&path).expect("create temporary benchmark store");
        Self(path)
    }
}

impl Drop for ScratchStore {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

#[tokio::test]
#[ignore = "uses a real Ollama provider and the explicitly selected local project"]
async fn live_code_mode_benchmark() {
    let root = PathBuf::from(env::var_os("APEX_BENCHMARK_PROJECT").expect("project path"));
    let model_id = env::var("APEX_BENCHMARK_MODEL").expect("Ollama model tag");
    let base_url = env::var("APEX_BENCHMARK_PROXY").expect("loopback benchmark proxy");
    let mode = env::var("APEX_BENCHMARK_MODE").expect("benchmark mode");
    let content = match mode.as_str() {
        "normal" => format!("First call read_file with path src/config/routes.ts. Then call read_file with path package.json. Use the native read_file tool for both reads. {TASK}"),
        "code" => format!("Inspect src/config/routes.ts lines 15 to 32 and package.json. Use one code_mode call with parallel and two short read_file calls. Print just the evidence lines. {TASK}"),
        _ => panic!("expected normal or code benchmark mode"),
    };
    let manifest: Value =
        serde_json::from_slice(&fs::read(root.join(MANIFEST_FILE)).expect("selected package.json"))
            .expect("valid package.json");
    let routes = fs::read_to_string(root.join(ROUTE_FILE)).expect("selected route file");
    assert!(routes.contains(r#"accountDetail: "/tai-khoan/:id""#));
    assert!(routes.contains(r#"accountDetailPath = (id: string) => ROUTES.accountDetail.replace(":id", encodeURIComponent(id))"#));
    let expected = json!({
        "react": manifest["dependencies"]["react"].as_str().expect("declared React version"),
        "source": ROUTE_FILE,
        "template": "/tai-khoan/:id",
        "encoder": "encodeURIComponent",
    });

    let scratch = ScratchStore::new();
    let store = Store::open(scratch.0.join("data")).expect("temporary app store");
    store
        .save_project(json!({"id":"p","title":"Benchmark project","rootPath":root}))
        .expect("save selected benchmark project");
    store
        .save_session(json!({"id":"s","revision":1,"approvalMode":"ask","folderId":"p","messages":[{"id":"u","role":"user","content":content,"codeMode":mode=="code"}]}))
        .expect("save benchmark session");
    let endpoint = ChatEndpoint {
        connection: ConnectionConfig {
            protocol: "ollama".into(),
            base_url,
            auth: "none".into(),
            api_key: String::new(),
        },
        model_id: model_id.clone(),
        model_name: model_id,
        supports_thinking: true,
    };
    let gate = PermissionGate::default();
    let runtime = AgentRuntime::default();
    let mutator = Arc::new(std::sync::atomic::AtomicBool::new(false));
    let updates = mutator.clone();
    let seen = std::sync::Mutex::new(std::collections::HashSet::new());
    let awaiting_approval = Arc::new(tokio::sync::Notify::new());
    let pending = awaiting_approval.clone();
    let messages = [ChatTurn {
        role: "user".into(),
        content,
        code_mode: mode == "code",
    }];
    let started = Instant::now();
    let result = tokio::time::timeout(
        Duration::from_secs(180),
        async { tokio::select! {
        reply = run(
            &store,
            &gate,
            &runtime,
            "benchmark",
            "s",
            "r",
            &endpoint,
                &messages,
            false,
            Arc::new(move |update| {
                match update {
                    super::AgentUpdate::WorkspaceChanged { .. } => updates.store(true, std::sync::atomic::Ordering::Relaxed),
                    super::AgentUpdate::Activities(items) => for item in items {
                        if seen.lock().unwrap().insert((item.id, item.status.clone())) {
                            let diagnostic = item.error.as_deref().map(|error| {
                                ["SyntaxError", "NameError", "TypeError", "KeyError", "IndexError", "FileNotFoundError", "output is too large", "timed out", "invalid", "size limit", "bwrap"]
                                    .into_iter().find(|label| error.contains(label)).unwrap_or("other")
                            }).unwrap_or("");
                            eprintln!("Benchmark tool {} {} {}", item.preview.name, item.status, diagnostic);
                        }
                        if item.status == "pending" {
                            pending.notify_one();
                        }
                    },
                    _ => {}
                }
            }),
        ) => reply,
        _ = awaiting_approval.notified() => panic!("Benchmark model proposed a non-read-only operation"),
        } },
    )
    .await;
    let wall_seconds = started.elapsed().as_secs_f64();
    assert!(!mutator.load(std::sync::atomic::Ordering::Relaxed));
    let reply = result
        .expect("benchmark runner exceeded the measurement deadline")
        .unwrap_or_else(|error| panic!("benchmark runner failed: {}", error.code));
    let answer = reply
        .content
        .match_indices('{')
        .filter_map(|(offset, _)| {
            serde_json::Deserializer::from_str(&reply.content[offset..])
                .into_iter::<Value>()
                .next()
                .and_then(Result::ok)
                .filter(|object| object.is_object())
        })
        .last();
    let answer_matches = answer.as_ref() == Some(&expected);
    let field_matches: Vec<_> = ["source", "template", "encoder", "react"]
        .into_iter()
        .filter(|key| {
            answer
                .as_ref()
                .is_some_and(|actual| actual[*key] == expected[*key])
        })
        .collect();
    let used_parallel = reply.activities.iter().any(|activity| {
        activity.status == "succeeded"
            && activity.preview.name == "code_mode"
            && activity
                .preview
                .command
                .as_deref()
                .is_some_and(|code| code.contains("parallel("))
    });
    let successful: Vec<_> = reply
        .activities
        .iter()
        .filter(|activity| activity.status == "succeeded")
        .collect();
    let tool_results = successful
        .iter()
        .map(|activity| activity.output.as_str())
        .collect::<Vec<_>>()
        .join("\n");
    let values_observed = ["react", "template", "encoder"]
        .iter()
        .all(|key| tool_results.contains(expected[*key].as_str().unwrap()));
    let tool_names: Vec<_> = reply
        .activities
        .iter()
        .map(|activity| {
            json!({
                "name": activity.preview.name,
                "status": activity.status,
            })
        })
        .collect();
    let tools_match = if mode == "normal" {
        [MANIFEST_FILE, ROUTE_FILE].iter().all(|path| {
            successful.iter().any(|activity| {
                activity.preview.name == "read_file"
                    && activity.preview.path.as_deref() == Some(*path)
            })
        }) && reply.activities.iter().all(|activity| {
            matches!(
                activity.preview.name.as_str(),
                "read_file" | "search_files" | "list_files"
            )
        })
    } else {
        !successful.is_empty()
            && reply
                .activities
                .iter()
                .all(|activity| activity.preview.name == "code_mode")
    };
    let nonthinking = reply.thinking.is_none();
    println!(
        "APEX_BENCHMARK {}",
        json!({
            "mode": mode, "wall_seconds": wall_seconds, "answer_matches": answer_matches,
            "evidence_observed": values_observed, "tools_match": tools_match, "no_thinking": nonthinking,
            "activities": tool_names, "matching_fields": field_matches, "used_parallel": used_parallel,
        })
    );
    assert!(
        answer_matches
            && values_observed
            && tools_match
            && nonthinking
            && reply.project_analysis.is_none(),
        "live benchmark validation failed"
    );
}

#[test]
#[ignore = "requires the selected Harness-frontend project"]
fn code_mode_box_reads_selected_project() {
    let root = PathBuf::from(env::var_os("APEX_BENCHMARK_PROJECT").expect("project path"));
    let program = r#"
matches, manifest = parallel(
    lambda: search_files("accountDetailPath", "src/config", limit=3),
    lambda: read_file("package.json"),
)
hit = matches[0]
lines = read_file(hit["path"], 1, hit["line"])
assert any("encodeURIComponent" in line["text"] for line in lines)
assert any('"react"' in line["text"] for line in manifest)
print(hit["path"], hit["line"])
"#;
    let output = crate::services::code_mode::run(
        &root,
        &[],
        crate::services::code_mode::Language::Python,
        program,
        &std::sync::atomic::AtomicBool::new(false),
        |_| {},
        |_| {},
    )
    .unwrap();
    assert_eq!(output.exit_code, Some(0));
    assert!(output.output.starts_with(ROUTE_FILE));
}
