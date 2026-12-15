use super::*;
use serde_json::json;
use std::{
    fs,
    os::unix::fs::{symlink, PermissionsExt},
};
struct Sandbox(PathBuf);
impl Sandbox {
    fn new() -> Self {
        let p = std::env::temp_dir().join(format!("ahl-files-{}", uuid::Uuid::new_v4()));
        fs::create_dir(&p).unwrap();
        Self(p)
    }
}
impl Drop for Sandbox {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}
#[test]
fn workspace_transfer_keeps_collisions_and_moves_only_after_success() {
    let root = Sandbox::new();
    fs::create_dir_all(root.0.join("from/sub")).unwrap();
    fs::create_dir(root.0.join("to")).unwrap();
    fs::write(root.0.join("from/sub/a.txt"), "copied").unwrap();
    let mut access = FileAccess::default();
    let selection = access.grant_workspace(root.0.clone()).unwrap();
    let id = &selection["workspaceId"];
    let transfer = |mode, source, dest, keep| access.transfer_workspace_entry(json!({
        "mode":mode,"sourceWorkspaceId":id,"sourcePath":source,
        "destinationWorkspaceId":id,"destinationPath":dest,"directory":true,"keepBoth":keep
    }));
    assert!(transfer("copy", "from", "from/sub", false).is_err());
    assert_eq!(transfer("copy", "from", "to", false).unwrap()["status"], "done");
    assert_eq!(fs::read_to_string(root.0.join("to/from/sub/a.txt")).unwrap(), "copied");
    assert_eq!(transfer("cut", "from", "to", false).unwrap()["status"], "conflict");
    assert!(root.0.join("from").exists());
    let result = transfer("cut", "from", "to", true).unwrap();
    assert_eq!(result["status"], "done");
    let moved = result["name"].as_str().unwrap();
    assert_eq!(fs::read_to_string(root.0.join("to").join(moved).join("sub/a.txt")).unwrap(), "copied");
    assert!(!root.0.join("from").exists());
    assert!(root.0.join("to/from/sub/a.txt").exists());
}

#[test]
fn workspace_mutations_create_and_rename_without_overwriting_or_following_links() {
    let root = Sandbox::new();
    let outside = Sandbox::new();
    symlink(&outside.0, root.0.join("escape")).unwrap();
    let mut access = FileAccess::default();
    let selection = access.grant_workspace(root.0.clone()).unwrap();
    let id = &selection["workspaceId"];
    let mutate = |operation, relative, name| access.mutate_workspace_entry(json!({
        "operation":operation, "workspaceId":id, "relativePath":relative, "name":name, "directory":false
    }));
    mutate("create-folder", "", "src").unwrap();
    mutate("create-file", "src", "notes.txt").unwrap();
    fs::write(root.0.join("src/notes.txt"), "keep").unwrap();
    assert!(mutate("create-file", "src", "notes.txt").is_err());
    assert!(mutate("create-file", "escape", "outside.txt").is_err());
    assert!(mutate("create-file", "", "../outside.txt").is_err());
    assert!(mutate("rename", "src/notes.txt", "../outside.txt").is_err());
    mutate("create-file", "src", "existing.txt").unwrap();
    assert!(mutate("rename", "src/notes.txt", "existing.txt").is_err());
    mutate("rename", "src/notes.txt", "renamed.txt").unwrap();
    assert_eq!(fs::read_to_string(root.0.join("src/renamed.txt")).unwrap(), "keep");
    assert!(!root.0.join("src/notes.txt").exists());
    assert!(!outside.0.join("outside.txt").exists());
}

