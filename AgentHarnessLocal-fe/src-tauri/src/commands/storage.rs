// Native commands: validate the calling window before entering services/storage.
use super::{allowed, blocking, notify};
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, Manager, Webview};

#[tauri::command]
pub(super) async fn storage_bootstrap(
    window: Webview,
    app: AppHandle,
) -> Result<Value, String> {
    allowed(&window)?;
    blocking(app, |s| s.store.bootstrap()).await
}
#[tauri::command]
pub(super) async fn storage_load_session(
    window: Webview,
    app: AppHandle,
    id: String,
) -> Result<Value, String> {
    allowed(&window)?;
    blocking(app, move |s| s.store.load_session(&id)).await
}
#[tauri::command]
pub(super) async fn storage_save_session(
    window: Webview,
    app: AppHandle,
    session: Value,
) -> Result<Value, String> {
    allowed(&window)?;
    if session.get("expectedRevision").is_none() {
        return Err("Session revision is required".into());
    }
    let revision = session
        .get("revision")
        .cloned()
        .ok_or("Session revision is required")?;
    let id = session.get("id").and_then(Value::as_str).map(str::to_owned);
    blocking(app.clone(), move |s| {
        s.store.save_session(session)?;
        Ok(Value::Null)
    })
    .await?;
    notify(&app, window.label(), id.as_deref());
    Ok(json!({"revision":revision}))
}
#[tauri::command]
pub(super) async fn storage_delete_session(
    window: Webview,
    app: AppHandle,
    id: String,
) -> Result<(), String> {
    allowed(&window)?;
    let changed = id.clone();
    blocking(app.clone(), move |s| {
        s.store.delete_session(&id)?;
        Ok(Value::Null)
    })
    .await?;
    app.state::<crate::services::models::chat_runtime::ChatRuntime>().cancel_session(&changed);
    let _=app.emit("chat-jobs-changed",app.state::<crate::services::models::chat_runtime::ChatRuntime>().snapshot());
    notify(&app, window.label(), Some(&changed));
    Ok(())
}
#[tauri::command]
pub(super) async fn storage_save_project(
    window: Webview,
    app: AppHandle,
    project: Value,
) -> Result<(), String> {
    allowed(&window)?;
    blocking(app.clone(), move |s| {
        let mut trusted = json!({"id":project.get("id"),"title":project.get("title")});
        if let Some(id) = project.get("workspaceId").and_then(Value::as_str) {
            let root = s
                .files
                .lock()
                .map_err(|_| "File access is busy")?
                .workspace_root(id)?;
            trusted["rootPath"] = json!(root);
        }
        s.store.save_project(trusted)?;
        Ok(Value::Null)
    })
    .await?;
    notify(&app, window.label(), None);
    Ok(())
}
#[tauri::command]
pub(super) async fn storage_save_state(
    window: Webview,
    app: AppHandle,
    state: Value,
) -> Result<(), String> {
    allowed(&window)?;
    let appearance_changed = state.get("settings").is_some_and(|settings| ["theme", "language", "dayStart", "nightStart", "frameRate", "motion", "modelCatalog"].iter().any(|key| settings.get(*key).is_some()));
    blocking(app.clone(), move |s| {
        s.store.save_state(state)?;
        Ok(Value::Null)
    })
    .await?;
    if appearance_changed {
        let _ = app.emit("preferences-changed", json!({"origin":window.label()}));
    }
    Ok(())
}
