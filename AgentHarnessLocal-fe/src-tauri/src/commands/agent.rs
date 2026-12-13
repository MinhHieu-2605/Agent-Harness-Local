// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Chỉ chủ lượt chat còn hoạt động được trả lời thẻ phê duyệt ===
use crate::{
    services::{
        agent::runtime::{AgentJob, AgentRuntime},
        models::{chat_runtime::ChatRuntime, types::ProbeError},
        permissions::PermissionGate,
    },
    NativeState,
};
use tauri::{AppHandle, Emitter, EventTarget, Manager, Webview};
#[tauri::command]
pub(super) async fn agent_respond(
    window: Webview,
    app: AppHandle,
    session_id: String,
    request_id: String,
    activity_id: String,
    allow: bool,
) -> Result<(), ProbeError> {
    super::allowed(&window).map_err(|_| {
        ProbeError::new(
            "approval_unavailable",
            "This window cannot approve agent operations.",
        )
    })?;
    let owner = window.label().to_string();
    tauri::async_runtime::spawn_blocking(move || {
        app.state::<AgentRuntime>()
            .respond(
                &app.state::<NativeState>().store,
                &app.state::<PermissionGate>(),
                &owner,
                &session_id,
                &request_id,
                &activity_id,
                allow,
            )
            .map_err(|_| {
                ProbeError::new(
                    "stale_approval",
                    "This approval is no longer pending or its scope has changed.",
                )
            })
    })
    .await
    .map_err(|_| {
        ProbeError::new(
            "approval_unavailable",
            "Approval is temporarily unavailable.",
        )
    })?
}
#[tauri::command]
pub(super) fn agent_recoverable_deletions(
    window: Webview,
    app: AppHandle,
    session_id: String,
) -> Result<Vec<String>, String> {
    super::allowed(&window)?;
    Ok(app.state::<AgentRuntime>().recoverable_deletions(
        &app.state::<NativeState>().store,
        &app.state::<PermissionGate>(),
        &session_id,
    ))
}

#[tauri::command]
pub(super) async fn agent_undo_deletion(
    window: Webview,
    app: AppHandle,
    session_id: String,
    activity_id: String,
) -> Result<(), ProbeError> {
    super::allowed(&window)
        .map_err(|_| ProbeError::new("undo_unavailable", "Undo is unavailable."))?;
    tauri::async_runtime::spawn_blocking(move || {
        let (project_id, relative_parent) = app
            .state::<AgentRuntime>()
            .undo_deletion(
                &app.state::<NativeState>().store,
                &app.state::<PermissionGate>(),
                &session_id,
                &activity_id,
            )
            .map_err(|code| ProbeError::new(code, "Could not restore the file."))?;
        let _ = app.emit_to(
            EventTarget::webview("main"),
            "workspace-changed",
            serde_json::json!({"projectId":project_id,"relativeParent":relative_parent}),
        );
        Ok(())
    })
    .await
    .map_err(|_| ProbeError::new("undo_failed", "Could not restore the file."))?
}
fn publish(app: &AppHandle, job: &AgentJob) {
    if let Some(partial) = app.state::<ChatRuntime>().set_activities(
        &job.owner,
        &job.session_id,
        &job.request_id,
        job.activities(),
    ) {
        super::chat::publish(app, partial);
    }
}
pub fn cancel_session(app: &AppHandle, owner: &str, session: &str, request: Option<&str>) {
    if let Some(runtime) = app.try_state::<AgentRuntime>() {
        if let Some(job) =
            runtime.cancel_session(&app.state::<PermissionGate>(), owner, session, request)
        {
            publish(app, &job);
        }
    }
}
pub fn deleted_session(app: &AppHandle, session: &str) {
    if let Some(runtime) = app.try_state::<AgentRuntime>() {
        if let Some(job) = runtime.cancel_any_session(&app.state::<PermissionGate>(), session) {
            publish(app, &job);
        }
        runtime.forget_deletions(session);
    }
}
pub fn owner_closed(app: &AppHandle, owner: &str) {
    if let Some(runtime) = app.try_state::<AgentRuntime>() {
        for job in runtime.cancel_owner(&app.state::<PermissionGate>(), owner) {
            publish(app, &job);
        }
    }
}

// Store calls this only after committing a scope change and releasing its lock.
pub fn scope_changed(app: &AppHandle, session: &str) {
    if let Some(runtime) = app.try_state::<AgentRuntime>() {
        if let Some(job) = runtime.cancel_any_session(&app.state::<PermissionGate>(), session) {
            publish(app, &job);
            if let Ok(Some(partial)) =
                app.state::<ChatRuntime>()
                    .abort(&job.owner, &job.session_id, &job.request_id)
            {
                super::chat::publish(app, partial);
            }
            let _ = app.emit("chat-jobs-changed", app.state::<ChatRuntime>().snapshot());
        }
    }
}
