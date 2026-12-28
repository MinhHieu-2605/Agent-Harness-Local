use serde_json::Value;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, Webview, WebviewUrl, WebviewWindowBuilder};

pub const LABEL: &str = "memory-window";

#[derive(Default)]
pub struct MemoryWindowState(Mutex<Option<Value>>);

fn from(window: &Webview, label: &str) -> Result<(), String> {
    if window.label() == label && window.window().label() == label {
        Ok(())
    } else {
        Err("This window cannot access the memory view.".into())
    }
}

#[tauri::command]
pub async fn memory_window_open(
    window: Webview,
    app: AppHandle,
    snapshot: Value,
) -> Result<(), String> {
    from(&window, "main")?;
    if let Some(view) = app.get_webview_window(LABEL) {
        publish(&app, snapshot)?;
        view.show().map_err(|error| error.to_string())?;
        view.unminimize().map_err(|error| error.to_string())?;
        return view.set_focus().map_err(|error| error.to_string());
    }
    let settings = app.state::<crate::NativeState>().store.ui_settings()?;
    let title = if settings["language"].as_str() == Some("vi") {
        "Bộ nhớ — Apex Local"
    } else {
        "Memory — Apex Local"
    };
    let state = app.state::<MemoryWindowState>();
    state
        .0
        .lock()
        .map_err(|_| "Memory window is busy.")?
        .replace(snapshot);
    let result =
        WebviewWindowBuilder::new(&app, LABEL, WebviewUrl::App("index.html?memory=1".into()))
            .title(title)
            .inner_size(1000.0, 700.0)
            .min_inner_size(460.0, 420.0)
            .decorations(false)
            .disable_drag_drop_handler()
            .build();
    if let Err(error) = result {
        if let Ok(mut snapshot) = state.0.lock() {
            snapshot.take();
        }
        return Err(error.to_string());
    }
    Ok(())
}

fn publish(app: &AppHandle, snapshot: Value) -> Result<(), String> {
    if app.get_webview_window(LABEL).is_none() {
        return Ok(());
    }
    let state = app.state::<MemoryWindowState>();
    state
        .0
        .lock()
        .map_err(|_| "Memory window is busy.")?
        .replace(snapshot.clone());
    app.emit_to(LABEL, "memory-window-snapshot", snapshot)
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn memory_window_publish(
    window: Webview,
    app: AppHandle,
    snapshot: Value,
) -> Result<(), String> {
    from(&window, "main")?;
    publish(&app, snapshot)
}

#[tauri::command]
pub fn memory_window_snapshot(window: Webview, app: AppHandle) -> Result<Option<Value>, String> {
    from(&window, LABEL)?;
    Ok(app
        .state::<MemoryWindowState>()
        .0
        .lock()
        .map_err(|_| "Memory window is busy.")?
        .clone())
}

pub fn closed(app: &AppHandle) {
    if let Ok(mut snapshot) = app.state::<MemoryWindowState>().0.lock() {
        snapshot.take();
    }
    let _ = app.emit_to("main", "memory-window-closed", ());
}
