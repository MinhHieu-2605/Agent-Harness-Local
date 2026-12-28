mod background;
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

fn verify_embedded_ui(context: &tauri::Context<tauri::Wry>) -> Result<usize, String> {
    let assets = context.assets();
    let index = assets.get(&"index.html".into()).ok_or("Embedded index.html is missing")?;
    let html = std::str::from_utf8(&index).map_err(|error| error.to_string())?;
    let mut count = 0;
    for reference in html.split('"').filter_map(|value| value.strip_prefix("./assets/")) {
        let key = format!("assets/{reference}");
        if assets.get(&key.as_str().into()).is_none() {
            return Err(format!("Embedded asset is missing: {key}"));
        }
        count += 1;
    }
    if count == 0 {
        return Err("Embedded index.html does not reference the UI".into());
    }
    Ok(count)
}

pub fn run() {
    let context = tauri::generate_context!();
    if std::env::args_os().any(|arg| arg == "--verify-embedded-ui") {
        match verify_embedded_ui(&context) {
            Ok(count) => println!("Embedded index.html and {count} UI assets verified"),
            Err(error) => {
                eprintln!("{error}");
                std::process::exit(1);
            }
        }
        return;
    }
    #[cfg(target_os="linux")]
    std::env::set_var("GTK_OVERLAY_SCROLLING",config::NATIVE_OVERLAY_SCROLLING);
    let builder = tauri::Builder::default();
    #[cfg(target_os = "linux")]
    let builder = {
        let single = tauri_plugin_single_instance::Builder::new().callback(|app, _, _| {
            let handle = app.clone();
            let _ = app.run_on_main_thread(move || background::reopen(&handle));
        });
        #[cfg(feature = "native-smoke")]
        let single = single.dbus_id("local.agentharness.desktop.NativeSmoke");
        builder.plugin(single.build())
    };
    builder
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            #[cfg(feature = "native-smoke")]
            let path = smoke::path(app)?;
            #[cfg(not(feature = "native-smoke"))]
            let path = app.path().app_data_dir()?;
            let store = Store::open(path).map_err(std::io::Error::other)?;
            let _ = store.remember_project_volumes();
            let state = NativeState {
                files: Mutex::new(FileAccess::default()),
                store,
            };
            #[cfg(feature = "native-smoke")]
            smoke::seed(&state).map_err(std::io::Error::other)?;
            let settings = state.store.ui_settings().map_err(std::io::Error::other)?;
            let browser=commands::browser::BrowserSession::default();
            browser.restore_bookmarks(settings.get("browserBookmarks").cloned().unwrap_or_else(||serde_json::json!([])));
            app.manage(state);
            let colab = services::colab_mcp::ColabMcp::default();
            #[cfg(feature = "native-smoke")]
            if std::env::var_os("AGENT_HARNESS_SMOKE_BACKGROUND").is_some() {
                colab.smoke_set_connected();
            }
            app.manage(colab);
            app.manage(services::permissions::PermissionGate::default());
            app.manage(services::agent::runtime::AgentRuntime::default());
            tauri::async_runtime::spawn_blocking(services::code_sandbox::cleanup_stale);
            app.manage(browser);
            app.manage(commands::terminal::TerminalRuntime::default());
            app.manage(commands::code_window::CodeWindowState::default());
            app.manage(commands::memory_window::MemoryWindowState::default());
            app.manage(commands::terminal_run::CodeRuns::default());
            app.manage(services::models::chat_runtime::ChatRuntime::default());
            if let Err(error) = background::install(app.handle(), settings["language"].as_str() == Some("vi")) {
                eprintln!("Could not install the Apex Local tray menu: {error}");
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if matches!(window.label(),"main"|"chat")&&matches!(event,tauri::WindowEvent::Destroyed){commands::permissions::owner_closed(window.app_handle(),window.label());commands::chat::owner_closed(window.app_handle(),window.label());commands::terminal_run::owner_closed(window.app_handle(),window.label());}
            if window.label() == "main" && matches!(event, tauri::WindowEvent::Destroyed) {
                if let Some(view) = window.app_handle().get_webview_window(commands::memory_window::LABEL) {
                    let _ = view.destroy();
                }
            }
            if window.label() == commands::memory_window::LABEL && matches!(event, tauri::WindowEvent::Destroyed) {
                commands::memory_window::closed(window.app_handle());
            }
            if window.label() == "code-window" && matches!(event, tauri::WindowEvent::Destroyed) {
                commands::code_window::closed(window.app_handle());
            }
            if window.label()=="terminal-window"&&matches!(event,tauri::WindowEvent::Destroyed){commands::terminal::host_closed(window.app_handle());}
            if window.label()=="browser-window" && matches!(event,tauri::WindowEvent::Destroyed){commands::browser::host_closed(window.app_handle());}
            if window.label() == "chat" && matches!(event, tauri::WindowEvent::Destroyed) {
                let _ = window.app_handle().emit("chat-destroyed", ());
            }
        })
        .on_page_load(|webview, payload| {
            if matches!(webview.label(),"main"|"chat")&&payload.event()==tauri::webview::PageLoadEvent::Started&&webview.app_handle().try_state::<services::models::chat_runtime::ChatRuntime>().is_some(){commands::permissions::owner_closed(webview.app_handle(),webview.label());commands::chat::owner_closed(webview.app_handle(),webview.label());commands::terminal_run::owner_closed(webview.app_handle(),webview.label());}
            // Wry tắt preedit để né lỗi vị trí IME cũ; WebKit hiện tại hỗ trợ gõ ngay trong ô.
            // Áp dụng cho cả cửa sổ chính và cửa sổ chat, không thay đổi bộ gõ của hệ thống.
            #[cfg(target_os = "linux")]
            if payload.event() == tauri::webview::PageLoadEvent::Started {
                let trusted_ui=matches!(webview.label(),"main"|"chat"|"browser-window"|"terminal-window"|"code-window"|"memory-window");
                let _ = webview.with_webview(move|view| {
                    if trusted_ui{services::ui_rendering::configure(&view.inner(),60);}
                    use webkit2gtk::{InputMethodContextExt, WebViewExt};
                    if let Some(context) = view.inner().input_method_context() {
                        context.set_enable_preedit(true);
                    }
                });
            }
            #[cfg(feature = "native-smoke")]
            if matches!(webview.label(), "main" | "code-window")
                && payload.event() == tauri::webview::PageLoadEvent::Finished
                && std::env::var_os("AGENT_HARNESS_SMOKE_CODE").is_some()
            {
                let _ = webview.eval(include_str!("../../tests/code-window-smoke.js"));
            } else if webview.label()=="main" && payload.event() == tauri::webview::PageLoadEvent::Finished {
                if std::env::var_os("AGENT_HARNESS_SMOKE_BACKGROUND").is_some(){let _=webview.eval(include_str!("../../tests/background-native-smoke.js"));}
                else if std::env::var_os("AGENT_HARNESS_SMOKE_FOLDER").is_some(){let _=webview.eval(include_str!("../../tests/folder-native-smoke.js"));}
                else if std::env::var_os("AGENT_HARNESS_SMOKE_WEB").is_some(){let _=webview.eval(include_str!("../../tests/web-resume-native-smoke.js"));}
                else if std::env::var_os("AGENT_HARNESS_SMOKE_RECONNECT").is_some(){let _=webview.eval(include_str!("../../tests/chat-reconnect-native-smoke.js"));}
                else if std::env::var_os("AGENT_HARNESS_SMOKE_MODELS").is_some(){let _=webview.eval(include_str!("../../tests/models-smoke.js"));}
                else if std::env::var_os("AGENT_HARNESS_SMOKE_MOTION").is_some(){let _=webview.eval(include_str!("../../tests/motion-smoke.js"));}
                else if std::env::var_os("AGENT_HARNESS_SMOKE_FPS").is_some(){let _=webview.eval(include_str!("../../tests/frame-rate-smoke.js"));}
                else if std::env::var_os("AGENT_HARNESS_SMOKE_RENDERING").is_some(){let _=webview.eval(include_str!("../../tests/terminal-rendering-smoke.js"));}
                else{let _ = webview.eval(include_str!("../../tests/terminal-smoke.js"));let _ = webview.eval(include_str!("../../tests/tauri-smoke.js"));}
            }
            #[cfg(not(feature = "native-smoke"))]
            let _ = (webview, payload);
        })
        .invoke_handler(commands::handlers())
        .build(context)
        .expect("Unable to start Apex Local")
        .run(|app,event|{if matches!(event,tauri::RunEvent::Exit){app.state::<services::colab_mcp::ColabMcp>().shutdown();commands::chat::shutdown(app);app.state::<commands::terminal::TerminalRuntime>().sessions.shutdown();app.state::<commands::terminal_run::CodeRuns>().shutdown();}});
}
