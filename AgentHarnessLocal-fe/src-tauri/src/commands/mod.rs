pub(crate) mod terminal_run;
mod clipboard;
pub(crate) mod code_window;
pub(crate) mod memory_window;
pub(crate) mod permissions;
mod agent;
pub mod browser;
pub mod terminal;
pub mod chat;
mod browser_tabs;
#[cfg(target_os="linux")]
mod browser_favicon;
mod storage;
mod models;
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
    if matches!(window.label(),"main"|"chat"|"browser-window"|"terminal-window"|"code-window"|"memory-window") && window.window().label()==window.label() {Ok(())}else{Err("This window cannot access application UI.".into())}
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
            agent::agent_respond,agent::agent_recoverable_deletions,agent::agent_undo_deletion,permissions::permission_policy,permissions::permission_check,permissions::permission_respond,
            clipboard::clipboard_write,chat::chat_begin,
            chat::chat_generate,
            chat::chat_cancel,
            chat::chat_release,
            chat::chat_state,
            models::model_connection_test,
            models::model_test,
            models::model_preview_reply,
            models::model_preflight,
            storage::storage_bootstrap,
            storage::storage_load_session,
            storage::storage_save_session,
            storage::storage_delete_session,
            storage::storage_save_project,
            storage::storage_delete_project,
            storage::storage_save_state,
            workspace::folder_pick,
            workspace::file_pick,
            workspace::workspace_reopen,
            workspace::workspace_list,
            workspace::workspace_mutate,
            workspace::workspace_transfer,
            workspace::file_read,
            workspace::file_write,
            terminal::terminal_clipboard_read,
            terminal::terminal_clipboard_write,
            code_window::code_window_is_open,
            code_window::code_window_open,
            code_window::code_window_publish,
            memory_window::memory_window_open,
            memory_window::memory_window_publish,
            memory_window::memory_window_snapshot,
            code_window::code_window_snapshot,
            code_window::code_window_action,
            code_window::code_window_dock,
            terminal::terminal_state,
            terminal::ssh_list_folder,
            terminal::ssh_read_file,
            terminal::ssh_save_file,
            terminal::ssh_respond_password,
            terminal::terminal_create,terminal_run::code_run_status,terminal_run::code_run_write,terminal_run::code_run_start,terminal_run::code_run_read,terminal_run::code_run_resize,terminal_run::code_run_stop,terminal_run::code_run_close,
            terminal::terminal_read,
            terminal::terminal_write,
            terminal::terminal_resize,
            terminal::terminal_close,
            terminal::terminal_action,
            terminal::terminal_preferences,
            browser::browser_control,
            browser::browser_open_source,
            browser::browser_capture,
            browser::browser_preferences,
            windows::system_theme,
            windows::ui_frame_rate,
            windows::window_action,
            windows::background_close_action,
            windows::hide_apex_in_background,
            windows::exit_apex,
            windows::open_model_settings,
            windows::open_colab,
            windows::connect_colab,
            windows::colab_status,
            windows::colab_check_model,
            windows::colab_model_info,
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
            agent::agent_respond,agent::agent_recoverable_deletions,agent::agent_undo_deletion,permissions::permission_policy,permissions::permission_check,permissions::permission_respond,
            clipboard::clipboard_write,chat::chat_begin,
            chat::chat_generate,
            chat::chat_cancel,
            chat::chat_release,
            chat::chat_state,
            models::model_connection_test,
            models::model_test,
            models::model_preview_reply,
            models::model_preflight,
            storage::storage_bootstrap,
            storage::storage_load_session,
            storage::storage_save_session,
            storage::storage_delete_session,
            storage::storage_save_project,
            storage::storage_delete_project,
            storage::storage_save_state,
            workspace::folder_pick,
            workspace::file_pick,
            workspace::workspace_reopen,
            workspace::workspace_list,
            workspace::workspace_mutate,
            workspace::workspace_transfer,
            workspace::file_read,
            workspace::file_write,
            terminal::terminal_clipboard_read,
            terminal::terminal_clipboard_write,
            code_window::code_window_is_open,
            code_window::code_window_open,
            code_window::code_window_publish,
            memory_window::memory_window_open,
            memory_window::memory_window_publish,
            memory_window::memory_window_snapshot,
            code_window::code_window_snapshot,
            code_window::code_window_action,
            code_window::code_window_dock,
            terminal::terminal_state,
            terminal::ssh_list_folder,
            terminal::ssh_read_file,
            terminal::ssh_save_file,
            terminal::ssh_respond_password,
            terminal::terminal_create,terminal_run::code_run_status,terminal_run::code_run_write,terminal_run::code_run_start,terminal_run::code_run_read,terminal_run::code_run_resize,terminal_run::code_run_stop,terminal_run::code_run_close,
            terminal::terminal_read,
            terminal::terminal_write,
            terminal::terminal_resize,
            terminal::terminal_close,
            terminal::terminal_action,
            terminal::terminal_preferences,
            browser::browser_control,
            browser::browser_open_source,
            browser::browser_capture,
            browser::browser_preferences,
            windows::system_theme,
            windows::ui_frame_rate,
            windows::window_action,
            windows::background_close_action,
            windows::hide_apex_in_background,
            windows::exit_apex,
            windows::open_model_settings,
            windows::open_colab,
            windows::connect_colab,
            windows::colab_status,
            windows::colab_check_model,
            windows::colab_model_info,
            windows::chat_open,
            windows::chat_exists
        ]
    }
}
