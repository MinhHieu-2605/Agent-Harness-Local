// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Giao thức gốc Ollama /api/chat ===
use crate::config::{MODEL_PROBE_PROMPT, MODEL_PROBE_TOKENS};
use serde_json::{json, Value};
// === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Không bật streaming, tool hoặc cấu hình Thinking trong phép thử kết nối ===
// Giới hạn lượng sinh chỉ cho phép thử; không thay cấu hình model đã lưu.
pub fn request(model: &str) -> Value {
    json!({"model":model,"messages":[{"role":"user","content":MODEL_PROBE_PROMPT}],"stream":false,"options":{"num_predict":MODEL_PROBE_TOKENS}})
}
// Chỉ chấp nhận một phản hồi chat đã kết thúc từ server.
pub fn valid_response(body: &Value) -> bool {
    body.get("done").and_then(Value::as_bool) == Some(true)
        && body.pointer("/message/role").and_then(Value::as_str) == Some("assistant")
        && body
            .pointer("/message/content")
            .is_some_and(Value::is_string)
}
