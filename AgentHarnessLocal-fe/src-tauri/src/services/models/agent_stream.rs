// Bounded SSE/NDJSON decoder. Native call fragments stay inert until a complete reply.
use super::{
    agent_adapters::{complete_openai_call, gemini_tool_signature, incomplete_tool_batch, invalid, large, parse_arguments, tool_id, validate_reply},
    stream_decoder::StreamChunk,
    types::{ProbeError, Protocol},
};
use crate::{
    config::{
        AGENT_TOOL_CONTENT_BYTES, MODEL_CHAT_RESPONSE_BYTES,
        MODEL_CHAT_STREAM_FRAME_BYTES, MODEL_FIELD_LIMIT,
    },
    services::agent_types::{ModelToolReply, ToolCall},
};
use serde_json::Value;
use std::collections::{BTreeMap, HashSet};
#[derive(Default)]
struct PendingCall {
    id: String,
    name: String,
    arguments: String,
    object: Option<Value>,
    closed: bool,
    gemini_signature: Option<String>,
}
pub struct AgentStream {
    protocol: Protocol,
    gemini: bool,
    indexless_calls: Vec<ToolCall>,
    gemini_tool_signatures: BTreeMap<String, String>,
    buffer: Vec<u8>,
    content: String,
    thinking: String,
    calls: BTreeMap<usize, PendingCall>,
    blocks: BTreeMap<usize, Value>,
    closed_blocks: HashSet<usize>,
    provider_bytes: usize,
    done: bool,
}
impl AgentStream {
    pub fn new(protocol: Protocol) -> Self {
        Self {
            protocol,
            gemini: false,
            indexless_calls: Vec::new(),
            gemini_tool_signatures: BTreeMap::new(),
            buffer: Vec::new(),
            content: String::new(),
            thinking: String::new(),
            calls: BTreeMap::new(),
            blocks: BTreeMap::new(),
            closed_blocks: HashSet::new(),
            provider_bytes: 0,
            done: false,
        }
    }
    pub fn with_gemini_tool_calls(mut self, enabled: bool) -> Self {
        self.gemini = enabled;
        self
    }
    pub fn is_done(&self) -> bool {
        self.done
    }
    pub fn feed(
        &mut self,
        bytes: &[u8],
        emit: &mut impl FnMut(StreamChunk),
    ) -> Result<(), ProbeError> {
        if self.done {
            return Ok(());
        }
        self.buffer.extend_from_slice(bytes);
        let mut consumed = 0;
        loop {
            let view = &self.buffer[consumed..];
            let next = if self.protocol == Protocol::Ollama {
                view.iter().position(|b| *b == b'\n').map(|n| (n, 1))
            } else {
                let lf = view.windows(2).position(|w| w == b"\n\n").map(|n| (n, 2));
                let crlf = view
                    .windows(4)
                    .position(|w| w == b"\r\n\r\n")
                    .map(|n| (n, 4));
                match (lf, crlf) {
                    (Some(a), Some(b)) => Some(if a.0 < b.0 { a } else { b }),
                    (a, b) => a.or(b),
                }
            };
            let Some((length, separator)) = next else {
                break;
            };
            if length > MODEL_CHAT_STREAM_FRAME_BYTES {
                return Err(large());
            }
            let record = self.buffer[consumed..consumed + length].to_vec();
            consumed += length + separator;
            self.record(&record, emit)?;
            if self.done {
                self.buffer.clear();
                return Ok(());
            }
        }
        self.buffer.drain(..consumed);
        if self.buffer.len() > MODEL_CHAT_STREAM_FRAME_BYTES {
            return Err(large());
        }
        Ok(())
    }
    pub fn finish(
        mut self,
        emit: &mut impl FnMut(StreamChunk),
    ) -> Result<ModelToolReply, ProbeError> {
        if !self.done && !self.buffer.is_empty() {
            let record = std::mem::take(&mut self.buffer);
            self.record(&record, emit)?;
        }
        if !self.done {
            return Err(ProbeError::new(
                "stream_incomplete",
                "The response stream ended unexpectedly. The received text has been kept.",
            ));
        }
        if self.protocol == Protocol::Anthropic
            && self
                .blocks
                .keys()
                .any(|index| !self.closed_blocks.contains(index))
        {
            return Err(invalid());
        }
        let mut calls = self.indexless_calls;
        for (index, call) in self.calls {
            if self.protocol == Protocol::Anthropic && !call.closed {
                return Err(invalid());
            }
            let arguments = if call.arguments.is_empty() {
                call.object.ok_or_else(invalid)?
            } else {
                if call
                    .object
                    .as_ref()
                    .is_some_and(|v| v.as_object().is_none_or(|o| !o.is_empty()))
                {
                    return Err(invalid());
                }
                parse_arguments(&Value::String(call.arguments), true)?
            };
            if self.protocol == Protocol::Anthropic {
                self.blocks.get_mut(&index).ok_or_else(invalid)?["input"] = arguments.clone();
            }
            if let Some(signature) = call.gemini_signature {
                self.gemini_tool_signatures.insert(call.id.clone(), signature);
            }
            calls.push(ToolCall {
                id: call.id,
                name: call.name,
                arguments,
            });
        }
        validate_reply(
            self.protocol,
            ModelToolReply {
                environment_envelope: None,
                retried_without_thinking: false,
                content: self.content,
                thinking: (!self.thinking.is_empty()).then_some(self.thinking),
                calls,
                gemini_tool_signatures: self.gemini_tool_signatures,
                provider_blocks: (self.protocol == Protocol::Anthropic)
                    .then(|| Value::Array(self.blocks.into_values().collect())),
            },
        )
    }
    fn record(
        &mut self,
        bytes: &[u8],
        emit: &mut impl FnMut(StreamChunk),
    ) -> Result<(), ProbeError> {
        let text = std::str::from_utf8(bytes).map_err(|_| invalid())?;
        let data = if self.protocol == Protocol::Ollama {
            text.trim().to_string()
        } else {
            text.lines()
                .filter_map(|line| {
                    line.trim_end_matches('\r')
                        .strip_prefix("data:")
                        .map(|s| s.strip_prefix(' ').unwrap_or(s))
                })
                .collect::<Vec<_>>()
                .join("\n")
        };
        if data.trim().is_empty() {
            return Ok(());
        }
        if self.protocol == Protocol::OpenAi && data.trim() == "[DONE]" {
            self.done = true;
            return Ok(());
        }
        let value: Value = serde_json::from_str(&data).map_err(|e| {super::response_diagnostic::parser(e); invalid()})?;
        if value.get("error").is_some_and(|v| !v.is_null()) || value["type"] == "error" {
            return Err(ProbeError::new(
                "stream_error",
                "The model reported an error while streaming. The received text has been kept.",
            ));
        }
        let mut delta = StreamChunk::default();
        match self.protocol {
            Protocol::OpenAi => {
                if let Some(choice) =
                    value
                        .get("choices")
                        .and_then(Value::as_array)
                        .and_then(|choices| {
                            choices
                                .iter()
                                .find(|c| c.get("index").and_then(Value::as_u64).unwrap_or(0) == 0)
                        })
                {
                    let message = &choice["delta"];
                    delta = super::chat_adapters::openai_stream_text(message);
                    if let Some(calls) = message.get("tool_calls").filter(|v| !v.is_null()) {
                        for fragment in calls.as_array().ok_or_else(invalid)? {
                            if self.gemini && fragment.get("index").is_none() {
                                // Gemini can send complete tool calls with no OpenAI fragment index.
                                // Never guess the identity of an unindexed fragment.
                                if !self.calls.is_empty() {
                                    return Err(invalid());
                                }
                                let call = complete_openai_call(fragment)?;
                                if let Some(signature) = gemini_tool_signature(fragment) {
                                    self.gemini_tool_signatures.insert(call.id.clone(), signature.into());
                                }
                                self.indexless_calls.push(call);
                                continue;
                            }
                            if !self.indexless_calls.is_empty() {
                                return Err(invalid());
                            }
                            let index = fragment["index"]
                                .as_u64()
                                .and_then(|v| usize::try_from(v).ok())
                                .ok_or_else(invalid)?;
                            if fragment.get("type").is_some_and(|v| v != "function") {
                                return Err(invalid());
                            }
                            let call = self.calls.entry(index).or_default();
                            if let Some(signature) = self.gemini.then(|| gemini_tool_signature(fragment)).flatten() {
                                if call.gemini_signature.as_deref().is_some_and(|previous| previous != signature) {
                                    return Err(invalid());
                                }
                                call.gemini_signature = Some(signature.into());
                            }
                            append(&mut call.id, fragment.get("id"), MODEL_FIELD_LIMIT)?;
                            append(
                                &mut call.name,
                                fragment.pointer("/function/name"),
                                MODEL_FIELD_LIMIT,
                            )?;
                            append(
                                &mut call.arguments,
                                fragment.pointer("/function/arguments"),
                                AGENT_TOOL_CONTENT_BYTES,
                            )?;
                        }
                    }
                    if let Some(reason) = choice["finish_reason"].as_str().filter(|s| !s.is_empty())
                    {
                        let truncated_thought = reason == "length"
                            && self.calls.is_empty()
                            && self.indexless_calls.is_empty()
                            && self.content.trim().is_empty()
                            && delta.content.trim().is_empty()
                            && !(self.thinking.trim().is_empty() && delta.thinking.trim().is_empty());
                        if !matches!(reason, "stop" | "tool_calls") && !truncated_thought {
                            super::response_diagnostic::parser("Unexpected choices[0].finish_reason");
                            return Err(invalid());
                        }
                        self.done = true;
                    }
                }
            }
            Protocol::Ollama => {
                let message = &value["message"];
                delta.content = message
                    .get("content")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .into();
                delta.thinking = message
                    .get("thinking")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .into();
                if let Some(calls) = message.get("tool_calls").filter(|v| !v.is_null()) {
                    for fragment in calls.as_array().ok_or_else(invalid)? {
                        let explicit = fragment
                            .pointer("/function/index")
                            .or_else(|| fragment.get("index"));
                        let index = if let Some(index) = explicit {
                            index
                                .as_u64()
                                .and_then(|v| usize::try_from(v).ok())
                                .ok_or_else(invalid)?
                        } else {
                            self.calls.len()
                        };
                        let call = self.calls.entry(index).or_default();
                        if call.id.is_empty() {
                            call.id = fragment
                                .get("id")
                                .and_then(Value::as_str)
                                .map(str::to_string)
                                .unwrap_or_else(tool_id);
                        } else if fragment
                            .get("id")
                            .is_some_and(|v| v.as_str() != Some(call.id.as_str()))
                        {
                            return Err(invalid());
                        }
                        append(
                            &mut call.name,
                            fragment.pointer("/function/name"),
                            MODEL_FIELD_LIMIT,
                        )?;
                        if let Some(args) = fragment.pointer("/function/arguments") {
                            if args.is_string() {
                                append(&mut call.arguments, Some(args), AGENT_TOOL_CONTENT_BYTES)?;
                            } else if args.is_object() && call.object.is_none() {
                                call.object = Some(args.clone());
                            } else {
                                return Err(invalid());
                            }
                        }
                    }
                }
                if value["done"] == true {
                    if value["done_reason"] == "length" && !self.calls.is_empty() {
                        return Err(incomplete_tool_batch());
                    }
                    if value["done_reason"] == "length"
                        && (!self.content.trim().is_empty()
                            || !delta.content.trim().is_empty()
                            || (self.thinking.trim().is_empty()
                                && delta.thinking.trim().is_empty()))
                    {
                        super::response_diagnostic::parser("Ollama done_reason=length: response cut off at the token limit");
                        return Err(invalid());
                    }
                    self.done = true;
                }
            }
            Protocol::Anthropic => match value["type"].as_str() {
                Some("content_block_start") => {
                    let block = &value["content_block"];
                    let block_index = index(&value)?;
                    if !block.is_object() || self.blocks.contains_key(&block_index) {
                        return Err(invalid());
                    }
                    self.provider_bytes = self
                        .provider_bytes
                        .saturating_add(serde_json::to_vec(block).map_err(|_| invalid())?.len());
                    if self.provider_bytes > MODEL_CHAT_RESPONSE_BYTES {
                        return Err(large());
                    }
                    self.blocks.insert(block_index, block.clone());
                    match block["type"].as_str() {
                        Some("tool_use") => {
                            let index = index(&value)?;
                            if self.calls.contains_key(&index) {
                                return Err(invalid());
                            }
                            let call = self.calls.entry(index).or_default();
                            call.id = block["id"].as_str().ok_or_else(invalid)?.into();
                            call.name = block["name"].as_str().ok_or_else(invalid)?.into();
                            if call.id.len() > MODEL_FIELD_LIMIT
                                || call.name.len() > MODEL_FIELD_LIMIT
                            {
                                return Err(large());
                            }
                            call.object = Some(parse_arguments(&block["input"], false)?);
                        }
                        Some("text") => {
                            delta.content = block["text"].as_str().ok_or_else(invalid)?.into()
                        }
                        Some("thinking") => {
                            delta.thinking = block["thinking"].as_str().ok_or_else(invalid)?.into()
                        }
                        _ => {}
                    }
                }
                Some("content_block_delta") => {
                    let block_index = index(&value)?;
                    if self.closed_blocks.contains(&block_index)
                        || !self.blocks.contains_key(&block_index)
                    {
                        return Err(invalid());
                    }
                    self.provider_bytes = self.provider_bytes.saturating_add(
                        serde_json::to_vec(&value["delta"])
                            .map_err(|_| invalid())?
                            .len(),
                    );
                    if self.provider_bytes > MODEL_CHAT_RESPONSE_BYTES {
                        return Err(large());
                    }
                    match value.pointer("/delta/type").and_then(Value::as_str) {
                        Some("input_json_delta") => {
                            let call = self.calls.get_mut(&index(&value)?).ok_or_else(invalid)?;
                            if call.closed {
                                return Err(invalid());
                            }
                            append(
                                &mut call.arguments,
                                value.pointer("/delta/partial_json"),
                                AGENT_TOOL_CONTENT_BYTES,
                            )?;
                        }
                        Some("text_delta") => {
                            append_block(
                                self.blocks.get_mut(&block_index).ok_or_else(invalid)?,
                                "text",
                                "text",
                                value.pointer("/delta/text"),
                            )?;
                            delta.content =
                                value["delta"]["text"].as_str().ok_or_else(invalid)?.into()
                        }
                        Some("thinking_delta") => {
                            append_block(
                                self.blocks.get_mut(&block_index).ok_or_else(invalid)?,
                                "thinking",
                                "thinking",
                                value.pointer("/delta/thinking"),
                            )?;
                            delta.thinking = value["delta"]["thinking"]
                                .as_str()
                                .ok_or_else(invalid)?
                                .into()
                        }
                        Some("signature_delta") => {
                            append_block(
                                self.blocks.get_mut(&block_index).ok_or_else(invalid)?,
                                "thinking",
                                "signature",
                                value.pointer("/delta/signature"),
                            )?;
                        }
                        Some("citations_delta") => {
                            let block = self.blocks.get_mut(&block_index).ok_or_else(invalid)?;
                            if block["type"] != "text" {
                                return Err(invalid());
                            }
                            let citation = value
                                .pointer("/delta/citation")
                                .ok_or_else(invalid)?
                                .clone();
                            if block.get("citations").is_none() {
                                block["citations"] = Value::Array(Vec::new());
                            }
                            block["citations"]
                                .as_array_mut()
                                .ok_or_else(invalid)?
                                .push(citation);
                        }
                        _ => {}
                    }
                }
                Some("content_block_stop") => {
                    let block_index = index(&value)?;
                    if !self.blocks.contains_key(&block_index)
                        || !self.closed_blocks.insert(block_index)
                    {
                        return Err(invalid());
                    }
                    if let Some(call) = self.calls.get_mut(&index(&value)?) {
                        if call.closed {
                            return Err(invalid());
                        }
                        call.closed = true;
                    }
                }
                Some("message_delta") => {
                    if matches!(
                        value.pointer("/delta/stop_reason").and_then(Value::as_str),
                        Some("max_tokens" | "model_context_window_exceeded")
                    ) {
                        return Err(invalid());
                    }
                }
                Some("message_stop") => self.done = true,
                _ => {}
            },
        }
        if self.content.len() + self.thinking.len() + delta.content.len() + delta.thinking.len()
            > MODEL_CHAT_RESPONSE_BYTES
        {
            return Err(large());
        }
        if !delta.content.is_empty() || !delta.thinking.is_empty() {
            self.content.push_str(&delta.content);
            self.thinking.push_str(&delta.thinking);
            emit(delta);
        }
        Ok(())
    }
}
fn append_block(
    block: &mut Value,
    block_type: &str,
    field: &str,
    fragment: Option<&Value>,
) -> Result<(), ProbeError> {
    if block["type"] != block_type {
        return Err(invalid());
    }
    let text = fragment.and_then(Value::as_str).ok_or_else(invalid)?;
    if block.get(field).is_none() {
        block[field] = Value::String(String::new());
    }
    let target = block[field].as_str().ok_or_else(invalid)?;
    if target.len().saturating_add(text.len()) > MODEL_CHAT_RESPONSE_BYTES {
        return Err(large());
    }
    if let Value::String(target) = &mut block[field] {
        target.push_str(text);
    }
    Ok(())
}
fn append(target: &mut String, fragment: Option<&Value>, limit: usize) -> Result<(), ProbeError> {
    if let Some(fragment) = fragment.filter(|v| !v.is_null()) {
        let text = fragment.as_str().ok_or_else(invalid)?;
        if target.len().saturating_add(text.len()) > limit {
            return Err(large());
        }
        target.push_str(text);
    }
    Ok(())
}
fn index(value: &Value) -> Result<usize, ProbeError> {
    value["index"]
        .as_u64()
        .and_then(|v| usize::try_from(v).ok())
        .ok_or_else(invalid)
}
