// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: JSON chat thật, không có tool/tool_choice hoặc system prompt tự thêm ===
use super::{
    chat_types::{ChatEndpoint, ChatReply, ChatTurn},
    types::{ProbeError, Protocol},
};
use crate::config::MODEL_CHAT_TOKENS;
use serde_json::{json, Value};
// === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Giữ đúng Model ID và toàn bộ thứ tự hội thoại ===
pub fn body(
    protocol: Protocol,
    endpoint: &ChatEndpoint,
    messages: &[ChatTurn],
    thinking: bool,
) -> Value {
    let mut value = json!({"model":endpoint.model_id,"messages":messages,"stream":true});
    match protocol {
        Protocol::OpenAi => {
            value["max_tokens"] = json!(MODEL_CHAT_TOKENS);
            if endpoint.supports_thinking {
                value["reasoning_effort"] = json!(if thinking { "medium" } else { "none" });
            }
        }
        Protocol::Ollama => {
            value["options"] = json!({"num_predict":MODEL_CHAT_TOKENS});
            if endpoint.supports_thinking {
                value["think"] = json!(thinking);
            }
        }
        Protocol::Anthropic => {
            value["max_tokens"] = json!(MODEL_CHAT_TOKENS);
            if thinking && endpoint.supports_thinking {
                value["thinking"] = json!({"type":"adaptive"});
            }
        }
    }
    value
}
// Chỉ hiển thị văn bản mà API thực sự trả về; không thực thi tool calls.
pub fn reply(
    protocol: Protocol,
    endpoint: &ChatEndpoint,
    value: &Value,
) -> Result<ChatReply, ProbeError> {
    let (content, thinking) = match protocol {
        Protocol::OpenAi => {
            let message = value.pointer("/choices/0/message").ok_or_else(invalid)?;
            if message.get("role").and_then(Value::as_str) != Some("assistant") {
                return Err(invalid());
            }
            (
                message
                    .get("content")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .to_string(),
                message
                    .get("reasoning_content")
                    .and_then(Value::as_str)
                    .map(str::to_string),
            )
        }
        Protocol::Ollama => {
            if value.get("done").and_then(Value::as_bool) != Some(true)
                || value.pointer("/message/role").and_then(Value::as_str) != Some("assistant")
            {
                return Err(invalid());
            }
            (
                value
                    .pointer("/message/content")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .to_string(),
                value
                    .pointer("/message/thinking")
                    .and_then(Value::as_str)
                    .map(str::to_string),
            )
        }
        Protocol::Anthropic => {
            if value.get("role").and_then(Value::as_str) != Some("assistant")
                || value.get("type").and_then(Value::as_str) != Some("message")
            {
                return Err(invalid());
            }
            let blocks = value
                .get("content")
                .and_then(Value::as_array)
                .ok_or_else(invalid)?;
            let text = blocks
                .iter()
                .filter(|block| block.get("type").and_then(Value::as_str) == Some("text"))
                .filter_map(|block| block.get("text").and_then(Value::as_str))
                .collect::<Vec<_>>()
                .join("\n");
            let thought = blocks
                .iter()
                .filter(|block| block.get("type").and_then(Value::as_str) == Some("thinking"))
                .filter_map(|block| block.get("thinking").and_then(Value::as_str))
                .collect::<Vec<_>>()
                .join("\n");
            (text, (!thought.is_empty()).then_some(thought))
        }
    };
    if content.trim().is_empty() {
        return Err(invalid());
    }
    Ok(ChatReply {
            activities:vec![],
        thinking_ms: None,
        content,
        thinking,
        model_id: endpoint.model_id.clone(),
        model_name: endpoint.model_name.clone(),
    })
}
fn invalid() -> ProbeError {
    ProbeError::new("invalid_response", "The model returned no text response.")
}
