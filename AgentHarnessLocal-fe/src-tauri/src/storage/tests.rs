use super::*;
use serde_json::json;
use std::{
    fs,
    sync::atomic::{AtomicU64, Ordering},
};
static NEXT: AtomicU64 = AtomicU64::new(0);
struct Temp(PathBuf);
impl Temp {
    fn new() -> Self {
        let path = std::env::temp_dir().join(format!(
            "ahl-store-{}-{}",
            std::process::id(),
            NEXT.fetch_add(1, Ordering::Relaxed)
        ));
        fs::create_dir_all(&path).unwrap();
        Self(path)
    }
    fn store(&self) -> Store {
        Store::open(self.0.clone()).unwrap()
    }
}
impl Drop for Temp {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}
#[test]
fn bodies_round_trip_but_bootstrap_never_reads_them() {
    let temp = Temp::new();
    let store = temp.store();
    let body = json!({"id":"session-1","title":"First","projectId":"project-1","draft":"private","messages":[{"content":"hello"}],"attachments":[{"data":"YWJj"}],"updatedAt":9});
    store.save_session(body.clone()).unwrap();
    assert_eq!(store.load_session("session-1").unwrap(), body);
    drop(store);
    let store = temp.store();
    assert_eq!(store.load_session("session-1").unwrap(), body);
    for entry in fs::read_dir(temp.0.join("sessions")).unwrap() {
        fs::write(entry.unwrap().path(), b"broken").unwrap();
    }
    let bootstrap = store.bootstrap().unwrap();
    assert_eq!(bootstrap["sessions"][0]["title"], "First");
    assert!(bootstrap["sessions"][0].get("messages").is_none());
    assert!(bootstrap["sessions"][0].get("draft").is_none());
    assert!(bootstrap["sessions"][0].get("attachments").is_none());
    assert!(store.load_session("session-1").is_err());
}
#[test]
fn delete_tombstone_survives_restart_and_rejects_late_saves() {
    let temp = Temp::new();
    let store = temp.store();
    let body = json!({"id":"session-1","title":"First"});
    store.save_session(body.clone()).unwrap();
    store.delete_session("session-1").unwrap();
    drop(store);
    let store = temp.store();
    assert!(store.save_session(body).is_err());
    assert!(store.load_session("session-1").is_err());
    assert_eq!(store.bootstrap().unwrap()["sessions"], json!([]));
}
#[test]
fn safe_ids_and_revisions_reject_invalid_or_stale_mutations() {
    let temp = Temp::new();
    let store = temp.store();
    for id in ["../escape", "", "a/b", "a.b", "a\\b"] {
        assert!(store.save_session(json!({"id":id})).is_err());
        assert!(store.delete_session(id).is_err());
        assert!(store.load_session(id).is_err());
    }
    store
        .save_session(json!({"id":"s-1","title":"new","revision":2}))
        .unwrap();
    assert!(store
        .save_session(json!({"id":"s-1","title":"old","revision":1}))
        .is_err());
    assert_eq!(store.load_session("s-1").unwrap()["title"], "new");
}
#[test]
fn projects_keep_root_on_rename_and_state_survives_restart() {
    let temp = Temp::new();
    let store = temp.store();
    store
        .save_project(json!({"id":"p-1","title":"Old","rootPath":"/tmp/workspace"}))
        .unwrap();
    store
        .save_project(json!({"id":"p-1","title":"New"}))
        .unwrap();
    store
        .save_session(json!({"id":"s-1","projectId":"p-1","title":"Old"}))
        .unwrap();
    store
        .save_session(json!({"id":"s-1","projectId":"p-1","title":"Renamed"}))
        .unwrap();
    store
        .save_state(
            json!({"activeSessionId":"s-1","activeProjectId":"p-1","settings":{"theme":"dark"}}),
        )
        .unwrap();
    drop(store);
    let store = temp.store();
    assert_eq!(
        store.get_project_root("p-1").unwrap(),
        PathBuf::from("/tmp/workspace")
    );
    let state = store.bootstrap().unwrap();
    assert_eq!(state["folders"][0]["title"], "New");
    assert_eq!(state["sessions"][0]["title"], "Renamed");
    assert_eq!(state["settings"]["theme"], "dark");
    store.delete_session("s-1").unwrap();
    store.delete_project("p-1").unwrap();
    let state = store.bootstrap().unwrap();
    assert!(state["activeSessionId"].is_null());
    assert!(state["activeProjectId"].is_null());
}
#[test]
fn saves_release_obsolete_bodies_without_touching_other_ids() {
    let temp = Temp::new();
    let store = temp.store();
    store
        .save_session(json!({"id":"a-1","draft":"first"}))
        .unwrap();
    store
        .save_session(json!({"id":"a-1-1","draft":"other"}))
        .unwrap();
    store
        .save_session(json!({"id":"a-1","draft":"second"}))
        .unwrap();
    assert_eq!(fs::read_dir(temp.0.join("sessions")).unwrap().count(), 2);
    store.delete_session("a-1").unwrap();
    assert_eq!(store.load_session("a-1-1").unwrap()["draft"], "other");
}
#[test]
fn partial_state_saves_merge_selections_and_settings() {
    let temp = Temp::new();
    let store = temp.store();
    store.save_session(json!({"id":"s-1"})).unwrap();
    store
        .save_project(json!({"id":"p-1","title":"Project"}))
        .unwrap();
    store
        .save_state(json!({"activeSessionId":"s-1", "settings":{"theme":"dark"}}))
        .unwrap();
    store
        .save_state(json!({"activeProjectId":"p-1", "settings":{"folderModes":{"p-1":"tree"},"frameRate":120}}))
        .unwrap();
    let state = store.bootstrap().unwrap();
    assert_eq!(state["activeSessionId"], "s-1");
    assert_eq!(state["activeProjectId"], "p-1");
    assert_eq!(state["settings"]["theme"], "dark");
    assert_eq!(state["settings"]["folderModes"]["p-1"], "tree");
    let ui=store.ui_settings().unwrap();assert_eq!(ui["frameRate"],120);assert!(ui.get("folderModes").is_none());
    store.save_state(json!({"activeSessionId":null})).unwrap();
    let state = store.bootstrap().unwrap();
    assert!(state["activeSessionId"].is_null());
    assert_eq!(state["activeProjectId"], "p-1");
}
#[test]
fn personalization_colors_persist_and_can_return_to_theme_defaults() {
    let temp = Temp::new();
    let store = temp.store();
    store.save_state(json!({"settings":{"diffAddColor":"#216BC8","diffRemoveColor":"#D51BC0","xmlTagColor":"#09A0BC","memoryCardColor":"#7351CD","memoryStoreCardColor":"#216BC8","memoryBeforeColor":"#112233","memoryAfterColor":"#AABBCC","memoryOverlay":true}})).unwrap();
    assert!(store.save_state(json!({"settings":{"diffAddColor":"red"}})).is_err());
    assert!(store.save_state(json!({"settings":{"diffRemoveColor":"#00ff0080"}})).is_err());
    assert!(store.save_state(json!({"settings":{"xmlTagColor":"red"}})).is_err());
    assert!(store.save_state(json!({"settings":{"memoryCardColor":"red"}})).is_err());
    assert!(store.save_state(json!({"settings":{"memoryStoreCardColor":"red"}})).is_err());
    assert!(store.save_state(json!({"settings":{"memoryOverlay":"true"}})).is_err());
    drop(store);

    let store = temp.store();
    assert_eq!(store.bootstrap().unwrap()["settings"]["diffAddColor"], "#216BC8");
    store.save_state(json!({"settings":{"diffAddColor":null}})).unwrap();
    let settings = &store.bootstrap().unwrap()["settings"];
    assert!(settings["diffAddColor"].is_null());
    assert_eq!(settings["diffRemoveColor"], "#D51BC0");
    assert_eq!(settings["xmlTagColor"], "#09A0BC");
    assert_eq!(settings["memoryCardColor"], "#7351CD");
    store.save_state(json!({"settings":{"xmlTagColor":null}})).unwrap();
    let settings = &store.bootstrap().unwrap()["settings"];
    assert!(settings["xmlTagColor"].is_null());
    assert_eq!(settings["memoryCardColor"], "#7351CD");
    assert_eq!(settings["diffRemoveColor"], "#D51BC0");
    store.save_state(json!({"settings":{"memoryCardColor":null}})).unwrap();
    let settings = &store.bootstrap().unwrap()["settings"];
    assert!(settings["memoryCardColor"].is_null());
    assert_eq!(settings["memoryStoreCardColor"], "#216BC8");
    assert_eq!(settings["memoryBeforeColor"], "#112233");
    assert_eq!(settings["memoryAfterColor"], "#AABBCC");
    assert!(store.save_state(json!({"settings":{"memoryBeforeColor":"red"}})).is_err());
    store.save_state(json!({"settings":{"memoryAfterColor":null}})).unwrap();
    let settings = &store.bootstrap().unwrap()["settings"];
    assert_eq!(settings["memoryBeforeColor"], "#112233");
    assert!(settings["memoryAfterColor"].is_null());
    assert_eq!(settings["memoryOverlay"], true);
    store.save_state(json!({"settings":{"memoryOverlay":false}})).unwrap();
    assert_eq!(store.bootstrap().unwrap()["settings"]["memoryOverlay"], false);
    store.save_state(json!({"settings":{"executionMemoryOverlay":true,"executionBeforeColor":"#216BC8","executionAfterColor":"#D51BC0"}})).unwrap();
    assert!(store.save_state(json!({"settings":{"executionMemoryOverlay":"true"}})).is_err());
    assert!(store.save_state(json!({"settings":{"executionAfterColor":"red"}})).is_err());
    let settings = &store.bootstrap().unwrap()["settings"];
    assert_eq!(settings["memoryOverlay"], false);
    assert_eq!(settings["executionMemoryOverlay"], true);
    assert_eq!(settings["memoryBeforeColor"], "#112233");
    assert_eq!(settings["executionBeforeColor"], "#216BC8");
    assert_eq!(settings["executionAfterColor"], "#D51BC0");
    store.save_state(json!({"settings":{"memoryStoreJsonFormat":"pretty","executionMemoryJsonFormat":"raw"}})).unwrap();
    assert!(store.save_state(json!({"settings":{"executionMemoryJsonFormat":"invalid"}})).is_err());
    let settings = &store.bootstrap().unwrap()["settings"];
    assert_eq!(settings["memoryStoreJsonFormat"], "pretty");
    assert_eq!(settings["executionMemoryJsonFormat"], "raw");
    store.save_state(json!({"settings":{"memoryStoreAutoContrast":true,"executionMemoryAutoContrast":false}})).unwrap();
    assert!(store.save_state(json!({"settings":{"executionMemoryAutoContrast":"false"}})).is_err());
    let settings = &store.bootstrap().unwrap()["settings"];
    assert_eq!(settings["memoryStoreAutoContrast"], true);
    assert_eq!(settings["executionMemoryAutoContrast"], false);
}

