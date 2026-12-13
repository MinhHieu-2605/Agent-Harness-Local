use super::*;
use serde_json::json;
struct Fixture {
    base: PathBuf,
    root: PathBuf,
    store: Store,
    gate: PermissionGate,
}
impl Fixture {
    fn new() -> Self {
        let base = std::env::temp_dir().join(format!("agent-executor-{}", uuid::Uuid::new_v4()));
        let root = base.join("project");
        fs::create_dir_all(&root).unwrap();
        fs::write(root.join("a.txt"), "old\n").unwrap();
        let store = Store::open(base.join("data")).unwrap();
        store
            .save_project(json!({"id":"p","title":"Fixture","rootPath":root}))
            .unwrap();
        store
            .save_session(json!({"id":"s","folderId":"p","approvalMode":"ask"}))
            .unwrap();
        Self {
            base,
            root,
            store,
            gate: PermissionGate::default(),
        }
    }
    fn plan(&self, name: &str, args: serde_json::Value) -> Result<ToolPlan, String> {
        prepare(
            &self.store,
            &self.gate,
            "o",
            "s",
            &ToolCall {
                id: "t".into(),
                name: name.into(),
                arguments: args,
            },
        )
    }
    fn permit(&self, p: &ToolPlan) -> Permit {
        let preview = self
            .gate
            .prepare(&self.store, "o", "s", p.action().clone())
            .unwrap();
        let id = preview.request_id.unwrap();
        if preview.decision == Decision::ApprovalRequired {
            self.gate.resolve(&self.store, "o", &id, true).unwrap();
        }
        self.gate.consume(&self.store, "o", &id).unwrap()
    }
    fn run(&self, p: ToolPlan) -> Result<ToolResult, String> {
        let permit = self.permit(&p);
        execute(p, permit, Arc::new(AtomicBool::new(false)), |_| {})
    }
}
impl Drop for Fixture {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.base);
    }
}
#[test]
fn preparation_has_no_write_and_execution_applies_exact_payload() {
    let f = Fixture::new();
    let p = f
        .plan("write_file", json!({"path":"a.txt","content":"new\n"}))
        .unwrap();
    assert_eq!(fs::read_to_string(f.root.join("a.txt")).unwrap(), "old\n");
    assert!(p.preview().diff.unwrap().contains("+new"));
    f.run(p).unwrap();
    assert_eq!(fs::read_to_string(f.root.join("a.txt")).unwrap(), "new\n");
    let p = f.plan("delete_file", json!({"path":"a.txt"})).unwrap();
    f.run(p).unwrap();
    assert!(!f.root.join("a.txt").exists());
}
#[test]
fn executor_rejects_drift_after_permit_and_mismatched_digest() {
    let f = Fixture::new();
    let p = f
        .plan("write_file", json!({"path":"a.txt","content":"new"}))
        .unwrap();
    let permit = f.permit(&p);
    fs::write(f.root.join("a.txt"), "drift").unwrap();
    assert!(execute(p, permit, Arc::new(AtomicBool::new(false)), |_| {}).is_err());
    let a = f
        .plan("write_file", json!({"path":"a.txt","content":"one"}))
        .unwrap();
    let b = f
        .plan("write_file", json!({"path":"a.txt","content":"two"}))
        .unwrap();
    let permit = f.permit(&a);
    assert!(execute(b, permit, Arc::new(AtomicBool::new(false)), |_| {}).is_err());
    assert_eq!(fs::read_to_string(f.root.join("a.txt")).unwrap(), "drift");
}
#[test]
fn protection_symlinks_unknown_arguments_and_directory_delete_fail() {
    let f = Fixture::new();
    fs::write(f.root.join(".env"), "secret").unwrap();
    std::os::unix::fs::symlink("a.txt", f.root.join("link")).unwrap();
    for (tool, args) in [
        ("read_file", json!({"path":".env"})),
        ("read_file", json!({"path":"link"})),
        ("delete_file", json!({"path":"."})),
        ("read_file", json!({"path":"a.txt","extra":1})),
    ] {
        assert!(f.plan(tool, args).is_err());
    }
    let p = f.plan("list_files", json!({"path":"."})).unwrap();
    let out = f.run(p).unwrap().output;
    assert!(!out.contains(".env"));
    assert!(!out.contains("link"));
}

