// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Đọc response ngay khi HTTP chunk đến; không chờ toàn bộ nội dung ===
use super::{
    chat_adapters,
    chat_types::{ChatEndpoint, ChatReply, ChatTurn},
    http,
    stream_decoder::{StreamChunk, StreamDecoder},
    types::{ProbeError, Protocol},
    validation,
};
use crate::config::{
    MODEL_CHAT_RESPONSE_BYTES, MODEL_CHAT_THINKING_BUDGET, MODEL_CONNECT_TIMEOUT_SECS,
};
use serde_json::Value;
use std::time::Duration;
#[cfg(test)]
pub async fn send(
    endpoint: &ChatEndpoint,
    messages: &[ChatTurn],
    thinking: bool,
) -> Result<ChatReply, ProbeError> {
    send_stream(endpoint, messages, thinking, |_| {}).await
}
// === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Chỉ fallback tham số khi server từ chối trước khi stream bắt đầu ===
pub async fn send_stream(
    endpoint: &ChatEndpoint,
    messages: &[ChatTurn],
    thinking: bool,
    emit: impl FnMut(StreamChunk) + Send,
) -> Result<ChatReply, ProbeError> {
    send_request(endpoint, messages, thinking, None, emit).await
}

pub(super) async fn summarize(endpoint: &ChatEndpoint, prompt: &str) -> Result<String, ProbeError> {
    let messages = [ChatTurn { role: "user".into(), content: prompt.into(), code_mode: false }];
    send_request(endpoint, &messages, false, Some(crate::config::CHAT_COMPACT_OUTPUT_TOKENS), |_| {})
        .await
        .map(|reply| reply.content)
}

pub(super) async fn send_request(
    endpoint: &ChatEndpoint,
    messages: &[ChatTurn],
    thinking: bool,
    output_tokens: Option<u32>,
    mut emit: impl FnMut(StreamChunk) + Send,
) -> Result<ChatReply, ProbeError> {
    let (protocol, base) = validation::connection(&endpoint.connection)?;
    validation::model_id(&endpoint.model_id)?;
    if thinking && !endpoint.supports_thinking {
        return Err(ProbeError::new(
            "thinking",
            "This model does not support the selected Thinking setting.",
        ));
    }
    let client = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(MODEL_CONNECT_TIMEOUT_SECS))
        .redirect(reqwest::redirect::Policy::none())
        .retry(reqwest::retry::never())
        .no_proxy()
        .build()
        .map_err(http::network_error)?;
    let url = http::endpoint(&base, protocol, true);
    let mut body = chat_adapters::body(protocol, endpoint, messages, thinking);
    if let Some(tokens) = output_tokens {
        if protocol == Protocol::Ollama {
            body["options"]["num_predict"] = tokens.into();
        } else {
            body["max_tokens"] = tokens.into();
        }
        if protocol == Protocol::Anthropic {
            body.as_object_mut().unwrap().remove("thinking");
        }
    }
    let mut result = post(&client, endpoint, protocol, url.clone(), &body, &mut emit).await;
    if protocol == Protocol::OpenAi
        && result
            .as_ref()
            .is_err_and(|error| error.code == "token_parameter")
    {
        let tokens = body.as_object_mut().unwrap().remove("max_tokens").unwrap();
        body["max_completion_tokens"] = tokens;
        result = post(&client, endpoint, protocol, url.clone(), &body, &mut emit).await;
    }
    if protocol == Protocol::Anthropic
        && thinking
        && result
            .as_ref()
            .is_err_and(|error| error.code == "thinking_parameter")
    {
        body["thinking"] =
            serde_json::json!({"type":"enabled","budget_tokens":MODEL_CHAT_THINKING_BUDGET});
        result = post(&client, endpoint, protocol, url, &body, &mut emit).await;
    }
    result
}
async fn post(
    client: &reqwest::Client,
    endpoint: &ChatEndpoint,
    protocol: Protocol,
    url: reqwest::Url,
    body: &Value,
    emit: &mut (impl FnMut(StreamChunk) + Send),
) -> Result<ChatReply, ProbeError> {
    let mut response = client
        .post(url)
        .headers(http::headers(&endpoint.connection, protocol)?)
        .json(body)
        .send()
        .await
        .map_err(http::network_error)?;
    let status = response.status();
    if status.is_redirection() {
        return Err(http::status_error(
            "redirect",
            "The server redirected the request. Enter the final API base URL.",
            status.as_u16(),
        ));
    }
    if response
        .content_length()
        .is_some_and(|len| len > MODEL_CHAT_RESPONSE_BYTES as u64)
    {
        return Err(large());
    }
    let content_type = response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_ascii_lowercase();
    let streaming = status.is_success()
        && (content_type.contains("text/event-stream") || content_type.contains("ndjson"));
    let mut decoder = streaming.then(|| StreamDecoder::new(protocol));
    let mut wire_bytes = 0;
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(http::network_error)? {
        wire_bytes += chunk.len();
        if wire_bytes > MODEL_CHAT_RESPONSE_BYTES {
            return Err(large());
        }
        if let Some(decoder) = decoder.as_mut() {
            decoder.feed(&chunk, emit)?;
            if decoder.is_done() {
                break;
            }
        } else {
            bytes.extend_from_slice(&chunk);
        }
    }
    if let Some(decoder) = decoder {
        let (content, thinking) = decoder.finish(emit)?;
        Ok(ChatReply {
            model_steps:vec![],prompt_documents:vec![],activities:vec![],
            thinking_ms: None,
            content,
            thinking: (!thinking.is_empty()).then_some(thinking),
            model_id: endpoint.model_id.clone(),
            model_name: endpoint.model_name.clone(),
        })
    } else {
        let value = http::decode_response(status, &bytes)?;
        let reply = chat_adapters::reply(protocol, endpoint, &value)?;
        emit(StreamChunk {
            content: reply.content.clone(),
            thinking: reply.thinking.clone().unwrap_or_default(),
        });
        Ok(reply)
    }
}
fn large() -> ProbeError {
    ProbeError::new(
        "response_too_large",
        "The model response exceeds the size limit.",
    )
}
