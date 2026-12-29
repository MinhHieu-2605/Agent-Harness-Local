// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Chat và agent chỉ từ UI tin cậy ===
use super::allowed;
use crate::{
    services::agent::AgentModel,
    services::colab_mcp::ColabMcp,
    services::models::{
        chat_compaction, model_timeout,
        chat_runtime::{wait_for_reply, ChatRuntime},
        chat_types::{ChatBegin, ChatJob, ChatPartial, ChatReply, ChatTarget},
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
    let target = tauri::async_runtime::spawn_blocking(move || {
        let state = worker.state::<NativeState>();
        state.store.load_session(&session).map_err(|_| {
            ProbeError::new(
                "session",
                "Could not load this chat. Reopen it and try again.",
            )
        })?;
        if let Some(selected) = worker.state::<ColabMcp>().resolve(&model) {
            worker.state::<ColabMcp>().connection_generation().map(|generation| ChatTarget::Colab(generation, selected))
        } else {
            state.store.model_endpoint(&model).map(ChatTarget::Endpoint)
        }
    })
    .await
    .map_err(|_| internal())??;
    if let ChatTarget::Endpoint(endpoint) = &target {
        validation::connection(&endpoint.connection)?;
    }
    if request.thinking && matches!(&target, ChatTarget::Endpoint(endpoint) if !endpoint.supports_thinking) {
        return Err(ProbeError::new(
            "thinking",
            "This model does not support the selected Thinking setting.",
        ));
    }
    let ssh = if let Some(id) = request.ssh_session_id.as_deref() {
        if window.label() != "main" {
            return Err(ProbeError::new("permission", "Open SSH in the main window."));
        }
        identity(id)?;
        let session = app.state::<super::terminal::TerminalRuntime>().sessions.get(id)
            .ok().filter(|session| session.authenticated_ssh())
            .ok_or_else(|| ProbeError::new("ssh_unavailable", "Connect to the selected SSH server before sending."))?;
        Some(session)
    } else {
        None
    };
    app.state::<ChatRuntime>().begin(
        window.label(),
        &request.session_id,
        &request.request_id,
        target,
        request.thinking,
        ssh,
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
    resume_message_id: Option<String>,
) -> Result<ChatReply, ProbeError> {
    permit(&window)?;
    let (target, thinking, cancel, ssh) =
        app.state::<ChatRuntime>()
            .take(window.label(), &session_id, &request_id)?;
    let source_session = session_id.clone();
    let owner = window.label().to_string();
    let publish_app = app.clone();
    let publish_id = source_session.clone();
    let publish_request = request_id.clone();
    let publish_owner = owner.clone();
    let updates: crate::services::agent::Publisher = std::sync::Arc::new(move |update| {
        let runtime = publish_app.state::<ChatRuntime>();
        let partial = match update {
            crate::services::agent::AgentUpdate::StepStarted(step) => {
                runtime.start_step(&publish_owner, &publish_id, &publish_request, step)
            }
            crate::services::agent::AgentUpdate::StepTiming(ms, trace) => {
                runtime.finish_step(&publish_owner, &publish_id, &publish_request, ms, trace)
            }
            crate::services::agent::AgentUpdate::RollbackResponse(bytes) => {
                runtime.rollback_response(&publish_owner, &publish_id, &publish_request, bytes)
            }
            crate::services::agent::AgentUpdate::Text(delta) => {
                runtime.append(&publish_owner, &publish_id, &publish_request, delta)
            }
            crate::services::agent::AgentUpdate::PromptDocuments(documents) => {
                runtime.set_prompt_documents(&publish_owner, &publish_id, &publish_request, documents)
            }
            crate::services::agent::AgentUpdate::Activities(items) => {
                runtime.set_activities(&publish_owner, &publish_id, &publish_request, items)
            }
            crate::services::agent::AgentUpdate::WorkspaceChanged {
                project_id,
                relative_parent,
            } => {
                let _ = publish_app.emit_to(
                    EventTarget::webview("main"),
                    "workspace-changed",
                    serde_json::json!({"projectId":project_id,"relativeParent":relative_parent}),
                );
                None
            }
        };
        if let Some(partial) = partial {
            publish(&publish_app, partial);
        }
    });
    let result = wait_for_reply(cancel, async {
        let state = app.state::<NativeState>();
        let colab = app.state::<ColabMcp>();
        let timeout_seconds = model_timeout::configured(&state.store)?;
        let model = match &target {
            ChatTarget::Endpoint(endpoint) => AgentModel::Endpoint(endpoint, timeout_seconds),
            ChatTarget::Colab(generation, selected) => AgentModel::Colab(&colab, *generation, selected.view(), timeout_seconds),
        };
        let chat_compaction::PreparedChat { parent, turns, web_resume, history_store } = chat_compaction::prepare(
            &state.store, &source_session, model, regenerate_message_id.as_deref(),
        ).await?;
        app.state::<ChatRuntime>()
            .set_parent(&owner, &source_session, &request_id, parent.clone())?;
        let gate = app.state::<crate::services::permissions::PermissionGate>();
        let runtime = app.state::<crate::services::agent::runtime::AgentRuntime>();
        crate::services::agent::run_chat(
            &state.store,
            &gate,
            &runtime,
            &owner,
            &source_session,
            &request_id,
            model,
            &turns,
            thinking,
            updates,
            history_store,
            web_resume.filter(|saved| Some(&saved.message_id) == resume_message_id.as_ref()),
            Some((&parent, resume_message_id.as_deref())),
            ssh,
        )
        .await
    })
    .await;
    if let Some(partial) =
        app.state::<ChatRuntime>()
            .partial(window.label(), &source_session, &request_id)
    {
        publish(&app, partial);
    }
    result
}

#[tauri::command]
pub(super) async fn chat_cancel(
    window: Webview,
    app: AppHandle,
    session_id: String,
    request_id: String,
) -> Result<Option<ChatPartial>, ProbeError> {
    permit(&window)?;
    let worker = app.clone();
    let owner = window.label().to_string();
    let source = session_id.clone();
    let request = request_id.clone();
    tauri::async_runtime::spawn_blocking(move || {
        super::agent::cancel_session(&worker, &owner, &source, Some(&request))
    })
    .await
    .map_err(|_| internal())?;
    let partial = app
        .state::<ChatRuntime>()
        .abort(window.label(), &session_id, &request_id)?;
    notify(&app);
    Ok(partial)
}
#[tauri::command]
pub(super) async fn chat_release(
    window: Webview,
    app: AppHandle,
    session_id: String,
    request_id: String,
) -> Result<(), ProbeError> {
    permit(&window)?;
    let worker = app.clone();
    let owner = window.label().to_string();
    let source = session_id.clone();
    let request = request_id.clone();
    tauri::async_runtime::spawn_blocking(move || {
        super::agent::cancel_session(&worker, &owner, &source, Some(&request))
    })
    .await
    .map_err(|_| internal())?;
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
    let app = app.clone();
    let owner = owner.to_string();
    tauri::async_runtime::spawn_blocking(move || owner_closed_blocking(&app, &owner));
}
pub(crate) fn shutdown(app: &AppHandle) {
    for owner in ["main", "chat"] {
        owner_closed_blocking(app, owner);
    }
}
fn owner_closed_blocking(app: &AppHandle, owner: &str) {
    super::agent::owner_closed(app, owner);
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
pub(crate) fn publish(app: &AppHandle, partial: ChatPartial) {
    for label in ["main", "chat"] {
        let _ = app.emit_to(EventTarget::webview(label), "chat-stream", &partial);
    }
}
