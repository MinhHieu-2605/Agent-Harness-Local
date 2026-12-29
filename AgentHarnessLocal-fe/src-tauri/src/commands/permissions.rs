// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: UI chỉ preflight/duyệt; không có IPC thực thi hoặc nhận mode/root ===
use crate::{
    services::permissions::{policy_rows, Action, PermissionGate, PolicyRow, Preview},
    NativeState,
};
use serde::Deserialize;
use tauri::{AppHandle, Manager, Webview};
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct CheckRequest {
    session_id: String,
    action: Action,
}
#[tauri::command]
pub(super) fn permission_policy(window: Webview) -> Result<Vec<PolicyRow>, String> {
    super::allowed(&window)?;
    Ok(policy_rows())
}

#[tauri::command]
pub(super) async fn permission_check(
    window: Webview,
    app: AppHandle,
    request: CheckRequest,
) -> Result<Preview, String> {
    super::allowed(&window)?;
    let owner = window.label().to_owned();
    tauri::async_runtime::spawn_blocking(move || {
        app.state::<PermissionGate>().prepare(
            &app.state::<NativeState>().store,
            &owner,
            &request.session_id,
            request.action,
        )
    })
    .await
    .map_err(|e| e.to_string())?
}
#[tauri::command]
pub(super) async fn permission_respond(
    window: Webview,
    app: AppHandle,
    request_id: String,
    allow: bool,
) -> Result<(), String> {
    super::allowed(&window)?;
    let owner = window.label().to_owned();
    tauri::async_runtime::spawn_blocking(move || {
        app.state::<PermissionGate>().resolve(
            &app.state::<NativeState>().store,
            &owner,
            &request_id,
            allow,
        )
    })
    .await
    .map_err(|e| e.to_string())?
}
pub fn owner_closed(app: &AppHandle, owner: &str) {
    if let Some(gate) = app.try_state::<PermissionGate>() {
        gate.invalidate_owner(owner);
    }
}
