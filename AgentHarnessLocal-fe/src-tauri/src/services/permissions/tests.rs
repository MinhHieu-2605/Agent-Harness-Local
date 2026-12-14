use super::*;
use crate::storage::Store;
use serde_json::json;
use std::{fs, path::PathBuf};
struct Fixture {
    directory: PathBuf,
    project: PathBuf,
    store: Store,
}
impl Fixture {
    fn new(mode: &str) -> Self {
        let directory =
            std::env::temp_dir().join(format!("apex-permissions-{}", uuid::Uuid::new_v4()));
        let project = directory.join("project");
        fs::create_dir_all(&project).unwrap();
        fs::write(project.join("a.txt"), "original").unwrap();
        let store = Store::open(directory.join("data")).unwrap();
        store
            .save_project(json!({"id":"project","title":"Project","rootPath":project}))
            .unwrap();
        store
            .save_session(
                json!({"id":"session","folderId":"project","approvalMode":mode,"revision":1}),
            )
            .unwrap();
        Self {
            directory,
            project,
            store,
        }
    }
    fn change(&self, mode: &str, revision: u64) {
        self.store.save_session(json!({"id":"session","folderId":"project","approvalMode":mode,"revision":revision})).unwrap();
    }
}
impl Drop for Fixture {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.directory);
    }
}
fn write(path: &str) -> Action {
    Action::Write {
        path: path.into(),
        content_sha256: "a".repeat(64),
    }
}
fn run() -> Action {
    Action::RunSandbox {
        language: "python".into(),
        code_sha256: "b".repeat(64),
    }
}
#[test]
fn three_modes_have_distinct_enforced_boundaries() {
    for (mode, w, d, r) in [
        (
            "ask",
            Decision::ApprovalRequired,
            Decision::ApprovalRequired,
            Decision::ApprovalRequired,
        ),
        (
            "assisted",
            Decision::Allow,
            Decision::ApprovalRequired,
            Decision::Allow,
        ),
        ("full", Decision::Allow, Decision::Allow, Decision::Allow),
    ] {
        let f = Fixture::new(mode);
        let gate = PermissionGate::default();
        for action in [
            Action::Read {
                path: "a.txt".into(),
            },
            Action::List { path: ".".into() },
            Action::Search { path: ".".into() },
        ] {
            assert_eq!(
                gate.prepare(&f.store, "main", "session", action)
                    .unwrap()
                    .decision,
                Decision::Allow
            );
        }
        for (action, expected) in [
            (write("a.txt"), w),
            (
                Action::Delete {
                    path: "a.txt".into(),
                },
                d,
            ),
            (run(), r),
        ] {
            let result = gate.prepare(&f.store, "main", "session", action).unwrap();
            assert_eq!(result.decision, expected);
            if expected == Decision::ApprovalRequired {
                assert!(gate
                    .consume(&f.store, "main", result.request_id.as_deref().unwrap())
                    .is_err());
            }
        }
    }
}
#[test]
fn all_modes_reject_escape_protected_paths_host_execution_and_network() {
    for mode in ["ask", "assisted", "full"] {
        let f = Fixture::new(mode);
        let gate = PermissionGate::default();
        fs::create_dir(f.project.join(".git")).unwrap();
        fs::write(f.project.join(".env"), "secret").unwrap();
        std::os::unix::fs::symlink(&f.directory, f.project.join("escape")).unwrap();
        for action in [
            write("../escape"),
            write("/tmp/escape"),
            write("escape/new.txt"),
            write(".git/config"),
            Action::Read {
                path: ".env".into(),
            },
            Action::Delete { path: ".".into() },
            Action::HostCommand {
                command: "echo hi".into(),
            },
            Action::Network {
                url: "https://example.com".into(),
            },
        ] {
            let result = gate.prepare(&f.store, "main", "session", action).unwrap();
            assert_eq!(result.decision, Decision::Deny);
            assert!(result.request_id.is_none());
        }
    }
}
#[test]
fn approvals_bind_owner_action_session_and_are_consumed_once() {
    let f = Fixture::new("ask");
    let gate = PermissionGate::default();
    let result = gate
        .prepare(&f.store, "main", "session", write("a.txt"))
        .unwrap();
    let id = result.request_id.unwrap();
    assert!(gate.resolve(&f.store, "chat", &id, true).is_err());
    gate.resolve(&f.store, "main", &id, true).unwrap();
    let permit = gate.consume(&f.store, "main", &id).unwrap();
    assert_eq!(permit.action(), &write("a.txt"));
    assert!(gate.consume(&f.store, "main", &id).is_err());
    let denied = gate
        .prepare(&f.store, "main", "session", write("a.txt"))
        .unwrap()
        .request_id
        .unwrap();
    gate.resolve(&f.store, "main", &denied, false).unwrap();
    assert!(gate.consume(&f.store, "main", &denied).is_err());
}
#[test]
fn mode_revision_project_and_path_changes_invalidate_approved_tickets() {
    let f = Fixture::new("full");
    let gate = PermissionGate::default();
    let id = gate
        .prepare(&f.store, "main", "session", write("a.txt"))
        .unwrap()
        .request_id
        .unwrap();
    f.change("ask", 2);
    assert!(gate.consume(&f.store, "main", &id).is_err());
    let id = gate
        .prepare(&f.store, "main", "session", write("a.txt"))
        .unwrap()
        .request_id
        .unwrap();
    gate.resolve(&f.store, "main", &id, true).unwrap();
    fs::remove_file(f.project.join("a.txt")).unwrap();
    std::os::unix::fs::symlink(f.directory.join("outside"), f.project.join("a.txt")).unwrap();
    assert!(gate.consume(&f.store, "main", &id).is_err());
}
#[test]
fn missing_mode_defaults_to_ask_and_unknown_modes_are_rejected() {
    let f = Fixture::new("ask");
    f.store
        .save_session(json!({"id":"session","folderId":"project","revision":2}))
        .unwrap();
    assert_eq!(
        PermissionGate::default()
            .prepare(&f.store, "main", "session", write("a.txt"))
            .unwrap()
            .decision,
        Decision::ApprovalRequired
    );
    assert!(f
        .store
        .save_session(json!({"id":"other","approvalMode":"admin"}))
        .is_err());
    assert!(serde_json::from_value::<Action>(json!({"type":"unknown"})).is_err());
    assert!(
        serde_json::from_value::<Action>(json!({"type":"read","path":"a.txt","mode":"full"}))
            .is_err()
    );
}
#[test]
fn no_project_allows_only_empty_box_and_invalid_digests_fail_closed() {
    let f = Fixture::new("assisted");
    f.store
        .save_session(json!({"id":"independent","approvalMode":"assisted"}))
        .unwrap();
    let gate = PermissionGate::default();
    assert_eq!(
        gate.prepare(&f.store, "main", "independent", run())
            .unwrap()
            .decision,
        Decision::Allow
    );
    assert_eq!(
        gate.prepare(&f.store, "main", "independent", write("a.txt"))
            .unwrap()
            .decision,
        Decision::Deny
    );
    assert_eq!(
        gate.prepare(
            &f.store,
            "main",
            "session",
            Action::RunSandbox {
                language: "python".into(),
                code_sha256: "fake".into()
            }
        )
        .unwrap()
        .decision,
        Decision::Deny
    );
    gate.invalidate_owner("main");
    assert_eq!(gate.pending_count(), 0);
}