#[test]
fn workspace_grant_loads_full_tree_and_keeps_capability_scope() {
    let root = Sandbox::new();
    let outside = Sandbox::new();
    fs::create_dir(root.0.join("nested")).unwrap();
    fs::write(root.0.join("nested/deep.txt"), "deep").unwrap();
    fs::create_dir_all(root.0.join("nested/inner/empty")).unwrap();
    fs::write(root.0.join("nested/inner/leaf.txt"), "leaf").unwrap();
    symlink(root.0.join("nested"), root.0.join("nested/loop")).unwrap();
    fs::write(root.0.join("hello.txt"), "hello").unwrap();
    fs::write(outside.0.join("secret"), "secret").unwrap();
    symlink(&outside.0, root.0.join("escape")).unwrap();
    let mut access = FileAccess::default();
    let grant = access.grant_workspace(root.0.clone()).unwrap();
    let id = grant["workspaceId"].as_str().unwrap();
    let entries = grant["entries"].as_array().unwrap();
    for path in ["nested", "nested/inner", "nested/inner/empty", "nested/inner/leaf.txt"] {
        assert!(entries.iter().any(|entry| entry["relativePath"] == path), "{path}");
    }
    let nested = entries.iter().find(|entry| entry["relativePath"] == "nested").unwrap();
    assert_eq!(nested["loaded"], true);
    assert!(nested["listingVersion"].is_string());
    assert!(!entries.iter().any(|entry| entry["relativePath"].as_str().unwrap().starts_with("nested/loop/")));
    let shallow = access.list_directory(id, "nested").unwrap();
    assert!(shallow["entries"].as_array().unwrap().iter().all(|entry| {
        entry["relativePath"].as_str().unwrap().matches('/').count() == 1
    }));
    for relative in [
        "../secret",
        "/etc/passwd",
        "C:/secret",
        "nested\\deep.txt",
        "escape/secret",
    ] {
        assert!(
            access
                .read(json!({"workspaceId":id,"relativePath":relative}))
                .is_err(),
            "{relative}"
        );
    }
    assert!(access
        .read(json!({"path":root.0.join("hello.txt")}))
        .is_err());
}
#[test]
fn atomic_save_preserves_bom_newlines_mode_and_detects_conflicts() {
    let root = Sandbox::new();
    let path = root.0.join("hello.txt");
    fs::write(&path, b"\xef\xbb\xbfhello\r\nworld\r\n").unwrap();
    fs::set_permissions(&path, fs::Permissions::from_mode(0o640)).unwrap();
    let mut access = FileAccess::default();
    let grant = access.grant_file(path.clone()).unwrap();
    let read = access.read(grant.clone()).unwrap();
    assert_eq!(read["content"], "hello\r\nworld\r\n");
    let saved=access.write(json!({"fileId":grant["fileId"],"content":"hello\nchanged\n","expectedVersion":read["version"]})).unwrap();
    assert_eq!(
        fs::read(&path).unwrap(),
        b"\xef\xbb\xbfhello\r\nchanged\r\n"
    );
    assert_eq!(
        fs::metadata(&path).unwrap().permissions().mode() & 0o777,
        0o640
    );
    assert_ne!(saved["version"], read["version"]);
    assert!(access
        .write(json!({"fileId":grant["fileId"],"content":"bad","expectedVersion":read["version"]}))
        .is_err());
    assert_eq!(fs::read_dir(&root.0).unwrap().count(), 1);
}
#[test]
fn utf16_images_binary_and_hardlink_guards() {
    let root = Sandbox::new();
    let mut access = FileAccess::default();
    let path = root.0.join("utf.txt");
    fs::write(&path, [0xfe, 0xff, 0, 65, 0, 10]).unwrap();
    let g = access.grant_file(path.clone()).unwrap();
    let r = access.read(g.clone()).unwrap();
    assert_eq!(r["encoding"], "utf-16be");
    access
        .write(json!({"fileId":g["fileId"],"content":"B\n","expectedVersion":r["version"]}))
        .unwrap();
    assert_eq!(fs::read(&path).unwrap(), [0xfe, 0xff, 0, 66, 0, 10]);
    fs::hard_link(&path, root.0.join("link")).unwrap();
    let r = access.read(g.clone()).unwrap();
    assert!(access
        .write(json!({"fileId":g["fileId"],"content":"C","expectedVersion":r["version"]}))
        .is_err());
    let image = root.0.join("photo.png");
    fs::write(&image, [137, 80, 78, 71, 0]).unwrap();
    let g = access.grant_file(image).unwrap();
    let r = access.read(g.clone()).unwrap();
    assert_eq!(r["image"]["mime"], "image/png");
    assert!(access
        .write(json!({"fileId":g["fileId"],"content":"bad","expectedVersion":r["version"]}))
        .is_err());
    let binary = root.0.join("binary");
    fs::write(&binary, [65, 0, 66]).unwrap();
    let g = access.grant_file(binary).unwrap();
    assert!(access.read(g).is_err());
}
#[test]
fn rejects_nonregular_and_replaced_symlink_and_limits() {
    let root = Sandbox::new();
    let mut access = FileAccess::default();
    assert!(access.grant_file(root.0.clone()).is_err());
    let path = root.0.join("a.txt");
    fs::write(&path, "ok").unwrap();
    let g = access.grant_file(path.clone()).unwrap();
    fs::remove_file(&path).unwrap();
    symlink("/etc/passwd", &path).unwrap();
    assert!(access.read(g).is_err());
    fs::remove_file(&path).unwrap();
    fs::write(&path, vec![65; 1024 * 1024 + 1]).unwrap();
    let g = access.grant_file(path.clone()).unwrap();
    assert!(access.read(g).is_err());
    fs::write(&path, "\n".repeat(20000)).unwrap();
    let g = access.grant_file(path).unwrap();
    assert!(access.read(g).is_err());
}