#[test]
fn custom_palettes_persist_per_mode_and_reject_invalid_settings() {
    let temp = Temp::new();
    let dark = json!({"background":"#201d2b","primary":"#7351cd","accent":"#e17acb"});
    let light = json!({"background":"#fffabc","primary":"#216bc8","accent":"#a04498"});
    let store = temp.store();
    store.save_state(json!({"settings":{"darkPalette":dark,"lightPalette":light}})).unwrap();
    assert!(store.save_state(json!({"settings":{"darkPalette":{"background":"red"}}})).is_err());
    drop(store);

    let store = temp.store();
    assert_eq!(store.ui_settings().unwrap()["darkPalette"], dark);
    store.save_state(json!({"settings":{"darkPalette":null}})).unwrap();
    let settings = store.ui_settings().unwrap();
    assert!(settings["darkPalette"].is_null());
    assert_eq!(settings["lightPalette"], light);
}

#[test]
fn default_approval_is_persisted_without_rewriting_sessions() {
    let temp = Temp::new();
    let store = temp.store();
    store.save_session(json!({"id":"legacy"})).unwrap();
    store.save_session(json!({"id":"existing","approvalMode":"assisted"})).unwrap();
    store.save_state(json!({"settings":{"defaultApprovalMode":"full"}})).unwrap();
    assert!(store.save_state(json!({"settings":{"defaultApprovalMode":"invalid"}})).is_err());
    drop(store);

    let store = temp.store();
    assert_eq!(store.bootstrap().unwrap()["settings"]["defaultApprovalMode"], "full");
    assert!(store.load_session("legacy").unwrap().get("approvalMode").is_none());
    assert_eq!(store.load_session("existing").unwrap()["approvalMode"], "assisted");
}
#[test]
fn model_timeout_uses_legacy_colab_value_until_global_preference_is_saved() {
    let temp = Temp::new();
    let store = temp.store();
    assert_eq!(store.model_timeout_seconds().unwrap(), None);
    store.save_state(json!({"settings":{"colabModelTimeoutSeconds":180}})).unwrap();
    assert_eq!(store.model_timeout_seconds().unwrap(), Some(180));
    store.save_state(json!({"settings":{"modelTimeoutSeconds":240}})).unwrap();
    for invalid in [json!(0), json!(1.5), json!("180"), json!(u64::MAX)] {
        assert!(store.save_state(json!({"settings":{"modelTimeoutSeconds":invalid}})).is_err());
    }
    assert_eq!(store.model_timeout_seconds().unwrap(), Some(240));
    store.save_state(json!({"settings":{"modelTimeoutSeconds":null}})).unwrap();
    assert_eq!(store.model_timeout_seconds().unwrap(), None);
}

