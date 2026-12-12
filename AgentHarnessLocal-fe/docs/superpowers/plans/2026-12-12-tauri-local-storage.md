# Tauri Linux + Local Storage Implementation Plan

> Execute the independent Rust storage and filesystem domains in parallel under dispatching-parallel-agents; parent integrates desktop and FE. Final independent review before delivery.

Goal: Linux Tauri/Rust app in src-tauri beside src; durable per-machine sessions/projects, lazy per-session bodies and directory children. No AI/server.
Architecture: React keeps UI; narrow window.desktop adapter invokes fixed Rust commands; Rust owns filesystem grants and app_data_dir/index.sqlite + session JSON records. Artifacts/cache outside repo, data outside install/build.
Spec: User accepted the Rust desktop layer inside FE/src-tauri, 9 src dirs unchanged, offline local storage, preserve updates, no eager loading all chat bodies/folder trees.
Constraints: retain English UI and existing functionality; no deleting source project files; root access unavailable; no git repository; TDD substantive regressions; no extra BE server.

Interfaces:
- FileAccess service: pick/grant canonical roots -> workspaceId, shallow entries; list_directory(workspaceId,relativePath), read_file/write_file requests match existing camelCase bridge. reopen_project loads trusted root from Storage by projectId, never arbitrary renderer path. Traversal/outside symlink and binary-save guards remain.
- Storage: Store::open(PathBuf); bootstrap()->JSON {folders:[],sessions:[metadata],activeSessionId:null,activeProjectId:null,settings:{}}; save_session(Value), load_session(id), delete_session(id), save_project(Value), delete_project(id), save_state(Value); get_project_root(id)->PathBuf. Session metadata excludes draft/messages/attachments; each body stored atomically sessions/<id>.json; index SQLite transactions, tombstone delete, opaque safe IDs.
- Rust commands: storage_bootstrap, storage_load_session {id}, storage_save_session {session}, storage_delete_session {id}, storage_save_project {project}, storage_save_state {state}; file_pick, folder_pick, workspace_list {request}, workspace_reopen {projectId}, file_read {request}, file_write {request}. Returns errors as rejected invokes except read/write {ok,...}.
- Persistence projects {id,title,rootPath?}; payload files encoded in attachments only when session hydrated; body save debounce/flush, no startup re-save empty stubs. Bootstrap metadata separate from body. ID UUIDs. Retain browser/Electron fallback until native integration verified.

Tasks:
- [x] Storage domain: regression RED/GREEN, migrations, per-record atomic saves, deletion/reopen and malformed ID tests.
- [x] Rust filesystem: capability scope/shallow tree, decode/image/save safety, conflict/atomic tests.
- [x] Platform: local Linux sysroot, Tauri config/build, fixed IPC and native window controls/chat windows, cache settings.
- [x] FE persistence: metadata bootstrap/session lazy hydration, mutation writes/close flush, project roots lazily reopen, settings.
- [ ] Full FE/Rust tests, real Linux startup, app update and independent review.

Ruling: Rust build directory at ~/.cache/agent-harness-local/rust-target on roomy home disk. Linux development libraries extracted to app-specific build sysroot rather than system sudo, if available.


## Verification ledger
- Rust:18 tests pass (7 filesystem +11 storage), observed regression RED/GREEN; covers canonical scope/symlink/FIFO, encoding/images/atomic saves/metadata, disk reopen/CAS/tombstones/metadata boot/GC/partial state/schema-forward guard/private permissions.
- Frontend:78 Node tests pass; real React Electron hook lifecycle integration passes selected-only hydrate, typed-before-load, failed hydrate protection, remote deletion/conflict recovery, pending rename, close-drain. This is not a Tauri GUI test.
- Independent review found and verified fixes for late-close edits, whole-session overwrite, tombstone retry deadlock, and child replacement races. Windows frozen during flush and parent awaits real destroy acknowledgment; no P1 remains in reviewed flow.
- Native release/deb build succeeds. Final package4.22MiB SHA matches output, ELF build ID matches Cargo release (bundler patches format bytes), licenses included; no user database bundled.
- Ruling: default artifact deb on Ubuntu. Optional AppImage local-SDK-only linuxdeploy path fails; requires normally installed GTK development SDK. Legacy Electron remains dev/test fallback, not in Tauri package.
- External runtime blocker: system libwebkit2gtk-4.1-0 missing. Native WebKit test attempted and failed on missing WebKitNetworkProcess. sudo blocked by no_new_privileges. User manual terminal install required; no native GUI or desktop restart pass claimed. Existing Desktop launcher left working/unchanged.
- Cache at ~/.cache/agent-harness-local/rust-target, outside source disk. Dev debug/incremental disabled; unnecessary cdylib/staticlib outputs removed; desktop:clean affects dev artifacts only. Owned obsolete /tmp packaging outputs cleaned, not source/user data.