#[test]
fn new_files_and_directory_swaps_are_rechecked() {
    let f = Fixture::new();
    let p = f
        .plan("write_file", json!({"path":"new.txt","content":"created"}))
        .unwrap();
    f.run(p).unwrap();
    assert_eq!(
        fs::read_to_string(f.root.join("new.txt")).unwrap(),
        "created"
    );
    let p = f
        .plan(
            "write_file",
            json!({"path":"race.txt","content":"approved"}),
        )
        .unwrap();
    let permit = f.permit(&p);
    fs::write(f.root.join("race.txt"), "racer").unwrap();
    assert!(execute(p, permit, Arc::new(AtomicBool::new(false)), |_| {}).is_err());
    assert_eq!(
        fs::read_to_string(f.root.join("race.txt")).unwrap(),
        "racer"
    );
    let p = f.plan("delete_file", json!({"path":"a.txt"})).unwrap();
    let permit = f.permit(&p);
    fs::rename(&f.root, f.base.join("old-project")).unwrap();
    fs::create_dir(&f.root).unwrap();
    fs::write(f.root.join("a.txt"), "replacement").unwrap();
    assert!(execute(p, permit, Arc::new(AtomicBool::new(false)), |_| {}).is_err());
    assert_eq!(
        fs::read_to_string(f.root.join("a.txt")).unwrap(),
        "replacement"
    );
}
#[test]
fn recursive_search_and_snapshot_filter_private_descendants_and_links() {
    let f = Fixture::new();
    fs::create_dir(f.root.join("nested")).unwrap();
    fs::write(f.root.join("nested/ok.txt"), "needle visible").unwrap();
    fs::write(f.root.join("nested/.env.local"), "needle hidden").unwrap();
    fs::hard_link(f.root.join("a.txt"), f.root.join("hard")).unwrap();
    std::os::unix::fs::symlink("nested/ok.txt", f.root.join("link")).unwrap();
    let data = f.root.join("private-data");
    fs::create_dir(&data).unwrap();
    fs::write(data.join("secret"), "SECRET").unwrap();
    let p = f
        .plan("search_files", json!({"path":".","query":"needle"}))
        .unwrap();
    let out = f.run(p).unwrap().output;
    assert!(out.contains("visible"));
    assert!(!out.contains("hidden"));
    assert!(f.plan("read_file", json!({"path":"hard"})).is_err());
    let copy = f.base.join("snapshot");
    fs::create_dir(&copy).unwrap();
    super::super::code_snapshot::copy_agent_project(&f.root, &copy, &f.base.join("cache"), &[data])
        .unwrap();
    assert!(copy.join("nested/ok.txt").exists());
    for p in ["nested/.env.local", "private-data", "hard", "a.txt", "link"] {
        assert!(!copy.join(p).exists(), "copied protected {p}");
    }
}
#[test]
fn cancellation_before_execution_has_no_side_effect() {
    let f = Fixture::new();
    let p = f
        .plan("write_file", json!({"path":"a.txt","content":"new"}))
        .unwrap();
    let permit = f.permit(&p);
    assert!(execute(p, permit, Arc::new(AtomicBool::new(true)), |_| {}).is_err());
    assert_eq!(fs::read_to_string(f.root.join("a.txt")).unwrap(), "old\n");
}
#[test]
fn run_preparation_has_no_side_effect_and_supports_empty_scope() {
    let f = Fixture::new();
    f.store
        .save_session(json!({"id":"s","folderId":null,"approvalMode":"ask"}))
        .unwrap();
    let p = f
        .plan(
            "run_command",
            json!({"shell":"bash","command":"printf unsafe > touched"}),
        )
        .unwrap();
    assert!(p.root.is_none());
    assert!(!f.root.join("touched").exists());
    assert_eq!(p.preview().working_directory.as_deref(), Some("/workspace"));
}
#[test]
fn real_agent_command_is_filtered_and_box_is_cleaned_on_exit_and_stop() {
    if std::process::Command::new("bwrap")
        .arg("--version")
        .output()
        .is_err()
    {
        return;
    }
    let f = Fixture::new();
    fs::write(f.root.join(".env"), "SECRET").unwrap();
    let terminals = Terminals::default();
    let data = f.root.join("app-private");
    fs::create_dir(&data).unwrap();
    fs::write(data.join("secret"), "SECRET").unwrap();
    let meta = terminals
        .run_agent_code(
            Some(&f.root),
            &[data.clone()],
            "bash",
            "test ! -e .env && test ! -e app-private/secret && printf 'real-output' && exit 7",
        )
        .unwrap();
    let directory = terminals.run_directory(&meta.id);
    let session = terminals.get(&meta.id).unwrap();
    session.resize(100, 30).unwrap();
    let deadline = std::time::Instant::now() + Duration::from_secs(10);
    let out = loop {
        let chunk = session.read_mode(0, false).unwrap();
        let out = String::from_utf8_lossy(
            &base64::engine::general_purpose::STANDARD
                .decode(chunk.data)
                .unwrap(),
        )
        .into_owned();
        if let Some(code) = chunk.exit_code {
            assert_eq!(code, 7, "{out}");
            break out;
        }
        assert!(std::time::Instant::now() < deadline, "run hung: {out}");
        std::thread::sleep(Duration::from_millis(50));
    };
    assert!(out.contains("real-output"));
    while directory.exists() && std::time::Instant::now() < deadline {
        std::thread::sleep(Duration::from_millis(10));
    }
    assert!(!directory.exists());
    terminals.close(&meta.id, true).unwrap();
    let p = f
        .plan(
            "run_command",
            json!({"shell":"bash","command":"printf started; while :; do sleep 1; done"}),
        )
        .unwrap();
    let permit = f.permit(&p);
    let cancel = Arc::new(AtomicBool::new(false));
    let done = cancel.clone();
    let thread = std::thread::spawn(move || {
        execute(p, permit, done.clone(), move |out| {
            if out.contains("started") {
                done.store(true, Ordering::Release);
            }
        })
    });
    assert!(thread.join().unwrap().unwrap_err().contains("stopped"));
}

