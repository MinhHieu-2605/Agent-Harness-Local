// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: JSON của chuẩn OpenAI Chat Completions ===
use crate::config::{MODEL_PROBE_PROMPT, MODEL_PROBE_TOKENS};
use serde_json::{json, Value};
// === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Chỉ một prompt kiểm tra ngắn, không truyền hội thoại người dùng ===
// Dùng tham số mới chỉ khi server từ chối rõ max_tokens; không thử lại lỗi mạng hay lỗi sinh nội dung.
pub fn request(model: &str, completion_tokens: bool) -> Value {
    let mut body = json!({"model":model,"messages":[{"role":"user","content":MODEL_PROBE_PROMPT}],"stream":false});
    body[if completion_tokens {
        "max_completion_tokens"
    } else {
        "max_tokens"
    }] = json!(MODEL_PROBE_TOKENS);
    body
}
// Yêu cầu đúng response chat; trang HTML hoặc JSON lỗi trả 200 không được xem là model kết nối được.
pub fn valid_response(body: &Value) -> bool {
    body.get("choices")
        .and_then(Value::as_array)
        .is_some_and(|choices| {
            choices.iter().any(|choice| {
                choice.pointer("/message/role").and_then(Value::as_str) == Some("assistant")
                    && (choice
                        .pointer("/message/content")
                        .is_some_and(Value::is_string)
                        || choice
                            .pointer("/message/reasoning_content")
                            .is_some_and(Value::is_string)
                        || choice.get("finish_reason").and_then(Value::as_str) == Some("length"))
            })
        })
}
