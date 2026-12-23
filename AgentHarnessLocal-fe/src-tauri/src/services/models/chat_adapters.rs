// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: JSON chat thật, không có tool/tool_choice hoặc system prompt tự thêm ===
use super::{
    chat_types::{ChatEndpoint, ChatReply, ChatTurn},
    stream_decoder::StreamChunk,
    types::{ProbeError, Protocol},
};
use crate::config::MODEL_CHAT_TOKENS;
use serde_json::{json, Value};

pub(super) fn is_gemini_flash_lite(endpoint: &ChatEndpoint) -> bool {
    endpoint.model_id == "gemini-3.1-flash-lite"
        && reqwest::Url::parse(&endpoint.connection.base_url).is_ok_and(|url| {
            url.scheme() == "https"
                && url.host_str() == Some("generativelanguage.googleapis.com")
                && url.path().trim_end_matches('/') == "/v1beta/openai"
        })
}

pub(super) fn apply_openai_thinking(value: &mut Value, endpoint: &ChatEndpoint, thinking: bool) {
    if !endpoint.supports_thinking {
        return;
    }
    if is_gemini_flash_lite(endpoint) {
        if thinking {
            value["extra_body"] = json!({"google":{"thinking_config":{
                "thinking_level":"medium","include_thoughts":true
            }}});
        } else {
            value["reasoning_effort"] = json!("minimal");
        }
    } else {
        value["reasoning_effort"] = json!(if thinking { "medium" } else { "none" });
    }
}

pub(super) fn openai_thought(message: &Value) -> Option<&str> {
    message.get("reasoning_content").and_then(Value::as_str).filter(|s| !s.is_empty())
}

// Gemini đánh dấu delta content là bản tóm tắt. Chữ ký không được đưa vào UI.
pub(super) fn openai_stream_text(message: &Value) -> StreamChunk {
    let text = message.get("content").or_else(|| message.get("refusal"))
        .and_then(Value::as_str).unwrap_or_default();
    if message.pointer("/extra_content/google/thought").and_then(Value::as_bool) == Some(true) {
        StreamChunk { content: String::new(), thinking: text.into() }
    } else {
        StreamChunk { content: text.into(), thinking: openai_thought(message).unwrap_or_default().into() }
    }
}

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
            apply_openai_thinking(&mut value, endpoint, thinking);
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
                openai_thought(message).map(str::to_string),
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
            model_steps:vec![],prompt_documents:vec![],activities:vec![],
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
