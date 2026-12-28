// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Clipboard GTK chung, không phụ thuộc cửa sổ sở hữu Terminal ===
#[tauri::command]
pub(super) async fn clipboard_write(
    window: tauri::Webview,
    app: tauri::AppHandle,
    text: String,
) -> Result<(), String> {
    let memory = super::memory_window::LABEL;
    if window.label() != memory || window.window().label() != memory {
        super::allowed(&window)?;
    }
    write(app, text).await
}
pub(super) async fn write(app: tauri::AppHandle, text: String) -> Result<(), String> {
    #[cfg(target_os = "linux")]
    {
        let (sender, receiver) = std::sync::mpsc::channel();
        app.run_on_main_thread(move || {
            gtk::Clipboard::get(&gtk::gdk::SELECTION_CLIPBOARD).set_text(&text);
            let _ = sender.send(());
        })
        .map_err(|error| error.to_string())?;
        tauri::async_runtime::spawn_blocking(move || {
            receiver
                .recv_timeout(std::time::Duration::from_secs(5))
                .map_err(|_| "Clipboard writing timed out.".to_string())
        })
        .await
        .map_err(|error| error.to_string())?
    }
    #[cfg(not(target_os = "linux"))]
    Err("Native clipboard is supported on Linux.".into())
}
