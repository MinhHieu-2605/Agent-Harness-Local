mod commands;
mod config;
pub mod services;
#[cfg(feature = "native-smoke")]
mod smoke;
pub mod storage;

use services::files::FileAccess;
use std::sync::Mutex;
use storage::Store;
use tauri::{Emitter, Manager};

pub struct NativeState {
    pub files: Mutex<FileAccess>,
    pub store: Store,
}

pub fn run() {
    #[cfg(target_os="linux")]
    std::env::set_var("GTK_OVERLAY_SCROLLING",config::NATIVE_OVERLAY_SCROLLING);
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            #[cfg(feature = "native-smoke")]
            let path = smoke::path(app)?;
            #[cfg(not(feature = "native-smoke"))]
            let path = app.path().app_data_dir()?;
            let store = Store::open(path).map_err(std::io::Error::other)?;
            let state = NativeState {
                files: Mutex::new(FileAccess::default()),
                store,
            };
            #[cfg(feature = "native-smoke")]
            smoke::seed(&state).map_err(std::io::Error::other)?;
            let browser=commands::browser::BrowserSession::default();
            browser.restore_bookmarks(state.store.ui_settings().map_err(std::io::Error::other)?.get("browserBookmarks").cloned().unwrap_or_else(||serde_json::json!([])));
            app.manage(state);
            tauri::async_runtime::spawn_blocking(services::code_sandbox::cleanup_stale);
            app.manage(browser);
            app.manage(commands::terminal::TerminalRuntime::default());
            app.manage(commands::terminal_run::CodeRuns::default());
            app.manage(services::models::chat_runtime::ChatRuntime::default());
            Ok(())
        })
        .on_window_event(|window, event| {
            if matches!(window.label(),"main"|"chat")&&matches!(event,tauri::WindowEvent::Destroyed){commands::chat::owner_closed(window.app_handle(),window.label());commands::terminal_run::owner_closed(window.app_handle(),window.label());}
            if window.label()=="terminal-window"&&matches!(event,tauri::WindowEvent::Destroyed){commands::terminal::host_closed(window.app_handle());}
            if window.label()=="browser-window" && matches!(event,tauri::WindowEvent::Destroyed){commands::browser::host_closed(window.app_handle());}
            if window.label() == "chat" && matches!(event, tauri::WindowEvent::Destroyed) {
                let _ = window.app_handle().emit("chat-destroyed", ());
            }
        })
        .on_page_load(|webview, payload| {
            if matches!(webview.label(),"main"|"chat")&&payload.event()==tauri::webview::PageLoadEvent::Started&&webview.app_handle().try_state::<services::models::chat_runtime::ChatRuntime>().is_some(){commands::chat::owner_closed(webview.app_handle(),webview.label());commands::terminal_run::owner_closed(webview.app_handle(),webview.label());}
            // Wry tắt preedit để né lỗi vị trí IME cũ; WebKit hiện tại hỗ trợ gõ ngay trong ô.
            // Áp dụng cho cả cửa sổ chính và cửa sổ chat, không thay đổi bộ gõ của hệ thống.
            #[cfg(target_os = "linux")]
            if payload.event() == tauri::webview::PageLoadEvent::Started {
                let trusted_ui=matches!(webview.label(),"main"|"chat"|"browser-window"|"terminal-window");
                let _ = webview.with_webview(move|view| {
                    if trusted_ui{services::ui_rendering::configure(&view.inner(),60);}
                    use webkit2gtk::{InputMethodContextExt, WebViewExt};
                    if let Some(context) = view.inner().input_method_context() {
                        context.set_enable_preedit(true);
                    }
                });
            }
            #[cfg(feature = "native-smoke")]
            if webview.label()=="main" && payload.event() == tauri::webview::PageLoadEvent::Finished {
                if std::env::var_os("AGENT_HARNESS_SMOKE_MODELS").is_some(){let _=webview.eval(include_str!("../../tests/models-smoke.js"));}
                else if std::env::var_os("AGENT_HARNESS_SMOKE_MOTION").is_some(){let _=webview.eval(include_str!("../../tests/motion-smoke.js"));}
                else if std::env::var_os("AGENT_HARNESS_SMOKE_FPS").is_some(){let _=webview.eval(include_str!("../../tests/frame-rate-smoke.js"));}
                else if std::env::var_os("AGENT_HARNESS_SMOKE_RENDERING").is_some(){let _=webview.eval(include_str!("../../tests/terminal-rendering-smoke.js"));}
                else{let _ = webview.eval(include_str!("../../tests/terminal-smoke.js"));let _ = webview.eval(include_str!("../../tests/tauri-smoke.js"));}
            }
            #[cfg(not(feature = "native-smoke"))]
            let _ = (webview, payload);
        })
        .invoke_handler(commands::handlers())
        .build(tauri::generate_context!())
        .expect("Unable to start Apex Local")
        .run(|app,event|{if matches!(event,tauri::RunEvent::Exit){app.state::<commands::terminal::TerminalRuntime>().sessions.shutdown();app.state::<commands::terminal_run::CodeRuns>().shutdown();}});
}