#[test]
fn session_deletion_and_project_rebinding_revoke_even_full_tickets() {
    let f = Fixture::new("full");
    let gate = PermissionGate::default();
    let id = gate
        .prepare(&f.store, "main", "session", run())
        .unwrap()
        .request_id
        .unwrap();
    let other = f.directory.join("other");
    fs::create_dir(&other).unwrap();
    f.store
        .save_project(json!({"id":"project","title":"Other","rootPath":other}))
        .unwrap();
    assert!(gate.consume(&f.store, "main", &id).is_err());
    let id = gate
        .prepare(&f.store, "main", "session", run())
        .unwrap()
        .request_id
        .unwrap();
    f.store.delete_session("session").unwrap();
    assert!(gate.consume(&f.store, "main", &id).is_err());
}
#[test]
fn changed_file_content_and_root_inode_invalidate_tickets() {
    let f = Fixture::new("full");
    let gate = PermissionGate::default();
    let id = gate
        .prepare(&f.store, "main", "session", write("a.txt"))
        .unwrap()
        .request_id
        .unwrap();
    fs::write(f.project.join("a.txt"), "changed content").unwrap();
    assert!(gate.consume(&f.store, "main", &id).is_err());
    let id = gate
        .prepare(&f.store, "main", "session", run())
        .unwrap()
        .request_id
        .unwrap();
    fs::rename(&f.project, f.directory.join("old-project")).unwrap();
    fs::create_dir(&f.project).unwrap();
    assert!(gate.consume(&f.store, "main", &id).is_err());
}
#[test]
fn missing_parents_special_files_and_unsupported_languages_fail_closed() {
    let f = Fixture::new("full");
    let gate = PermissionGate::default();
    for action in [
        write("missing/new.txt"),
        Action::Read {
            path: "missing.txt".into(),
        },
        Action::RunSandbox {
            language: "ruby".into(),
            code_sha256: "b".repeat(64),
        },
    ] {
        assert_eq!(
            gate.prepare(&f.store, "main", "session", action)
                .unwrap()
                .decision,
            Decision::Deny
        );
    }
    let path =
        std::ffi::CString::new(f.project.join("fifo").as_os_str().as_encoded_bytes()).unwrap();
    assert_eq!(unsafe { libc::mkfifo(path.as_ptr(), 0o600) }, 0);
    assert_eq!(
        gate.prepare(
            &f.store,
            "main",
            "session",
            Action::Read {
                path: "fifo".into()
            }
        )
        .unwrap()
        .decision,
        Decision::Deny
    );
    assert!(f
        .store
        .save_session(json!({"id":"null-mode","approvalMode":null}))
        .is_err());
}

