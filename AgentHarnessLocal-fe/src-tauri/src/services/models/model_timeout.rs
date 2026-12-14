// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Tùy chọn dùng chung và thời hạn mỗi lời gọi mô hình ===
use super::types::ProbeError;
use crate::storage::Store;
use std::{future::Future, time::Duration};

// === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Nạp cấu hình và áp dụng cho lời gọi suy luận ===
// Đọc giá trị hiện hành khi bắt đầu một lượt chat hoặc phép thử.
pub(crate) fn configured(store: &Store) -> Result<Option<u32>, ProbeError> {
    store.model_timeout_seconds().map_err(|_| {
        ProbeError::new("model_timeout_settings", "Could not load the model wait time.")
    })
}

// Trả cùng mã lỗi cho API và Colab khi vượt cấu hình của người dùng.
pub(crate) fn exceeded() -> ProbeError {
    ProbeError::new("model_timeout", "The model request exceeded the configured wait time.")
}

// Giới hạn toàn bộ lượt suy luận, kể cả lúc đọc phần thân streaming.
pub(crate) async fn wait<T>(
    seconds: Option<u32>,
    response: impl Future<Output = Result<T, ProbeError>>,
) -> Result<T, ProbeError> {
    match seconds {
        Some(seconds) => tokio::time::timeout(Duration::from_secs(seconds.into()), response)
            .await
            .map_err(|_| exceeded())?,
        None => response.await,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test(start_paused = true)]
    async fn checks_each_model_request_and_leaves_unlimited_requests_running() {
        let delayed = || async {
            tokio::time::sleep(Duration::from_secs(121)).await;
            Ok("model replied")
        };
        assert_eq!(wait(Some(120), delayed()).await.unwrap_err().code, "model_timeout");
        assert_eq!(wait(None, delayed()).await.unwrap(), "model replied");
        assert_eq!(wait(Some(122), delayed()).await.unwrap(), "model replied");
    }
}
