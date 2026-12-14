// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Menu native giữ nguyên cửa sổ và tiến trình kết nối ===
use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    AppHandle, Emitter, Manager,
};

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: ID cố định của menu Apex ===
pub(crate) const TRAY_ID: &str = "apex-background";
const OPEN: &str = "apex-background-open";
const QUIT: &str = "apex-background-quit";

// === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Mở lại cửa sổ hiện có và thoát qua luồng lưu ===
// Đưa cửa sổ chính lên trước khi người dùng mở từ tray hoặc shortcut.
pub(crate) fn reopen(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

// Giữ một lối mở lại và một thao tác thoát hẳn trong khay hệ thống.
pub(crate) fn install(app: &AppHandle, vietnamese: bool) -> tauri::Result<()> {
    let Some(icon) = app.default_window_icon().cloned() else {
        return Ok(());
    };
    let open_label = if vietnamese { "Mở Apex Local" } else { "Open Apex Local" };
    let quit_label = if vietnamese { "Thoát hẳn" } else { "Quit Apex Local" };
    let open = MenuItem::with_id(app, OPEN, open_label, true, None::<&str>)?;
    let quit = MenuItem::with_id(app, QUIT, quit_label, true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &quit])?;
    TrayIconBuilder::with_id(TRAY_ID)
        .icon(icon)
        .tooltip("Apex Local")
        .menu(&menu)
        .on_menu_event(|app, event| match event.id().as_ref() {
            OPEN => reopen(app),
            QUIT => {
                reopen(app);
                let _ = app.emit_to("main", "app:quit-requested", ());
            }
            _ => {}
        })
        .build(app)?;
    Ok(())
}