#[test]
fn directory_parent_planning_never_creates_a_prefix_for_an_unsafe_path() {
    let f = Fixture::new("ask");
    let gate = PermissionGate::default();
    assert_eq!(
        gate.first_missing_directory_parent(&f.store, "session", "frontend/assets/icons").unwrap().as_deref(),
        Some("frontend")
    );
    for path in ["frontend/.git/folder", "frontend/../../outside", "a.txt/nested/folder", "/tmp/project/folder"] {
        assert_eq!(gate.first_missing_directory_parent(&f.store, "session", path).unwrap(), None);
    }
    assert!(!f.project.join("frontend").exists());
}
#[test]
fn pending_queue_is_bounded_and_session_revocation_is_scoped() {
    let f = Fixture::new("ask");
    let gate = PermissionGate::default();
    for _ in 0..crate::config::AGENT_PERMISSION_TICKETS {
        gate.prepare(&f.store, "main", "session", run()).unwrap();
    }
    assert!(gate.prepare(&f.store, "main", "session", run()).is_err());
    gate.invalidate_session("other");
    assert_eq!(
        gate.pending_count(),
        crate::config::AGENT_PERMISSION_TICKETS
    );
    gate.invalidate_session("session");
    assert_eq!(gate.pending_count(), 0);
}

#[test]
fn grants_carry_native_scope_and_can_be_revoked_before_consumption() {
    let f = Fixture::new("full");
    let gate = PermissionGate::default();
    let id = gate
        .prepare(&f.store, "main", "session", run())
        .unwrap()
        .request_id
        .unwrap();
    let permit = gate.consume(&f.store, "main", &id).unwrap();
    assert_eq!(permit.project_root(), Some(f.project.as_path()));
    assert_eq!(permit.boundary(), ExecutionBoundary::OfflineFilteredBox);
    assert!(!permit.protected_roots().is_empty());
    let id = gate
        .prepare(&f.store, "main", "session", write("a.txt"))
        .unwrap()
        .request_id
        .unwrap();
    gate.resolve(&f.store, "main", &id, false).unwrap();
    assert!(gate.consume(&f.store, "main", &id).is_err());
}
#[test]
fn hardlinks_cannot_bypass_the_project_write_boundary() {
    let f = Fixture::new("full");
    let gate = PermissionGate::default();
    fs::write(f.directory.join("outside.txt"), "outside").unwrap();
    fs::hard_link(
        f.directory.join("outside.txt"),
        f.project.join("linked.txt"),
    )
    .unwrap();
    assert_eq!(
        gate.prepare(&f.store, "main", "session", write("linked.txt"))
            .unwrap()
            .decision,
        Decision::Deny
    );
}

#[test]
fn project_a_to_b_to_a_never_revives_an_approved_ticket() {
    let f = Fixture::new("full");
    let gate = PermissionGate::default();
    let id = gate
        .prepare(&f.store, "main", "session", write("a.txt"))
        .unwrap()
        .request_id
        .unwrap();
    let other = f.directory.join("other");
    fs::create_dir(&other).unwrap();
    f.store
        .save_project(json!({"id":"project","title":"B","rootPath":other}))
        .unwrap();
    f.store
        .save_project(json!({"id":"project","title":"A","rootPath":f.project}))
        .unwrap();
    assert!(gate.consume(&f.store, "main", &id).is_err());
}
#[test]
fn legacy_sessions_without_revision_cannot_revive_permissions_after_mode_roundtrip() {
    let f = Fixture::new("full");
    let gate = PermissionGate::default();
    f.store
        .save_session(json!({"id":"legacy","folderId":"project","approvalMode":"full"}))
        .unwrap();
    let id = gate
        .prepare(&f.store, "main", "legacy", write("a.txt"))
        .unwrap()
        .request_id
        .unwrap();
    for mode in ["ask", "full"] {
        f.store
            .save_session(json!({"id":"legacy","folderId":"project","approvalMode":mode}))
            .unwrap();
    }
    assert!(gate.consume(&f.store, "main", &id).is_err());
}

#[test]
fn canonical_box_cache_is_protected_even_when_its_parent_is_a_symlink() {
    let f = Fixture::new("full");
    let home = f.directory.join("home");
    fs::create_dir(&home).unwrap();
    let actual = f.directory.join("actual-cache");
    fs::create_dir(&actual).unwrap();
    std::os::unix::fs::symlink(&actual, home.join(".cache")).unwrap();
    let expected = actual.join("agent-harness-local/code-boxes");
    assert_eq!(
        super::scope::canonical_private_path(&home.join(crate::config::CODE_BOX_CACHE)).unwrap(),
        expected
    );
    fs::create_dir_all(&expected).unwrap();
    f.store
        .save_project(json!({"id":"project","title":"Cache","rootPath":expected}))
        .unwrap();
    assert!(super::scope::Scope::load_with_home(&f.store, "session", Some(home)).is_err());
}
