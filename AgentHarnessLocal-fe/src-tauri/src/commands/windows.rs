// Native commands: validate the calling window before entering services/storage.
use super::allowed;
use crate::NativeState;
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
    if target == "code-window" {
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
pub(super) fn open_model_settings(window:Webview,app:AppHandle)->Result<(),String>{
    allowed(&window)?;
    let main=app.get_webview_window("main").ok_or("Main window is closed")?;
    app.emit_to("main","open-model-settings",()).map_err(|error|error.to_string())?;
    main.unminimize().map_err(|error|error.to_string())?;
    main.show().map_err(|error|error.to_string())?;
    main.set_focus().map_err(|error|error.to_string())
}
