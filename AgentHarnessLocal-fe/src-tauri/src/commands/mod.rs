pub mod browser;
pub mod terminal;
mod browser_tabs;
#[cfg(target_os="linux")]
mod browser_favicon;
mod storage;
mod windows;
mod workspace;
use crate::NativeState;
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, Manager, Webview};

fn allowed(window: &Webview) -> Result<(), String> {
    if matches!(window.label(), "main" | "chat") && window.window().label()==window.label() {
        Ok(())
    } else {
        Err("This window cannot access local data.".into())
    }
}
fn allowed_ui(window: &Webview) -> Result<(),String> {
    if matches!(window.label(),"main"|"chat"|"browser-window"|"terminal-window") && window.window().label()==window.label() {Ok(())}else{Err("This window cannot access application UI.".into())}
}
async fn blocking<F>(app: AppHandle, action: F) -> Result<Value, String>
where
    F: FnOnce(&NativeState) -> Result<Value, String> + Send + 'static,
{
    tauri::async_runtime::spawn_blocking(move || action(&app.state::<NativeState>()))
        .await
        .map_err(|e| e.to_string())?
}
fn notify(app: &AppHandle, origin: &str, id: Option<&str>) {
    let _ = app.emit("storage-changed", json!({"origin":origin,"id":id}));
}

pub fn handlers() -> impl Fn(tauri::ipc::Invoke) -> bool + Send + Sync + 'static {
    #[cfg(feature = "native-smoke")]
    {
        tauri::generate_handler![
            storage::storage_bootstrap,
            storage::storage_load_session,
            storage::storage_save_session,
            storage::storage_delete_session,
            storage::storage_save_project,
            storage::storage_save_state,
            workspace::folder_pick,
            workspace::file_pick,
            workspace::workspace_reopen,
            workspace::workspace_list,
            workspace::file_read,
            workspace::file_write,
            terminal::terminal_state,
            terminal::terminal_create,
            terminal::terminal_read,
            terminal::terminal_write,
            terminal::terminal_resize,
            terminal::terminal_close,
            terminal::terminal_action,
            terminal::terminal_preferences,
            browser::browser_control,
            browser::browser_preferences,
            windows::system_theme,
            windows::ui_frame_rate,
            windows::window_action,
            windows::chat_open,
            windows::chat_exists,
            crate::smoke::smoke_browser_frame,
            crate::smoke::smoke_browser_action,
            crate::smoke::smoke_main_visible,
            crate::smoke::smoke_trace,
            crate::smoke::smoke_forget_favicon,
            crate::smoke::smoke_terminal_action,
            crate::smoke::smoke_finish
        ]
    }
    #[cfg(not(feature = "native-smoke"))]
    {
        tauri::generate_handler![
            storage::storage_bootstrap,
            storage::storage_load_session,
            storage::storage_save_session,
            storage::storage_delete_session,
            storage::storage_save_project,
            storage::storage_save_state,
            workspace::folder_pick,
            workspace::file_pick,
            workspace::workspace_reopen,
            workspace::workspace_list,
            workspace::file_read,
            workspace::file_write,
            terminal::terminal_state,
            terminal::terminal_create,
            terminal::terminal_read,
            terminal::terminal_write,
            terminal::terminal_resize,
            terminal::terminal_close,
            terminal::terminal_action,
            terminal::terminal_preferences,
            browser::browser_control,
            browser::browser_preferences,
            windows::system_theme,
            windows::ui_frame_rate,
            windows::window_action,
            windows::chat_open,
            windows::chat_exists
        ]
    }
}