#[test]
fn revision_compare_and_swap_rejects_concurrent_stale_base_even_with_revision_jump() {
    let temp = Temp::new();
    let first = temp.store();
    let second = temp.store();
    first
        .save_session(
            json!({"id":"shared","draft":"first window","expectedRevision":0,"revision":1}),
        )
        .unwrap();
    assert!(second
        .save_session(
            json!({"id":"shared","draft":"stale other window","expectedRevision":0,"revision":100})
        )
        .is_err());
    assert_eq!(
        first.load_session("shared").unwrap()["draft"],
        "first window"
    );
    second
        .save_session(json!({"id":"shared","draft":"fresh base","expectedRevision":1,"revision":2}))
        .unwrap();
    assert_eq!(first.load_session("shared").unwrap()["revision"], 2);
    assert!(first
        .load_session("shared")
        .unwrap()
        .get("expectedRevision")
        .is_none());
    assert_eq!(first.bootstrap().unwrap()["sessions"][0]["revision"], 2);
}
#[test]
fn revision_compare_and_swap_validates_expected_and_next_revisions() {
    let temp = Temp::new();
    let store = temp.store();
    for expected in [
        json!(-1),
        json!("0"),
        json!(null),
        json!(1.5),
        json!(9223372036854775807i64),
    ] {
        assert!(store
            .save_session(json!({"id":"new","expectedRevision":expected,"revision":1}))
            .is_err());
    }
    for invalid in [
        json!({"id":"new","expectedRevision":1,"revision":2}),
        json!({"id":"new","expectedRevision":0}),
        json!({"id":"new","expectedRevision":0,"revision":2}),
    ] {
        assert!(store.save_session(invalid).is_err());
    }
    store
        .save_session(json!({"id":"legacy","draft":"old"}))
        .unwrap();
    store
        .save_session(json!({"id":"legacy","draft":"migrated","expectedRevision":0,"revision":1}))
        .unwrap();
    assert_eq!(store.load_session("legacy").unwrap()["draft"], "migrated");
}
#[test]
fn oversized_serialized_session_is_rejected_before_creating_a_body() {
    let temp = Temp::new();
    let store = temp.store();
    let oversized = json!({"id":"huge","draft":"a".repeat(96*1024*1024)});
    assert!(store.save_session(oversized).is_err());
    assert_eq!(fs::read_dir(temp.0.join("sessions")).unwrap().count(), 0);
    assert_eq!(store.bootstrap().unwrap()["sessions"], json!([]));
}

