// Native tool HTTP requests: connect timeout only; no timer truncates model generation.
use super::{
    agent_adapters,
    agent_stream::AgentStream,
    chat_types::ChatEndpoint,
    http,
    stream_decoder::StreamChunk,
    types::{ProbeError, Protocol},
    validation,
};
use crate::{
    config::{MODEL_CHAT_RESPONSE_BYTES, MODEL_CHAT_THINKING_BUDGET, MODEL_CONNECT_TIMEOUT_SECS},
    services::agent_types::{ModelToolReply, ModelTurn},
};
use serde_json::Value;
use std::time::Duration;
#[cfg(test)]
pub async fn send_stream(
    endpoint: &ChatEndpoint,
    messages: &[ModelTurn],
    thinking: bool,
    emit: impl FnMut(StreamChunk) + Send,
) -> Result<ModelToolReply, ProbeError> {
    send_stream_for_mode(endpoint, messages, thinking, false, emit).await
}
pub(crate) async fn send_stream_for_mode(
    endpoint: &ChatEndpoint,
    messages: &[ModelTurn],
    thinking: bool,
    code_mode: bool,
    mut emit: impl FnMut(StreamChunk) + Send,
) -> Result<ModelToolReply, ProbeError> {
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
    let mut body = agent_adapters::body_for_mode(protocol, endpoint, messages, thinking, code_mode)?;
    let mut result = post(&client, endpoint, protocol, url.clone(), &body, &mut emit).await;
    // A completed thinking-only round contains no executable call to replay.
    if protocol == Protocol::Ollama
        && thinking
        && result
            .as_ref()
            .is_err_and(|error| error.code == "thinking_only")
    {
        body["think"] = Value::Bool(false);
        let mut reply = post(&client, endpoint, protocol, url, &body, &mut emit).await?;
        reply.retried_without_thinking = true;
        return Ok(reply);
    }
    if protocol == Protocol::OpenAi && result.as_ref().is_err_and(|e| e.code == "token_parameter") {
        let tokens = body
            .as_object_mut()
            .and_then(|body| body.remove("max_tokens"))
            .ok_or_else(agent_adapters::invalid)?;
        body["max_completion_tokens"] = tokens;
        result = post(&client, endpoint, protocol, url.clone(), &body, &mut emit).await;
    }
    if protocol == Protocol::Anthropic
        && thinking
        && result
            .as_ref()
            .is_err_and(|e| e.code == "thinking_parameter")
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
) -> Result<ModelToolReply, ProbeError> {
    let mut response = client
        .post(url)
        .headers(http::headers(&endpoint.connection, protocol)?)
        .json(body)
        .send()
        .await
        .map_err(http::network_error)?;
    let status = response.status();
    if status.is_redirection() {
        return Err(ProbeError::new(
            "redirect",
            "The server redirected the request. Enter the final API base URL.",
        ));
    }
    if response
        .content_length()
        .is_some_and(|len| len > MODEL_CHAT_RESPONSE_BYTES as u64)
    {
        return Err(agent_adapters::large());
    }
    let content_type = response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_ascii_lowercase();
    let streaming = status.is_success()
        && (content_type.contains("text/event-stream") || content_type.contains("ndjson"));
    let mut decoder = streaming.then(|| AgentStream::new(protocol));
    let mut wire_bytes = 0usize;
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(http::network_error)? {
        wire_bytes = wire_bytes.saturating_add(chunk.len());
        if wire_bytes > MODEL_CHAT_RESPONSE_BYTES {
            return Err(agent_adapters::large());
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
        decoder.finish(emit)
    } else {
        let value = http::decode_response(status, &bytes)?;
        let result = agent_adapters::reply(protocol, &value)?;
        if !result.content.is_empty() || result.thinking.as_ref().is_some_and(|s| !s.is_empty()) {
            emit(StreamChunk {
                content: result.content.clone(),
                thinking: result.thinking.clone().unwrap_or_default(),
            });
        }
        Ok(result)
    }
}
#[cfg(test)]
#[path = "agent_network_tests.rs"]
mod tests;
