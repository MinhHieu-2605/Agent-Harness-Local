// Native commands: validate the calling window before entering services/storage.
use super::allowed;
use crate::{config::COLAB_MCP_CACHE, services::{colab_mcp::{self, ColabMcp}, models::model_timeout}, NativeState};
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, Manager, State, WebviewUrl, Webview, WebviewWindowBuilder};

#[tauri::command]
pub(super) fn system_theme(window: Webview) -> Result<String, String> {
    super::allowed_ui(&window)?;
    #[cfg(target_os = "linux")]
    {
        use gtk::prelude::GtkSettingsExt;
        if let Some(settings) = gtk::Settings::default() {
            let name = settings.gtk_theme_name().unwrap_or_default().to_ascii_lowercase();
            let dark = settings.is_gtk_application_prefer_dark_theme() || name.ends_with("dark");
            return Ok(if dark { "dark" } else { "light" }.into());
        }
    }
    window.window().theme().map(|theme| if theme == tauri::Theme::Dark { "dark" } else { "light" }.into()).map_err(|error|error.to_string())
}

#[tauri::command]
pub(super) fn window_action(
    window: Webview,
    app: AppHandle,
    target: String,
    action: String,
) -> Result<Value, String> {
    if matches!(target.as_str(), "code-window" | "memory-window") {
        if window.label() != target || window.window().label() != target {
            return Err("Invalid window target".into());
        }
    } else {
        allowed(&window)?;
        if target != "main" && target != "chat" || window.label() == "chat" && target != "chat" {
            return Err("Invalid window target".into());
        }
    }
    let view = app.get_window(&target).ok_or("Window is closed")?;
    match action.as_str(){"minimize"=>view.minimize(),"maximize"=>if view.is_maximized().map_err(|e|e.to_string())? {view.unmaximize()} else {view.maximize()},"close"=>view.close(),"state"=>return Ok(json!({"target":target,"isMaximized":view.is_maximized().map_err(|e|e.to_string())?})),_=>return Err("Invalid window action".into())}.map_err(|e|e.to_string())?;
    Ok(Value::Null)
}
#[tauri::command]
pub(super) fn background_close_action(window: Webview, app: AppHandle) -> Result<&'static str, String> {
    allowed(&window)?;
    if window.label() != "main" {
        return Err("Run Apex Local in the background from the main window.".into());
    }
    let state = app.state::<NativeState>();
    let settings = state.store.ui_settings()?;
    if settings["allowBackgroundRunning"].as_bool() == Some(false) {
        return Ok("quit");
    }
    let targets = state.store.background_ssh_targets(&settings)?;
    let (keep_ssh, _) = app.state::<super::terminal::TerminalRuntime>().sessions.background_ssh(targets.as_deref())?;
    let can_hide = app.tray_by_id(crate::background::TRAY_ID).is_some()
        && (app.state::<ColabMcp>().has_live_connection() || keep_ssh);
    Ok(if can_hide { "hide" } else { "close" })
}

#[tauri::command]
pub(super) async fn hide_apex_in_background(window: Webview, app: AppHandle) -> Result<(), String> {
    allowed(&window)?;
    if window.label() != "main" {
        return Err("Run Apex Local in the background from the main window.".into());
    }
    let state = app.state::<NativeState>();
    let settings = state.store.ui_settings()?;
    let targets = state.store.background_ssh_targets(&settings)?;
    window.window().hide().map_err(|error| error.to_string())?;
    tauri::async_runtime::spawn_blocking(move || {
        let runtime = app.state::<super::terminal::TerminalRuntime>();
        let _change = runtime.ssh_profiles_change.lock().map_err(|_| "SSH is busy")?;
        let (_, disconnect) = runtime.sessions.background_ssh(targets.as_deref())?;
        for id in disconnect {
            runtime.sessions.close(&id, true)?;
        }
        Ok(())
    }).await.map_err(|error| error.to_string())?
}

#[tauri::command]
pub(super) fn exit_apex(window: Webview, app: AppHandle) -> Result<(), String> {
    allowed(&window)?;
    if window.label() != "main" {
        return Err("Quit Apex Local from the main window.".into());
    }
    app.exit(0);
    Ok(())
}