#[test]
fn terminal_sanitizer_handles_sequences_split_between_chunks() {
    let mut plain = PlainOutput::default();
    assert_eq!(plain.feed("a\x1b[3"), "a");
    assert_eq!(plain.feed("1mred\x1b[0m\x1b]0;secret"), "red");
    assert_eq!(plain.feed(" title\x07\r\n\tend"), "\n\tend");
}
#[test]
fn symlink_replacement_after_consumption_cannot_redirect_write() {
    let f = Fixture::new();
    let outside = f.base.join("outside");
    fs::write(&outside, "outside-original").unwrap();
    let p = f
        .plan("write_file", json!({"path":"a.txt","content":"new"}))
        .unwrap();
    let permit = f.permit(&p);
    fs::remove_file(f.root.join("a.txt")).unwrap();
    std::os::unix::fs::symlink(&outside, f.root.join("a.txt")).unwrap();
    assert!(execute(p, permit, Arc::new(AtomicBool::new(false)), |_| {}).is_err());
    assert_eq!(fs::read_to_string(outside).unwrap(), "outside-original");
}

#[test]
fn unified_diff_marks_added_and_removed_final_newlines() {
    assert_eq!(
        diff("a.txt", "x", "x\n"),
        "--- a/a.txt\n+++ b/a.txt\n@@ -1,1 +1,1 @@\n-x\n\\ No newline at end of file\n+x\n"
    );
    assert_eq!(
        diff("a.txt", "x\n", "x"),
        "--- a/a.txt\n+++ b/a.txt\n@@ -1,1 +1,1 @@\n-x\n+x\n\\ No newline at end of file\n"
    );
    assert_ne!(diff("a.txt", "x", "x\n"), diff("a.txt", "x\n", "x"));
}
#[test]
fn unified_diff_distinguishes_empty_files_blank_lines_and_crlf() {
    assert_eq!(
        diff("a.txt", "", "\n"),
        "--- a/a.txt\n+++ b/a.txt\n@@ -0,0 +1,1 @@\n+\n"
    );
    assert_eq!(
        diff("a.txt", "\n", ""),
        "--- a/a.txt\n+++ b/a.txt\n@@ -1,1 +0,0 @@\n-\n"
    );
    assert_eq!(
        diff("a.txt", "x\r\n", "x\n"),
        "--- a/a.txt\n+++ b/a.txt\n@@ -1,1 +1,1 @@\n-x\r\n+x\n"
    );
    assert_eq!(diff("a.txt", "x\r", "x"), "--- a/a.txt\n+++ b/a.txt\n@@ -1,1 +1,1 @@\n-x\r\n\\ No newline at end of file\n+x\n\\ No newline at end of file\n");
}

#[test]
fn undo_restores_original_content_without_overwriting_recreated_file() {
    use std::os::unix::fs::PermissionsExt;

    let fixture = Fixture::new();
    let path = fixture.root.join("a.txt");
    fs::write(&path, "line one\r\nlast line").unwrap();
    fs::set_permissions(&path, fs::Permissions::from_mode(0o640)).unwrap();
    let plan = fixture
        .plan("delete_file", json!({"path":"a.txt"}))
        .unwrap();
    let permit = fixture.permit(&plan);
    let mut backup = None;
    execute_with_undo(
        plan,
        permit,
        Arc::new(AtomicBool::new(false)),
        |_| {},
        |deleted| {
            backup = Some(deleted);
        },
    )
    .unwrap();
    let backup = backup.unwrap();
    assert!(!path.exists());
    fs::write(&path, "replacement").unwrap();
    assert!(backup.restore().is_err());
    assert_eq!(fs::read_to_string(&path).unwrap(), "replacement");
    fs::remove_file(&path).unwrap();
    backup.restore().unwrap();
    assert_eq!(fs::read(&path).unwrap(), b"line one\r\nlast line");
    assert_eq!(
        fs::metadata(&path).unwrap().permissions().mode() & 0o777,
        0o640
    );
}