#[test]
fn newer_schema_is_never_downgraded_or_modified() {
    let temp = Temp::new();
    let connection = Connection::open(temp.0.join("index.sqlite")).unwrap();
    connection.execute_batch("PRAGMA user_version=2;").unwrap();
    drop(connection);
    assert!(Store::open(temp.0.clone()).is_err());
    let connection = Connection::open(temp.0.join("index.sqlite")).unwrap();
    assert_eq!(
        connection
            .pragma_query_value(None, "user_version", |r| r.get::<_, i64>(0))
            .unwrap(),
        2
    );
}

#[cfg(unix)]
#[test]
fn local_storage_is_private_to_the_current_user() {
    use std::os::unix::fs::PermissionsExt;
    let temp = Temp::new();
    let store = temp.store();
    assert_eq!(
        fs::metadata(&temp.0).unwrap().permissions().mode() & 0o777,
        0o700
    );
    assert_eq!(
        fs::metadata(temp.0.join("index.sqlite"))
            .unwrap()
            .permissions()
            .mode()
            & 0o777,
        0o600
    );
    store
        .save_session(json!({"id":"private-session","draft":"secret"}))
        .unwrap();
    for file in fs::read_dir(temp.0.join("sessions")).unwrap() {
        assert_eq!(
            file.unwrap().metadata().unwrap().permissions().mode() & 0o777,
            0o600
        );
    }
}
#[test]
fn interrupted_stream_is_saved_once_and_never_overwrites_a_complete_or_newer_turn() {
 use crate::services::models::chat_types::ChatPartial;
 let temp=Temp::new();let store=temp.store();store.save_session(json!({"id":"s","title":"Chat","revision":1,"messages":[{"id":"u","role":"user","content":"Hi"}]})).unwrap();
 let mut partial=ChatPartial{model_steps:vec![],prompt_documents:vec![],activities:vec![],session_id:"s".into(),request_id:"r".into(),sequence:2,content:"Partial".into(),thinking:"Thought".into(),thinking_active:false,thinking_ms:None,model_id:"m".into(),model_name:"Model".into(),parent_message_id:Some("u".into())};
 assert!(store.save_interrupted_chat(&partial).unwrap());assert!(!store.save_interrupted_chat(&partial).unwrap());let mut saved=store.load_session("s").unwrap();assert_eq!(saved["messages"][1]["thinking"],"Thought");
 partial.sequence=3;partial.content="More partial".into();assert!(store.save_interrupted_chat(&partial).unwrap());saved=store.load_session("s").unwrap();assert_eq!(saved["messages"].as_array().unwrap().len(),2);
 saved["revision"]=json!(4);saved["messages"][1]["interrupted"]=json!(false);saved["messages"][1]["content"]=json!("Complete");store.save_session(saved).unwrap();assert!(!store.save_interrupted_chat(&partial).unwrap());
 assert_eq!(store.load_session("s").unwrap()["messages"][1]["content"],"Complete");partial.parent_message_id=Some("wrong-user".into());assert!(!store.save_interrupted_chat(&partial).unwrap());store.delete_session("s").unwrap();assert!(store.save_interrupted_chat(&partial).is_err());
}