#[tauri::command]
pub(super) fn chat_exists(window: Webview, app: AppHandle) -> Result<bool, String> {
    allowed(&window)?;
    Ok(app.get_webview_window("chat").is_some())
}
#[tauri::command]
pub(super) fn chat_open(
    window: Webview,
    app: AppHandle,
    state: State<'_, NativeState>,
    session_id: String,
) -> Result<(), String> {
    allowed(&window)?;
    if window.label() != "main" {
        return Err("Open chats from the main window".into());
    }
    state.store.load_session(&session_id)?;
    if app.get_webview_window("chat").is_some() {
        return Err("The previous chat window is still closing. Please try again.".into());
    }
    let url = format!("index.html?chat={}", session_id);
    WebviewWindowBuilder::new(&app, "chat", WebviewUrl::App(url.into()))
        .title("Chat — Apex Local")
        .inner_size(900.0, 760.0)
        .min_inner_size(560.0, 480.0)
        .decorations(false)
        .build()
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub(super) fn ui_frame_rate(window:Webview,frame_rate:u16)->Result<(),String>{
    super::allowed_ui(&window)?;
    if !matches!(frame_rate,30|60|120){return Err("Unsupported UI frame rate.".into());}
    #[cfg(target_os="linux")]
    window.with_webview(move|view|crate::services::ui_rendering::configure(&view.inner(),frame_rate)).map_err(|error|error.to_string())?;
    Ok(())
}

// Chỉ người dùng từ UI tin cậy được đưa cửa sổ chính tới cài đặt mô hình.
#[tauri::command]
pub(super) fn open_model_settings(window:Webview,app:AppHandle,focus_colab:Option<bool>)->Result<(),String>{
    allowed(&window)?;
    let main=app.get_webview_window("main").ok_or("Main window is closed")?;
    app.emit_to("main","open-model-settings",focus_colab.unwrap_or_default()).map_err(|error|error.to_string())?;
    main.unminimize().map_err(|error|error.to_string())?;
    main.show().map_err(|error|error.to_string())?;
    main.set_focus().map_err(|error|error.to_string())
}

#[tauri::command]
pub(super) fn open_colab(window: Webview, notebook_id: Option<String>) -> Result<(), String> {
    allow_colab(&window)?;
    let url = colab_mcp::notebook_url(notebook_id.as_deref())?;
    open_colab_url(&url).map_err(str::to_owned)
}

fn open_colab_url(url: &str) -> Result<(), &'static str> {
    #[cfg(target_os = "linux")]
    {
        gtk::gio::AppInfo::launch_default_for_uri(
            url,
            None::<&gtk::gio::AppLaunchContext>,
        )
        .map_err(|_| "Could not open Google Colab in the default browser.")
    }
    #[cfg(not(target_os = "linux"))]
    {
        let _ = url;
        Err("Could not open Google Colab in the default browser.")
    }
}

fn allow_colab(window: &Webview) -> Result<(), String> {
    allowed(window)?;
    if window.label() != "main" {
        return Err("Open Google Colab from the main window.".into());
    }
    Ok(())
}

#[tauri::command]
pub(super) fn connect_colab(window: Webview, app: AppHandle, notebook_id: Option<String>, reconnect: Option<bool>, models: Option<Vec<colab_mcp::ModelConfig>>) -> Result<colab_mcp::Status, String> {
    allow_colab(&window)?;
    let cache = app.path().cache_dir().map_err(|_| "Could not start Colab MCP.")?.join(COLAB_MCP_CACHE);
    let launcher = app.clone();
    let selection = models.as_deref().map(colab_mcp::notebook_selection).transpose()
        .map_err(|_| "Invalid Colab model settings.")?;
    app.state::<ColabMcp>().start(cache, notebook_id.as_deref(), reconnect.unwrap_or_default(), selection, move |url| async move {
        let (send, receive) = tokio::sync::oneshot::channel();
        launcher.run_on_main_thread(move || {
            let _ = send.send(open_colab_url(&url));
        }).map_err(|_| "Could not open Google Colab in the default browser.")?;
        receive.await.map_err(|_| "Could not open Google Colab in the default browser.")?
    })
}

#[tauri::command]
pub(super) async fn colab_check_model(window: Webview, app: AppHandle, models: Option<Vec<colab_mcp::ModelConfig>>, sync_only: Option<bool>) -> Result<colab_mcp::Status, crate::services::models::types::ProbeError> {
    allow_colab(&window).map_err(|_| crate::services::models::types::ProbeError::new("permission", "This window cannot send model requests."))?;
    let colab = app.state::<ColabMcp>();
    let timeout_seconds = model_timeout::configured(&app.state::<NativeState>().store)?;
    if let Some(models) = models {
        if sync_only.unwrap_or(false) {
            let selection = colab_mcp::notebook_selection(&models)?;
            colab.model_request(Some(colab.connection_generation()?), json!({"syncSelection":selection}), Some(20)).await?;
        } else {
            colab.load(models).await?;
        }
    } else {
        let _ = colab.model_request(None, Value::Null, timeout_seconds).await;
    }
    Ok(colab.status())
}

#[tauri::command]
pub(super) fn colab_status(window: Webview, state: State<'_, ColabMcp>) -> Result<colab_mcp::Status, String> {
    allowed(&window)?;
    Ok(state.status())
}

#[tauri::command]
pub(super) async fn colab_model_info(window: Webview, repo: String) -> Result<Value, String> {
    allow_colab(&window)?;
    let failure = "Could not read public model metadata.";
    if !colab_mcp::valid_repo(&repo) { return Err(failure.into()); }
    let client = reqwest::Client::builder().timeout(std::time::Duration::from_secs(10))
        .redirect(reqwest::redirect::Policy::none()).build().map_err(|_| failure)?;
    // Chỉ đọc JSON công khai từ Hugging Face. Không tải trọng số hay mã của repo.
    async fn read(client: &reqwest::Client, repo: &str, file: &str) -> Option<Value> {
        let mut response = client.get(format!("https://huggingface.co/{repo}/raw/main/{file}"))
            .send().await.ok()?.error_for_status().ok()?;
        let mut bytes = Vec::new();
        while let Some(chunk) = response.chunk().await.ok()? {
            if bytes.len() + chunk.len() > 2_000_000 { return None; }
            bytes.extend_from_slice(&chunk);
        }
        serde_json::from_slice(&bytes).ok()
    }
    let (config, tokenizer) = tokio::join!(read(&client, &repo, "config.json"), read(&client, &repo, "tokenizer_config.json"));
    let config = config.ok_or(failure)?;
    let template = tokenizer.as_ref().and_then(|t| t["chat_template"].as_str()).unwrap_or("");
    Ok(json!({
        "context": config.get("max_position_embeddings").or_else(|| config.pointer("/text_config/max_position_embeddings")),
        "thinking": template.contains("enable_thinking"),
        "tools": template.contains("tools"),
    }))
}
