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
        .map_err(|error| error.message().to_owned())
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
fn read_file_returns_requested_numbered_lines() {
    let f = Fixture::new();
    fs::write(f.root.join("a.txt"), "one\r\ntwo\r\nthree").unwrap();
    let read = f.plan("read_file", json!({"path":"a.txt","offset":2,"limit":1})).unwrap();
    assert_eq!(f.run(read).unwrap().output, "2\ttwo\n[Partial view: lines 2–2 of 3.]");
}

#[test]
fn edit_file_requires_unique_match_and_uses_the_existing_write_approval() {
    let f = Fixture::new();
    let path = f.root.join("a.txt");
    fs::write(&path, "prefix\r\nold\r\nold\r\nsuffix").unwrap();
    for old in ["", "missing", "old"] {
        assert!(f.plan("edit_file", json!({"path":"a.txt","old_string":old,"new_string":"new"})).is_err());
    }
    let plan = f.plan("edit_file", json!({"path":"a.txt","old_string":"old","new_string":"new","replace_all":true})).unwrap();
    let diff = plan.preview().diff.unwrap();
    assert!(diff.contains("-old\r\n") && diff.contains("+new\r\n"));
    assert!(!diff.contains("-prefix") && !diff.contains("+suffix"));
    let ticket = f.gate.prepare(&f.store, "o", "s", plan.action().clone()).unwrap();
    assert_eq!(ticket.decision, Decision::ApprovalRequired);
    assert!(f.gate.consume(&f.store, "o", ticket.request_id.as_deref().unwrap()).is_err());
    assert_eq!(fs::read_to_string(&path).unwrap(), "prefix\r\nold\r\nold\r\nsuffix");
    f.run(plan).unwrap();
    assert_eq!(fs::read_to_string(&path).unwrap(), "prefix\r\nnew\r\nnew\r\nsuffix");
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
fn terminal_log_keeps_control_bytes_whitespace_and_split_unicode() {
    let mut log = LogDecoder::default();
    assert_eq!(log.feed(b"  \x1b[31m\xe1", false), "  \x1b[31m");
    assert_eq!(log.feed(b"\xba", false), "");
    assert_eq!(log.feed(b"\xa3\x1b[0m\r\n\t", true), "ả\x1b[0m\r\n\t");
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
        |_| {},
        |_| {},
        |_| {},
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

#[test]
fn project_lookup_output_is_bounded_and_reports_truncation() {
    let fixture = Fixture::new();
    let text = "ắ".repeat(AGENT_LOOKUP_OUTPUT_BYTES);
    fs::write(fixture.root.join("a.txt"), text).unwrap();
    let plan = fixture.plan("read_file", json!({"path":"a.txt"})).unwrap();
    let output = fixture.run(plan).unwrap().output;
    assert!(output.len() <= AGENT_LOOKUP_OUTPUT_BYTES);
    assert!(output.starts_with("1\tắắ"));
    assert!(output.contains("Use offset and limit"));
}

#[test]
fn copy_file_preserves_bytes_and_requires_a_one_shot_approval() {
    let f = Fixture::new();
    let bytes = [0, 255, b'a', 13, 10];
    fs::write(f.root.join("a.txt"), bytes).unwrap();
    let p = f.plan("copy_file", json!({"source":"a.txt","destination":"b.txt"})).unwrap();
    let preview = serde_json::to_value(p.preview()).unwrap();
    assert_eq!(preview["sourcePath"], "a.txt");
    assert_eq!(preview["path"], "b.txt");
    assert!(!f.root.join("b.txt").exists());
    let ticket = f.gate.prepare(&f.store, "o", "s", p.action().clone()).unwrap();
    assert_eq!(ticket.decision, Decision::ApprovalRequired);
    let id = ticket.request_id.unwrap();
    assert!(f.gate.consume(&f.store, "o", &id).is_err());
    f.gate.resolve(&f.store, "o", &id, true).unwrap();
    let permit = f.gate.consume(&f.store, "o", &id).unwrap();
    let result = execute(p, permit, Arc::new(AtomicBool::new(false)), |_| {}).unwrap();
    assert_eq!(serde_json::from_str::<serde_json::Value>(&result.output).unwrap(), json!({"destination":"b.txt","bytesCopied":5}));
    assert_eq!(fs::read(f.root.join("a.txt")).unwrap(), bytes);
    assert_eq!(fs::read(f.root.join("b.txt")).unwrap(), bytes);
    assert!(f.gate.consume(&f.store, "o", &id).is_err());
}

#[test]
fn copy_file_refuses_existing_destinations_and_changes_after_approval() {
    let f = Fixture::new();
    fs::write(f.root.join("existing.txt"), "keep").unwrap();
    let existing = f.plan("copy_file", json!({"source":"a.txt","destination":"existing.txt"}));
    assert!(existing.err().unwrap().contains("already exists"));
    let p = f.plan("copy_file", json!({"source":"a.txt","destination":"new.txt"})).unwrap();
    let permit = f.permit(&p);
    fs::write(f.root.join("new.txt"), "keep").unwrap();
    assert!(execute(p, permit, Arc::new(AtomicBool::new(false)), |_| {}).is_err());
    assert_eq!(fs::read_to_string(f.root.join("existing.txt")).unwrap(), "keep");
    assert_eq!(fs::read_to_string(f.root.join("new.txt")).unwrap(), "keep");
    let p = f.plan("copy_file", json!({"source":"a.txt","destination":"drift.txt"})).unwrap();
    let permit = f.permit(&p);
    fs::write(f.root.join("a.txt"), "changed").unwrap();
    assert!(execute(p, permit, Arc::new(AtomicBool::new(false)), |_| {}).is_err());
    assert!(!f.root.join("drift.txt").exists());
}

#[test]
fn copy_file_blocks_escapes_protected_paths_and_links_at_both_ends() {
    let f = Fixture::new();
    fs::write(f.root.join(".env"), "private").unwrap();
    fs::write(f.base.join("outside.txt"), "outside").unwrap();
    std::os::unix::fs::symlink(f.base.join("outside.txt"), f.root.join("link.txt")).unwrap();
    fs::hard_link(f.base.join("outside.txt"), f.root.join("hard.txt")).unwrap();
    for (source, destination) in [
        ("../outside.txt", "new.txt"), ("a.txt", "../outside.txt"), (".env", "new.txt"),
        ("a.txt", ".env"), ("link.txt", "new.txt"), ("a.txt", "link.txt"),
        ("hard.txt", "new.txt"), ("a.txt", "a.txt"), (".", "new.txt"),
    ] {
        assert!(f.plan("copy_file", json!({"source":source,"destination":destination})).is_err(), "{source} → {destination}");
    }
    assert_eq!(fs::read_to_string(f.base.join("outside.txt")).unwrap(), "outside");
    assert!(!f.root.join("new.txt").exists());
}

#[test]
fn copy_file_streams_files_larger_than_write_payloads_without_a_text_preview() {
    let f = Fixture::new();
    let content = vec![b'x'; AGENT_TOOL_CONTENT_BYTES + 17];
    fs::write(f.root.join("a.txt"), &content).unwrap();
    let plan = f.plan("copy_file", json!({"source":"a.txt","destination":"big.txt"})).unwrap();
    assert!(plan.preview().diff.is_none());
    f.run(plan).unwrap();
    assert_eq!(fs::read(f.root.join("big.txt")).unwrap(), content);
}
