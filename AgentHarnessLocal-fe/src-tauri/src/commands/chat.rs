// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Chat một lượt, chỉ từ UI tin cậy; không gọi công cụ/agent ===
use super::allowed;
use crate::{
    services::models::{
        chat_history, chat_network,
        chat_runtime::{wait_for_reply, ChatRuntime},
        chat_types::{ChatBegin, ChatJob, ChatPartial, ChatReply},
        types::ProbeError,
        validation,
    },
    NativeState,
};
use tauri::{AppHandle, Emitter, EventTarget, Manager, Webview};
fn permit(window: &Webview) -> Result<(), ProbeError> {
    allowed(window)
        .map_err(|_| ProbeError::new("permission", "This window cannot send model requests."))
}
fn notify(app: &AppHandle) {
    let _ = app.emit("chat-jobs-changed", app.state::<ChatRuntime>().snapshot());
}
fn identity(value: &str) -> Result<(), ProbeError> {
    if value.is_empty()
        || value.len() > 128
        || !value
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-')
    {
        return Err(ProbeError::new("session", "Invalid chat identity."));
    }
    Ok(())
}
#[tauri::command]
pub(super) async fn chat_begin(
    window: Webview,
    app: AppHandle,
    request: ChatBegin,
) -> Result<(), ProbeError> {
    permit(&window)?;
    identity(&request.session_id)?;
    identity(&request.request_id)?;
    let worker = app.clone();
    let session = request.session_id.clone();
    let model = request.model_id.clone();
    let endpoint = tauri::async_runtime::spawn_blocking(move || {
        let state = worker.state::<NativeState>();
        state.store.load_session(&session).map_err(|_| {
            ProbeError::new(
                "session",
                "Could not load this chat. Reopen it and try again.",
            )
        })?;
        state.store.model_endpoint(&model)
    })
    .await
    .map_err(|_| internal())??;
    validation::connection(&endpoint.connection)?;
    if request.thinking && !endpoint.supports_thinking {
        return Err(ProbeError::new(
            "thinking",
            "This model does not support the selected Thinking setting.",
        ));
    }
    app.state::<ChatRuntime>().begin(
        window.label(),
        &request.session_id,
        &request.request_id,
        endpoint,
        request.thinking,
    )?;
    notify(&app);
    Ok(())
}
#[tauri::command]
pub(super) async fn chat_generate(
    window: Webview,
    app: AppHandle,
    session_id: String,
    request_id: String,
    regenerate_message_id: Option<String>,
) -> Result<ChatReply, ProbeError> {
    permit(&window)?;
    let (endpoint, thinking, cancel) =
        app.state::<ChatRuntime>()
            .take(window.label(), &session_id, &request_id)?;
    let source_session = session_id.clone();
    let worker = app.clone();
    let (messages, parent) = tauri::async_runtime::spawn_blocking(move || {
        let value = worker
            .state::<NativeState>()
            .store
            .load_session(&session_id)
            .map_err(|_| {
                ProbeError::new(
                    "session",
                    "Could not load this chat. Reopen it and try again.",
                )
            })?;
        let parent = value
            .get("messages")
            .and_then(serde_json::Value::as_array)
            .and_then(|items| {
                items.iter().rev().find(|item| {
                    item.get("role").and_then(serde_json::Value::as_str) == Some("user")
                })
            })
            .and_then(|item| item.get("id"))
            .and_then(serde_json::Value::as_str)
            .ok_or_else(internal)?
            .to_string();
        Ok((
            chat_history::for_generation(&value, regenerate_message_id.as_deref())?,
            parent,
        ))
    })
    .await
    .map_err(|_| internal())??;
    app.state::<ChatRuntime>()
        .set_parent(window.label(), &source_session, &request_id, parent)?;
    let owner = window.label().to_string();
    let publish_app = app.clone();
    let publish_id = source_session.clone();
    let publish_request = request_id.clone();
    let mut result = wait_for_reply(
        cancel,
        chat_network::send_stream(&endpoint, &messages, thinking, move |delta| {
            if let Some(partial) = publish_app.state::<ChatRuntime>().append(
                &owner,
                &publish_id,
                &publish_request,
                delta,
            ) {
                publish(&publish_app, partial);
            }
        }),
    )
    .await;
    if let Some(partial) =
        app.state::<ChatRuntime>()
            .partial(window.label(), &source_session, &request_id)
    {
        if let Ok(reply) = result.as_mut() {
            reply.thinking_ms = partial.thinking_ms;
        }
        publish(&app, partial);
    }
    result
}
#[tauri::command]
pub(super) fn chat_cancel(
    window: Webview,
    app: AppHandle,
    session_id: String,
    request_id: String,
) -> Result<Option<ChatPartial>, ProbeError> {
    permit(&window)?;
    let partial = app
        .state::<ChatRuntime>()
        .abort(window.label(), &session_id, &request_id)?;
    notify(&app);
    Ok(partial)
}
#[tauri::command]
pub(super) fn chat_release(
    window: Webview,
    app: AppHandle,
    session_id: String,
    request_id: String,
) -> Result<(), ProbeError> {
    permit(&window)?;
    app.state::<ChatRuntime>()
        .cancel(window.label(), &session_id, &request_id)?;
    notify(&app);
    Ok(())
}

#[tauri::command]
pub(super) fn chat_state(window: Webview, app: AppHandle) -> Result<Vec<ChatJob>, ProbeError> {
    permit(&window)?;
    Ok(app.state::<ChatRuntime>().snapshot())
}
pub fn owner_closed(app: &AppHandle, owner: &str) {
    let partials = app.state::<ChatRuntime>().cancel_owner(owner);
    for partial in partials {
        if app
            .state::<NativeState>()
            .store
            .save_interrupted_chat(&partial)
            .unwrap_or(false)
        {
            super::notify(app, owner, Some(&partial.session_id));
        }
    }
    notify(app);
}
fn internal() -> ProbeError {
    ProbeError::new("internal", "Could not get a model response.")
}

// Chỉ gửi văn bản tới hai webview UI tin cậy; không phát nội dung chat tới browser preview/website.
fn publish(app: &AppHandle, partial: ChatPartial) {
    for label in ["main", "chat"] {
        let _ = app.emit_to(EventTarget::webview(label), "chat-stream", &partial);
    }
}
