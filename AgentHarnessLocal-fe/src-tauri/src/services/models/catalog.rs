// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Đọc metadata chỉ để xác nhận endpoint, không tự thêm model vào cài đặt ===
use super::types::Protocol;
use serde_json::Value;
// === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Danh sách rỗng vẫn là kết nối hợp lệ; kiểm tra model là thao tác riêng ===
// Xác nhận schema danh sách thuộc đúng giao thức.
pub fn valid_listing(protocol: Protocol, body: &Value) -> bool {
    let field = if protocol == Protocol::Ollama {
        "models"
    } else {
        "data"
    };
    body.get(field)
        .and_then(Value::as_array)
        .is_some_and(|items| {
            items.iter().all(|item| {
                let id = if protocol == Protocol::Ollama {
                    item.get("name").or_else(|| item.get("model"))
                } else {
                    item.get("id")
                };
                id.and_then(Value::as_str).is_some_and(|id| !id.is_empty())
            })
        })
}