#[test]
fn preserves_svg_preview_and_user_xattrs_on_save() {
    let root = Sandbox::new();
    let path = root.0.join("drawing.svg");
    fs::write(&path, "<svg>old</svg>").unwrap();
    let cpath = std::ffi::CString::new(path.as_os_str().as_encoded_bytes()).unwrap();
    let attr = c"user.agent-harness-test";
    let value = b"kept";
    let set = unsafe {
        libc::setxattr(
            cpath.as_ptr(),
            attr.as_ptr(),
            value.as_ptr().cast(),
            value.len(),
            0,
        )
    };
    assert_eq!(set, 0, "test filesystem must support user xattrs");
    let mut access = FileAccess::default();
    let grant = access.grant_file(path.clone()).unwrap();
    let original = access.read(grant.clone()).unwrap();
    assert_eq!(original["image"]["mime"], "image/svg+xml");
    assert_eq!(original["content"], "<svg>old</svg>");
    access.write(json!({"fileId":grant["fileId"],"content":"<svg>new</svg>","expectedVersion":original["version"]})).unwrap();
    let mut buffer = [0u8; 32];
    let length = unsafe {
        libc::getxattr(
            cpath.as_ptr(),
            attr.as_ptr(),
            buffer.as_mut_ptr().cast(),
            buffer.len(),
        )
    };
    assert_eq!(length, 4);
    assert_eq!(&buffer[..4], value);
    assert_eq!(fs::read_to_string(path).unwrap(), "<svg>new</svg>");
}

#[test]
fn refuses_fifo_without_blocking_and_rejects_malformed_utf16() {
    let root = Sandbox::new();
    let fifo = root.0.join("pipe");
    let cfifo = std::ffi::CString::new(fifo.as_os_str().as_encoded_bytes()).unwrap();
    assert_eq!(unsafe { libc::mkfifo(cfifo.as_ptr(), 0o600) }, 0);
    let mut access = FileAccess::default();
    assert!(access.grant_file(fifo).is_err());
    let path = root.0.join("bad.txt");
    fs::write(&path, [255, 254, 0, 216]).unwrap();
    let grant = access.grant_file(path).unwrap();
    assert!(access.read(grant).is_err());
}

#[test]
fn concurrent_stale_saves_do_not_replace_a_committed_edit() {
    let root = Sandbox::new();
    let path = root.0.join("edit.txt");
    fs::write(&path, "original").unwrap();
    let mut access = FileAccess::default();
    let grant = access.grant_file(path.clone()).unwrap();
    let version = access.read(grant.clone()).unwrap()["version"].clone();
    let access = std::sync::Arc::new(std::sync::Mutex::new(access));
    let barrier = std::sync::Arc::new(std::sync::Barrier::new(3));
    let workers: Vec<_> = ["first", "second"]
        .into_iter()
        .map(|content| {
            let access = access.clone();
            let barrier = barrier.clone();
            let grant = grant.clone();
            let version = version.clone();
            std::thread::spawn(move || {
                barrier.wait();
                access.lock().unwrap().write(
                    json!({"fileId":grant["fileId"],"expectedVersion":version,"content":content}),
                )
            })
        })
        .collect();
    barrier.wait();
    let results: Vec<_> = workers.into_iter().map(|t| t.join().unwrap()).collect();
    assert_eq!(results.iter().filter(|r| r.is_ok()).count(), 1);
    let content = fs::read_to_string(path).unwrap();
    assert!(content == "first" || content == "second");
    assert_eq!(fs::read_dir(&root.0).unwrap().count(), 1);
}

#[test]
fn terminal_changes_invalidate_only_the_affected_directory_listing() {
    let root = Sandbox::new();
    fs::create_dir(root.0.join("src")).unwrap();
    let mut access = FileAccess::default();
    let grant = access.grant_workspace(root.0.clone()).unwrap();
    let id = grant["workspaceId"].as_str().unwrap();
    let root_version = grant["listingVersion"].as_str().unwrap();
    let mut nested = access.list_directory(id, "src").unwrap();

    for (command, expected) in [
        ("touch src/third.py", Some("src/third.py")),
        ("mv src/third.py src/renamed.py", Some("src/renamed.py")),
        ("rm src/renamed.py", None),
    ] {
        let old_version = nested["listingVersion"].as_str().unwrap().to_owned();
        assert!(Command::new("/bin/sh").arg("-c").arg(command).current_dir(&root.0).status().unwrap().success());
        nested = access.list_directory_if_changed(id, "src", Some(&old_version)).unwrap();
        let paths = nested["entries"].as_array().unwrap();
        assert_eq!(paths.len(), usize::from(expected.is_some()));
        assert_eq!(paths.first().and_then(|entry| entry["relativePath"].as_str()), expected);
        assert_eq!(access.list_directory_if_changed(id, "", Some(root_version)).unwrap()["unchanged"], true);
    }

    assert!(Command::new("touch").arg("root.py").current_dir(&root.0).status().unwrap().success());
    let latest = access.list_directory_if_changed(id, "", Some(root_version)).unwrap();
    assert!(latest["entries"].as_array().unwrap().iter().any(|entry| entry["relativePath"] == "root.py"));
    assert_eq!(access.list_directory_if_changed(id, "", latest["listingVersion"].as_str()).unwrap()["unchanged"], true);
}
