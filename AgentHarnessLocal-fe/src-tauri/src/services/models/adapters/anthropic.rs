// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Giao thức Anthropic Messages ===
use crate::config::{MODEL_PROBE_PROMPT, MODEL_PROBE_TOKENS};
use serde_json::{json, Value};
// === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: ID model giữ nguyên theo dữ liệu nhập tay ===
// Phép thử không có lịch sử chat, công cụ hoặc yêu cầu bật Thinking.
pub fn request(model: &str) -> Value {
    json!({"model":model,"messages":[{"role":"user","content":MODEL_PROBE_PROMPT}],"max_tokens":MODEL_PROBE_TOKENS,"stream":false})
}
// Nội dung phải có block phản hồi thực, không chấp nhận object lỗi trả 200.
pub fn valid_response(body: &Value) -> bool {
    body.get("type").and_then(Value::as_str) == Some("message")
        && body.get("role").and_then(Value::as_str) == Some("assistant")
        && body
            .get("content")
            .and_then(Value::as_array)
            .is_some_and(|blocks| {
                blocks.iter().any(|block| {
                    block.get("type").and_then(Value::as_str) == Some("text")
                        && block.get("text").is_some_and(Value::is_string)
                })
            })
}
