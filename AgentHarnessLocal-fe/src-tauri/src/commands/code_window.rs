// Khung Code rời chỉ nhận trạng thái do cửa sổ chính cấp và gửi thao tác định danh.
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, Webview, WebviewUrl, WebviewWindowBuilder};

const LABEL: &str = "code-window";

#[derive(Default)]
pub struct CodeWindowState(Mutex<Option<Value>>);

#[derive(Clone, Deserialize, Serialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum CodeAction {
    Select { id: String },
    Close { id: String },
    Reload { id: String },
    Edit { id: String, draft: String, sequence: u64 },
    Save { id: String },
    Mode { mode: CodeMode },
    Dock,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum CodeMode { View, Edit }

fn from(window: &Webview, label: &str) -> Result<(), String> {
    if window.label() == label && window.window().label() == label { Ok(()) }
    else { Err("This window cannot control the code editor.".into()) }
}

#[tauri::command]
pub fn code_window_is_open(window: Webview, app: AppHandle) -> Result<bool, String> {
    from(&window, "main")?;
    Ok(app.get_webview_window(LABEL).is_some())
}

#[tauri::command]
pub async fn code_window_open(window: Webview, app: AppHandle) -> Result<(), String> {
    from(&window, "main")?;
    if let Some(other) = app.get_webview_window(LABEL) {
        other.unminimize().map_err(|error| error.to_string())?;
        return other.set_focus().map_err(|error| error.to_string());
    }
    WebviewWindowBuilder::new(&app, LABEL, WebviewUrl::App("index.html?code=1".into()))
        .title("Code — Apex Local")
        .inner_size(1000.0, 780.0)
        .min_inner_size(560.0, 440.0)
        .decorations(false)
        .disable_drag_drop_handler()
        .build().map_err(|error| error.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn code_window_publish(window: Webview, app: AppHandle, snapshot: Value) -> Result<(), String> {
    from(&window, "main")?;
    if app.get_webview_window(LABEL).is_none() { return Ok(()); }
    let state = app.state::<CodeWindowState>();
    state.0.lock().map_err(|_| "Code window is busy")?.replace(snapshot.clone());
    app.emit_to(LABEL, "code-window-snapshot", snapshot).map_err(|error| error.to_string())
}

#[tauri::command]
pub fn code_window_snapshot(window: Webview, app: AppHandle) -> Result<Option<Value>, String> {
    from(&window, LABEL)?;
    Ok(app.state::<CodeWindowState>().0.lock().map_err(|_| "Code window is busy")?.clone())
}

#[tauri::command]
pub fn code_window_action(window: Webview, app: AppHandle, action: CodeAction) -> Result<(), String> {
    from(&window, LABEL)?;
    if app.get_webview_window("main").is_none() { return Err("The main window is closed.".into()); }
    app.emit_to("main", "code-window-action", action).map_err(|error| error.to_string())
}

#[tauri::command]
pub fn code_window_dock(window: Webview, app: AppHandle) -> Result<(), String> {
    from(&window, "main")?;
    if let Some(main) = app.get_webview_window("main") {
        main.show().map_err(|error| error.to_string())?;
        main.unminimize().map_err(|error| error.to_string())?;
    }
    if let Some(other) = app.get_webview_window(LABEL) {
        other.destroy().map_err(|error| error.to_string())?;
    }
    if let Some(main) = app.get_webview_window("main") {
        main.set_focus().map_err(|error| error.to_string())?;
    }
    Ok(())
}

pub fn closed(app: &AppHandle) {
    if let Ok(mut state) = app.state::<CodeWindowState>().0.lock() { state.take(); }
    let _ = app.emit_to("main", "code-window-closed", ());
}
