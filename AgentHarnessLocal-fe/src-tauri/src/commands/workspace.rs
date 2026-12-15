// Native commands: validate the calling window before entering services/storage.
use super::{allowed, blocking};
use serde_json::{json, Value};
use tauri::{AppHandle, Webview};
use tauri_plugin_dialog::DialogExt;

#[tauri::command]
pub(super) async fn folder_pick(window: Webview, app: AppHandle) -> Result<Value, String> {
    allowed(&window)?;
    let picker = app.dialog().file().set_parent(&window.window());
    let selected = tauri::async_runtime::spawn_blocking(move || picker.blocking_pick_folder())
        .await
        .map_err(|e| e.to_string())?;
    let Some(path) = selected else {
        return Ok(Value::Null);
    };
    let path = path.into_path().map_err(|e| e.to_string())?;
    blocking(app, move |s| {
        s.files
            .lock()
            .map_err(|_| "File access is busy")?
            .grant_workspace(path)
    })
    .await
}
#[tauri::command]
pub(super) async fn file_pick(window: Webview, app: AppHandle) -> Result<Value, String> {
    allowed(&window)?;
    let picker = app.dialog().file().set_parent(&window.window());
    let selected = tauri::async_runtime::spawn_blocking(move || picker.blocking_pick_file())
        .await
        .map_err(|e| e.to_string())?;
    let Some(path) = selected else {
        return Ok(Value::Null);
    };
    let path = path.into_path().map_err(|e| e.to_string())?;
    blocking(app, move |s| {
        s.files
            .lock()
            .map_err(|_| "File access is busy")?
            .grant_file(path)
    })
    .await
}
#[tauri::command]
pub(super) async fn workspace_reopen(
    window: Webview,
    app: AppHandle,
    project_id: String,
) -> Result<Value, String> {
    allowed(&window)?;
    blocking(app, move |s| {
        let root = s.store.get_project_root(&project_id)?;
        s.files
            .lock()
            .map_err(|_| "File access is busy")?
            .grant_workspace(root)
    })
    .await
}
#[tauri::command]
pub(super) async fn workspace_list(
    window: Webview,
    app: AppHandle,
    request: Value,
) -> Result<Value, String> {
    allowed(&window)?;
    blocking(app, move |s| {
        let id = request
            .get("workspaceId")
            .and_then(Value::as_str)
            .ok_or("Choose a folder first.")?;
        let relative = request
            .get("relativePath")
            .and_then(Value::as_str)
            .unwrap_or("");
        s.files
            .lock()
            .map_err(|_| "File access is busy")?
            .list_directory_if_changed(
                id,
                relative,
                request.get("listingVersion").and_then(Value::as_str),
            )
    })
    .await
}
#[tauri::command]
pub(super) async fn workspace_mutate(window: Webview, app: AppHandle, request: Value) -> Result<Value, String> {
    allowed(&window)?;
    if window.label() != "main" {
        return Err("Open the workspace in the main window.".into());
    }
    blocking(app, move |s| {
        s.files.lock().map_err(|_| "File access is busy")?.mutate_workspace_entry(request)?;
        Ok(Value::Null)
    }).await
}
#[tauri::command]
pub(super) async fn workspace_transfer(window: Webview, app: AppHandle, request: Value) -> Result<Value, String> {
    allowed(&window)?;
    if window.label() != "main" {
        return Err("Open the workspace in the main window.".into());
    }
    blocking(app, move |s| s.files.lock().map_err(|_| "File access is busy")?
        .transfer_workspace_entry(request)).await
}
#[tauri::command]
pub(super) async fn file_read(
    window: Webview,
    app: AppHandle,
    request: Value,
) -> Result<Value, String> {
    allowed(&window)?;
    Ok(
        match blocking(app, move |s| {
            s.files
                .lock()
                .map_err(|_| "File access is busy")?
                .read(request)
        })
        .await
        {
            Ok(Value::Object(mut data)) => {
                data.insert("ok".into(), json!(true));
                Value::Object(data)
            }
            Ok(_) => json!({"ok":false,"error":"Invalid file result"}),
            Err(error) => json!({"ok":false,"error":error}),
        },
    )
}
#[tauri::command]
pub(super) async fn file_write(
    window: Webview,
    app: AppHandle,
    request: Value,
) -> Result<Value, String> {
    allowed(&window)?;
    Ok(
        match blocking(app, move |s| {
            s.files
                .lock()
                .map_err(|_| "File access is busy")?
                .write(request)
        })
        .await
        {
            Ok(Value::Object(mut data)) => {
                data.insert("ok".into(), json!(true));
                Value::Object(data)
            }
            Ok(_) => json!({"ok":false,"error":"Invalid file result"}),
            Err(error) => json!({"ok":false,"error":error}),
        },
    )
}