#[test]
fn background_running_can_be_disabled_and_reloaded() {
    let temp = Temp::new();
    let store = temp.store();
    store.save_state(json!({"settings":{"allowBackgroundRunning":false}})).unwrap();
    assert!(store.save_state(json!({"settings":{"allowBackgroundRunning":"false"}})).is_err());
    drop(store);
    assert_eq!(temp.store().ui_settings().unwrap()["allowBackgroundRunning"], false);
}

#[test]
fn interface_typography_survives_reopen_and_is_shared_with_standalone_ui() {
    let temp = Temp::new();
    let store = temp.store();
    store.save_state(json!({"settings":{"uiFont":"noto-sans","uiFontSize":16}})).unwrap();
    assert!(store.save_state(json!({"settings":{"uiFont":"unknown","uiFontSize":12}})).is_err());
    assert!(store.save_state(json!({"settings":{"uiFontSize":40}})).is_err());
    drop(store);
    let ui = temp.store().ui_settings().unwrap();
    assert_eq!(ui["uiFont"], "noto-sans");
    assert_eq!(ui["uiFontSize"], 16);
}

#[test]
fn removing_project_preserves_files_and_chats_across_restart_and_late_saves() {
    let temp = Temp::new();
    let store = temp.store();
    let path = temp.0.join("keep.txt");
    fs::write(&path, "keep").unwrap();
    let project = json!({"id":"p","title":"P","rootPath":temp.0});
    store.save_project(project.clone()).unwrap();
    store.save_project(json!({"id":"other","title":"Other"})).unwrap();
    let chat = json!({"id":"c","folderId":"p","messages":["keep"],"pinned":true});
    store.save_session(chat.clone()).unwrap();
    store.save_session(json!({"id":"another","folderId":"other"})).unwrap();
    store.delete_project("p").unwrap();
    drop(store);
    let store = temp.store();
    assert_eq!(store.bootstrap().unwrap()["folders"].as_array().unwrap().len(), 1);
    assert!(store.bootstrap().unwrap()["sessions"].as_array().unwrap().iter()
        .any(|s| s["id"] == "c" && s["folderId"].is_null()));
    let saved = store.load_session("c").unwrap();
    assert!(saved["folderId"].is_null());
    assert_eq!(saved["messages"], chat["messages"]);
    assert_eq!(saved["pinned"], true);
    assert_eq!(store.load_session("another").unwrap()["folderId"], "other");
    assert_eq!(fs::read_to_string(path).unwrap(), "keep");
    assert!(store.save_project(project).is_err());
    store.save_session(chat).unwrap();
    assert!(store.load_session("c").unwrap()["folderId"].is_null());
}

#[test]
fn unavailable_project_returns_recoverable_error_and_reopens_after_folder_returns() {
    let temp = Temp::new();
    let store = temp.store();
    let root = temp.0.join("late-folder");
    store.save_project(json!({"id":"late","title":"Late","rootPath":root})).unwrap();
    assert_eq!(store.reopen_root("late").unwrap_err(), "Project folder not found. Check its location and try again.");
    assert!(!root.exists());
    fs::create_dir(&root).unwrap();
    assert_eq!(store.reopen_root("late").unwrap(), root);
}
