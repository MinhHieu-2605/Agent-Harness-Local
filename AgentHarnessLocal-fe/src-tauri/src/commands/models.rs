// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Chỉ UI app tin cậy được yêu cầu kiểm tra server mô hình ===
use super::allowed;
use crate::{
    config::MODEL_MAX_PROBES,
    services::models::{
        connections,
        types::{ConnectionConfig, ModelProbeRequest, ProbeError, ProbeResult},
    },
};
use std::sync::atomic::{AtomicUsize, Ordering};
use tauri::Webview;
// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Giới hạn phép thử đồng thời, không chặn luồng giao diện ===
static ACTIVE: AtomicUsize = AtomicUsize::new(0);
struct Permit;
impl Permit {
    fn acquire() -> Result<Self, ProbeError> {
        ACTIVE
            .fetch_update(Ordering::AcqRel, Ordering::Acquire, |count| {
                (count < MODEL_MAX_PROBES).then_some(count + 1)
            })
            .map_err(|_| {
                ProbeError::new(
                    "busy",
                    "Another model connection test is still running. Try again shortly.",
                )
            })?;
        Ok(Self)
    }
}
impl Drop for Permit {
    fn drop(&mut self) {
        ACTIVE.fetch_sub(1, Ordering::AcqRel);
    }
}
// === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Không đọc dữ liệu chat, không tự lưu hoặc gửi prompt người dùng ===
// Endpoint metadata được kiểm tra từ bản cấu hình hiện tại, kể cả khi chưa nhấn Lưu.
#[tauri::command]
pub(super) async fn model_connection_test(
    window: Webview,
    connection: ConnectionConfig,
) -> Result<ProbeResult, ProbeError> {
    allowed(&window)
        .map_err(|_| ProbeError::new("permission", "This window cannot test model connections."))?;
    run(move || connections::check_connection(&connection)).await
}
// Gọi đúng ID mô hình bằng một prompt kiểm tra cố định và giới hạn token.
#[tauri::command]
pub(super) async fn model_test(
    window: Webview,
    request: ModelProbeRequest,
) -> Result<ProbeResult, ProbeError> {
    allowed(&window)
        .map_err(|_| ProbeError::new("permission", "This window cannot test model connections."))?;
    run(move || connections::check_model(&request)).await
}
async fn run<F>(job: F) -> Result<ProbeResult, ProbeError>
where
    F: FnOnce() -> Result<ProbeResult, ProbeError> + Send + 'static,
{
    let permit = Permit::acquire()?;
    tauri::async_runtime::spawn_blocking(move || {
        let _permit = permit;
        job()
    })
    .await
    .map_err(|_| ProbeError::new("internal", "Could not complete the model connection test."))?
}
