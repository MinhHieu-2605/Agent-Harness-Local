// Native tool HTTP requests: connect timeout only; no timer truncates model generation.
use super::{
    agent_adapters, chat_adapters,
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
    emit: impl FnMut(StreamChunk) + Send,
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
    let body = agent_adapters::body_for_mode(protocol, endpoint, messages, thinking, code_mode)?;
    // The initial request has no function schemas. Buffer only a possible
    // standalone mode lookup, never ordinary prose or code examples.
    let mut emit = emit;
    let mut candidate = messages.first().is_some_and(|m| m.project_selected.is_some());
    let mut pending = String::new();
    let reply = post_with_fallbacks(&client, endpoint, protocol, url, body, thinking, |mut chunk| {
        if candidate {
            pending.push_str(&chunk.content);
            let prefix = pending.trim_start();
            candidate = "<tool_call>".starts_with(prefix) || prefix.starts_with("<tool_call>");
            chunk.content = if candidate { String::new() } else { std::mem::take(&mut pending) };
        }
        if !chunk.content.is_empty() || !chunk.thinking.is_empty() {
            emit(chunk);
        }
    }).await?;
    if candidate && reply.calls.is_empty() {
        let raw = reply.content.trim().strip_prefix("<tool_call>")
            .and_then(|s| s.strip_suffix("</tool_call>"));
        let lookup = raw.and_then(|s| serde_json::from_str::<Value>(s).ok());
        if lookup.as_ref().is_some_and(|call| {
            call.as_object().is_some_and(|fields| fields.len() == 2)
                && call["name"] == "read_mode"
                && crate::services::tool_catalog::valid("read_mode", &call["arguments"])
        }) {
            let mut parsed = super::agent_colab::reply(reply.content.trim())?;
            parsed.environment_envelope = Some(reply.content);
            parsed.thinking = reply.thinking;
            parsed.retried_without_thinking = reply.retried_without_thinking;
            return Ok(parsed);
        }
    }
    if !pending.is_empty() {
        emit(StreamChunk { content: pending, thinking: String::new() });
    }
    Ok(reply)
}
async fn post_with_fallbacks(
    client: &reqwest::Client,
    endpoint: &ChatEndpoint,
    protocol: Protocol,
    url: reqwest::Url,
    mut body: Value,
    thinking: bool,
    mut emit: impl FnMut(StreamChunk) + Send,
) -> Result<ModelToolReply, ProbeError> {
    let mut emitted_answer = false;
    let mut result = post(client, endpoint, protocol, url.clone(), &body, &mut |chunk: StreamChunk| {
        emitted_answer |= !chunk.content.trim().is_empty();
        emit(chunk);
    }).await;
    if protocol == Protocol::OpenAi && result.as_ref().is_err_and(|e| e.code == "token_parameter") {
        let tokens = body
            .as_object_mut()
            .and_then(|body| body.remove("max_tokens"))
            .ok_or_else(agent_adapters::invalid)?;
        body["max_completion_tokens"] = tokens;
        result = post(client, endpoint, protocol, url.clone(), &body, &mut emit).await;
    }
    let gemini = protocol == Protocol::OpenAi && chat_adapters::is_gemini_flash_lite(endpoint);
    // The runner can only execute tool calls after the whole response validates.
    let retry_tool_batch = protocol == Protocol::Ollama && !emitted_answer
        && result.as_ref().is_err_and(|e| e.code == "incomplete_tool_batch");
    let retry_thinking = thinking && (protocol == Protocol::Ollama || gemini)
        && result.as_ref().is_err_and(|error| error.code == "thinking_only");
    if (retry_tool_batch || retry_thinking) && !super::response_diagnostic::active() {
        if retry_tool_batch {
            add_single_step_instruction(&mut body)?;
        }
        if gemini {
            body.as_object_mut().ok_or_else(agent_adapters::invalid)?.remove("extra_body");
            chat_adapters::apply_openai_thinking(&mut body, endpoint, false);
        } else if endpoint.supports_thinking {
            body["think"] = Value::Bool(false);
        }
        let mut reply = post(client, endpoint, protocol, url, &body, &mut emit).await?;
        reply.retried_without_thinking = thinking;
        return Ok(reply);
    }
    if protocol == Protocol::Anthropic
        && thinking
        && result
            .as_ref()
            .is_err_and(|e| e.code == "thinking_parameter")
    {
        body["thinking"] =
            serde_json::json!({"type":"enabled","budget_tokens":MODEL_CHAT_THINKING_BUDGET});
        result = post(client, endpoint, protocol, url, &body, &mut emit).await;
    }
    result
}
fn add_single_step_instruction(body: &mut Value) -> Result<(), ProbeError> {
    let messages = body["messages"].as_array_mut().ok_or_else(agent_adapters::invalid)?;
    let instruction = "The previous tool batch was rejected before execution. Emit exactly one native tool call for the next unfinished operation, then wait for its result. If a parent folder is missing, create it first using a project-relative path.";
    if let Some(system) = messages.first_mut().filter(|message| message["role"] == "system") {
        let previous = system["content"].as_str().ok_or_else(agent_adapters::invalid)?;
        system["content"] = format!("{previous}\n\n{instruction}").into();
    } else {
        messages.insert(0, serde_json::json!({"role":"system","content":instruction}));
    }
    Ok(())
}
async fn post(
    client: &reqwest::Client,
    endpoint: &ChatEndpoint,
    protocol: Protocol,
    url: reqwest::Url,
    body: &Value,
    emit: &mut (impl FnMut(StreamChunk) + Send),
) -> Result<ModelToolReply, ProbeError> {
    let response = client
        .post(url)
        .headers(http::headers(&endpoint.connection, protocol)?)
        .json(body)
        .send()
        .await
        .map_err(http::network_error)?;
    let gemini = protocol == Protocol::OpenAi && chat_adapters::is_gemini_flash_lite(endpoint);
    read_reply(response, protocol, false, gemini, emit).await
}
pub(super) async fn read_reply(
    mut response: reqwest::Response,
    protocol: Protocol,
    require_stream: bool,
    gemini: bool,
    emit: &mut (impl FnMut(StreamChunk) + Send),
) -> Result<ModelToolReply, ProbeError> {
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
    if require_stream && status.is_success() && !streaming {
        return Err(ProbeError::new("stream_expected", "The model API did not return a response stream."));
    }
    super::response_diagnostic::begin(status.as_u16(), streaming);
    let mut decoder = streaming.then(|| AgentStream::new(protocol).with_gemini_tool_calls(gemini));
    let mut wire_bytes = 0usize;
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(http::network_error)? {
        super::response_diagnostic::receive(&chunk);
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
        let value = http::decode_response(status, &bytes).inspect_err(|_| {
            if let Err(e)=serde_json::from_slice::<Value>(&bytes){super::response_diagnostic::parser(e);}
        })?;
        let result = agent_adapters::reply_for_provider(protocol, &value, gemini)?;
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
