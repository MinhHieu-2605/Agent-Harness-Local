// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Giải mã SSE/NDJSON theo record, giữ UTF-8 bị cắt giữa HTTP chunks ===
use super::types::{ProbeError, Protocol};
use crate::config::{MODEL_CHAT_RESPONSE_BYTES, MODEL_CHAT_STREAM_FRAME_BYTES};
use serde_json::Value;
#[derive(Clone, Default)]
pub struct StreamChunk {
    pub content: String,
    pub thinking: String,
}
pub struct StreamDecoder {
    protocol: Protocol,
    buffer: Vec<u8>,
    content: String,
    thinking: String,
    done: bool,
}
impl StreamDecoder {
    pub fn new(protocol: Protocol) -> Self {
        Self {
            protocol,
            buffer: Vec::new(),
            content: String::new(),
            thinking: String::new(),
            done: false,
        }
    }
    pub fn is_done(&self) -> bool {
        self.done
    }
    // Chỉ phát delta khi record hoàn chỉnh; không giải mã UTF-8 từng mảnh TCP.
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
            let next = if self.protocol == Protocol::Ollama {
                self.buffer[consumed..]
                    .iter()
                    .position(|b| *b == b'\n')
                    .map(|n| (consumed + n, 1))
            } else {
                let view = &self.buffer[consumed..];
                let lf = view
                    .windows(2)
                    .position(|w| w == b"\n\n")
                    .map(|n| (consumed + n, 2));
                let crlf = view
                    .windows(4)
                    .position(|w| w == b"\r\n\r\n")
                    .map(|n| (consumed + n, 4));
                match (lf, crlf) {
                    (Some(a), Some(b)) => Some(if a.0 < b.0 { a } else { b }),
                    (a, b) => a.or(b),
                }
            };
            let Some((end, separator)) = next else {
                break;
            };
            if end - consumed > MODEL_CHAT_STREAM_FRAME_BYTES {
                return Err(large());
            }
            let record = self.buffer[consumed..end].to_vec();
            consumed = end + separator;
            self.record(&record, emit)?;
            if self.done {
                self.buffer.clear();
                return Ok(());
            }
        }
        if consumed > 0 {
            self.buffer.drain(..consumed);
        }
        if self.buffer.len() > MODEL_CHAT_STREAM_FRAME_BYTES {
            return Err(large());
        }
        Ok(())
    }
    // EOF không có dấu kết thúc hợp lệ là gián đoạn; không báo thành công với câu trả lời bị cắt.
    pub fn finish(
        mut self,
        emit: &mut impl FnMut(StreamChunk),
    ) -> Result<(String, String), ProbeError> {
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
        if self.content.trim().is_empty() {
            return Err(ProbeError::new(
                "invalid_response",
                "The model returned no text response.",
            ));
        }
        Ok((self.content, self.thinking))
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
                        .map(|data| data.strip_prefix(' ').unwrap_or(data))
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
        let value: Value = serde_json::from_str(&data).map_err(|_| invalid())?;
        if value.get("error").is_some_and(|error| !error.is_null())
            || value.get("type").and_then(Value::as_str) == Some("error")
        {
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
                        .and_then(|items| {
                            items
                                .iter()
                                .find(|c| c.get("index").and_then(Value::as_u64).unwrap_or(0) == 0)
                        })
                {
                    delta.content = choice
                        .pointer("/delta/content")
                        .or_else(|| choice.pointer("/delta/refusal"))
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .into();
                    delta.thinking = choice
                        .pointer("/delta/reasoning_content")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .into();
                    if choice
                        .get("finish_reason")
                        .and_then(Value::as_str)
                        .is_some_and(|value| !value.is_empty())
                    {
                        self.done = true;
                    }
                }
            }
            Protocol::Ollama => {
                delta.content = value
                    .pointer("/message/content")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .into();
                delta.thinking = value
                    .pointer("/message/thinking")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .into();
                self.done = value.get("done").and_then(Value::as_bool) == Some(true);
            }
            Protocol::Anthropic => match value.get("type").and_then(Value::as_str) {
                Some("message_stop") => self.done = true,
                Some("content_block_delta") => {
                    match value.pointer("/delta/type").and_then(Value::as_str) {
                        Some("text_delta") => {
                            delta.content = value
                                .pointer("/delta/text")
                                .and_then(Value::as_str)
                                .unwrap_or("")
                                .into()
                        }
                        Some("thinking_delta") => {
                            delta.thinking = value
                                .pointer("/delta/thinking")
                                .and_then(Value::as_str)
                                .unwrap_or("")
                                .into()
                        }
                        _ => {}
                    }
                }
                Some("content_block_start") => {
                    let block = &value["content_block"];
                    match block.get("type").and_then(Value::as_str) {
                        Some("text") => {
                            delta.content = block
                                .get("text")
                                .and_then(Value::as_str)
                                .unwrap_or("")
                                .into()
                        }
                        Some("thinking") => {
                            delta.thinking = block
                                .get("thinking")
                                .and_then(Value::as_str)
                                .unwrap_or("")
                                .into()
                        }
                        _ => {}
                    }
                }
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
fn invalid() -> ProbeError {
    ProbeError::new(
        "invalid_response",
        "The server returned an invalid response stream.",
    )
}
fn large() -> ProbeError {
    ProbeError::new(
        "response_too_large",
        "The model response exceeds the size limit.",
    )
}
