// Chỉ theo dõi phản hồi trong phạm vi một lần gọi của Agent. Không ghi request hay header.
use super::types::ProbeError;
use crate::config::MODEL_RECOVERY_LIMIT;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{cell::RefCell, future::Future};

tokio::task_local! { static TRACE: RefCell<Capture>; }

#[derive(Default)]
pub(crate) struct Capture {
    bytes: Vec<u8>,
    status: Option<u16>,
    parser: Option<String>,
    tool_error: Option<Value>,
    streaming: bool,
    invalid_call: Option<[u8; 32]>,
    repeated: bool,
    step: Option<(&'static str, String)>,
}

pub(crate) async fn capture<T>(future: impl Future<Output = T>) -> (T, Capture) {
    TRACE
        .scope(RefCell::default(), async {
            let result = future.await;
            (result, TRACE.with(|cell| cell.take()))
        })
        .await
}

pub fn active() -> bool {
    TRACE.try_with(|_| ()).is_ok()
}

pub fn begin(status: u16, streaming: bool) {
    let _ = TRACE.try_with(|cell| {
        *cell.borrow_mut() = Capture {
            status: Some(status),
            streaming,
            ..Default::default()
        }
    });
}

pub fn receive(bytes: &[u8]) {
    let _ = TRACE.try_with(|cell| {
        cell.borrow_mut().bytes.extend_from_slice(bytes);
    });
}

pub(super) fn tool_error(details: Value, name: &str, args: &Value) {
    let _ = TRACE.try_with(|cell| {
        let mut trace = cell.borrow_mut();
        // Không so sánh ID do nhà cung cấp tạo hay văn bản đi kèm lệnh.
        let mut args = args.clone();
        args.sort_all_objects();
        let mut hash = Sha256::new();
        serde_json::to_writer(&mut hash, &(name, args)).expect("JSON values serialize");
        trace.invalid_call = Some(hash.finalize().into());
        trace.tool_error = Some(details);
    });
}

pub fn parser(message: impl ToString) {
    let _ = TRACE.try_with(|cell| cell.borrow_mut().parser = Some(message.to_string()));
}

#[derive(Default)]
struct Metadata {
    finish: Option<String>,
    input: Option<u64>,
    output: Option<u64>,
    content_length: usize,
    calls: usize,
}

impl Metadata {
    fn observe(&mut self, v: &Value) {
        let number = |paths: &[&str]| paths.iter().find_map(|p| v.pointer(p)?.as_u64());
        self.input = number(&[
            "/prompt_eval_count",
            "/usage/prompt_tokens",
            "/usage/input_tokens",
            "/message/usage/input_tokens",
        ])
        .or(self.input);
        self.output = number(&[
            "/eval_count",
            "/usage/completion_tokens",
            "/usage/output_tokens",
        ])
        .or(self.output);
        if let Some(reason) = [
            "/done_reason",
            "/choices/0/finish_reason",
            "/delta/stop_reason",
            "/stop_reason",
            "/finish_reason",
        ]
        .iter()
        .find_map(|p| v.pointer(p)?.as_str())
        {
            self.finish = Some(reason.to_owned());
        }
        for p in [
            "/message",
            "/choices/0/message",
            "/choices/0/delta",
            "/delta",
        ] {
            if let Some(m) = v.pointer(p) {
                self.content_length += m["content"]
                    .as_str()
                    .or_else(|| m["text"].as_str())
                    .unwrap_or("")
                    .chars()
                    .count();
                if let Some(calls) = m["tool_calls"].as_array() {
                    self.calls += calls
                        .iter()
                        .filter(|c| c.pointer("/function/name").is_some())
                        .count();
                }
            }
        }
        for block in v["content"]
            .as_array()
            .into_iter()
            .flatten()
            .chain(v.get("content_block"))
        {
            if block["type"] == "tool_use" {
                self.calls += 1;
            }
            if block["type"] == "text" {
                self.content_length += block["text"].as_str().unwrap_or("").chars().count();
            }
        }
    }
}

pub struct Diagnostic {
    pub metadata: String,
    pub raw: String,
    pub retry: bool,
    pub feedback: String,
}

fn raw_body(bytes: Vec<u8>) -> (String, &'static str) {
    match String::from_utf8(bytes) {
        Ok(text) => (text, "utf-8"),
        Err(error) => {
            use base64::{engine::general_purpose::STANDARD, Engine};
            (STANDARD.encode(error.as_bytes()), "base64")
        }
    }
}

impl Capture {
    pub(crate) fn at_step(mut self, name: &'static str, instruction: String) -> Self {
        self.step = Some((name, instruction));
        self
    }

    pub(crate) fn prepare_retry(
        mut self,
        seen: &mut std::collections::HashSet<[u8; 32]>,
        problem: &ProbeError,
    ) -> Self {
        if let Some(key) = self.invalid_call.or_else(|| {
            (matches!(
                problem.code,
                "invalid_tool_arguments" | "incomplete_tool_batch"
            ) && !self.bytes.is_empty())
            .then(|| Sha256::digest(&self.bytes).into())
        }) {
            self.repeated = !seen.insert(key);
        }
        self
    }

    pub(crate) fn accepted(self, model: &str, attempt: usize) -> Diagnostic {
        let bytes = self.bytes.len();
        let (raw, encoding) = raw_body(self.bytes);
        let fields = json!({"model":model,"retry_count":attempt,"retry_limit":MODEL_RECOVERY_LIMIT,
            "http_status":self.status,"stop_reason":"accepted","retrying":false,
            "response_bytes":bytes,"raw_encoding":encoding});
        Diagnostic {
            metadata: serde_json::to_string_pretty(&fields).unwrap(),
            raw,
            retry: false,
            feedback: String::new(),
        }
    }

    pub fn diagnose(
        self,
        problem: &ProbeError,
        model: &str,
        attempt: usize,
        allow_retry: bool,
    ) -> Diagnostic {
        let mut meta = Metadata::default();
        let byte_count = self.bytes.len();
        let (raw, encoding) = raw_body(self.bytes);
        let mut record = |line: &str| {
            let data = line.strip_prefix("data:").unwrap_or(line).trim();
            if let Ok(value) = serde_json::from_str::<Value>(data) {
                meta.observe(&value);
            }
        };
        if self.streaming {
            raw.lines().for_each(record);
        } else {
            record(&raw);
        }
        let status = problem.status.or(self.status);
        let reason = meta.finish.as_deref().unwrap_or("");
        let retry = allow_retry
            && !self.repeated
            && attempt < MODEL_RECOVERY_LIMIT
            && !matches!(
                reason,
                "content_filter" | "safety" | "refusal" | "model_context_window_exceeded"
            )
            && match status {
                Some(n) if n >= 300 => {
                    crate::config::model_http_error(n).is_some_and(|entry| entry.retry)
                }
                _ => matches!(
                    problem.code,
                    "invalid_response"
                        | "invalid_tool_arguments"
                        | "incomplete_tool_batch"
                        | "thinking_only"
                        | "stream_incomplete"
                        | "stream_error"
                        | "network"
                        | "timeout"
                        | "model_timeout"
                        | "colab_model_error"
                ),
            };
        let parser_error = self.parser.or_else(|| {
            matches!(
                problem.code,
                "invalid_response"
                    | "invalid_tool_arguments"
                    | "incomplete_tool_batch"
                    | "stream_incomplete"
                    | "thinking_only"
            )
            .then(|| problem.message.to_owned())
        });
        let location = parser_error
            .as_deref()
            .and_then(|text| text.rsplit_once(" at line "))
            .and_then(|(_, pos)| pos.split_once(" column "))
            .and_then(|(line, col)| Some((line.parse::<usize>().ok()?, col.parse::<usize>().ok()?)))
            .map(|(line, col)| format!(" JSON parser failed at line {line}, column {col}."))
            .unwrap_or_default();
        let mut fields = json!({"model":model,"error":problem.code,"http_status":status,
            "finish_reason":meta.finish,"message":problem.message,"parser_error":parser_error,"retry_count":attempt,"retrying":retry,
            "content_length":meta.content_length,"tool_calls_count":meta.calls,
            "input_tokens":meta.input,"output_tokens":meta.output,"response_bytes":byte_count,"raw_encoding":encoding});
        let reason = match reason {
            "length" | "max_tokens" => " Token limit reached. Keep the next reply short.",
            _ => "",
        };
        // Chỉ gửi chẩn đoán tin cậy, không đưa dữ liệu thô vào system prompt.
        fields["retry_limit"] = json!(MODEL_RECOVERY_LIMIT);
        if self.repeated {
            fields["stop_reason"] = json!("repeated_call");
        } else if attempt >= MODEL_RECOVERY_LIMIT {
            fields["stop_reason"] = json!("retry_limit");
        }
        let mut feedback = format!(
            "{}.{reason}{location} Retry the current step only. No call from this response ran.",
            problem.code
        );
        if let Some(report) = self.tool_error {
            feedback = format!("No calls in this batch ran. Tool validation error: {report}");
            fields["tool_calls_count"] = report["batch_size"].clone();
            fields["parser_error"] = report["code"].clone();
            fields["tool_error"] = report;
        }
        if let Some((name, instruction)) = self.step {
            fields["retry_step"] = json!(name);
            if retry {
                let correction = match problem.code {
                    "invalid_response" | "thinking_only" if matches!(name, "web_fetch" | "web_fetch_guide") => "Return exactly one tool call, without answer text.",
                    "invalid_response" | "thinking_only" if name == "web_cite" => "Return a non-empty answer with a citation.",
                    "invalid_response" | "thinking_only" => "Provide non-empty answer text or a valid tool call.",
                    "invalid_tool_arguments" | "incomplete_tool_batch" => "Fix the reported arguments and use only declared fields.",
                    "stream_incomplete" | "stream_error" => "Return one complete response.",
                    _ => "Resume from the last confirmed result.",
                };
                let format = match attempt {
                    0 => "Follow the current step.",
                    1 if name == "web_cite" => "Write a short answer and a link.",
                    1 => "The previous correction failed. Send one action without commentary.",
                    _ => "Final attempt. Use the smallest valid response. No examples or code fences.",
                };
                feedback.push_str(&format!(
                    "\nRetry {}/{}. {correction} {format}\n{instruction}",
                    attempt + 1, MODEL_RECOVERY_LIMIT
                ));
            }
        }
        if retry {
            fields["retry_feedback"] = json!(feedback);
        }
        Diagnostic {
            metadata: serde_json::to_string_pretty(&fields).unwrap(),
            raw,
            retry,
            feedback,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_response_fields_and_does_not_retry_filter_or_auth() {
        let response = json!({"choices":[{"finish_reason":"content_filter","message":{
            "reasoning_content":"private","content":"fixture-key"}}]});
        let capture = Capture {
            bytes: response.to_string().into_bytes(),
            ..Default::default()
        };
        let report = capture.diagnose(
            &ProbeError::new("invalid_response", "invalid"),
            "fixture",
            0,
            true,
        );
        assert!(!report.retry);
        assert_eq!(report.raw, response.to_string());
        assert!(!report.feedback.contains("fixture-key"));
        assert!(report.metadata.contains("content_filter"));
        assert!(
            !Capture::default()
                .diagnose(
                    &ProbeError::new("authentication", "401"),
                    "fixture",
                    0,
                    true
                )
                .retry
        );
    }

    #[test]
    fn full_stream_preserves_lines_and_does_not_inject_payload() {
        let data = format!(
            "data: {}\n\ndata: {}\n\n",
            json!({"delta":{"text":"ế".repeat(40000)}}),
            json!({"delta":{"stop_reason":"max_tokens"},"usage":{"output_tokens":55}})
        );
        let capture = Capture {
            bytes: data.clone().into_bytes(),
            streaming: true,
            ..Default::default()
        };
        let report = capture.diagnose(
            &ProbeError::new("invalid_response", "invalid"),
            "fixture",
            0,
            true,
        );
        let info: Value = serde_json::from_str(&report.metadata).unwrap();
        assert_eq!(info["finish_reason"], "max_tokens");
        assert_eq!(info["output_tokens"], 55);
        assert_eq!(report.raw, data);
        assert!(!report.feedback.contains('ế'));
    }

    #[tokio::test]
    async fn preserves_split_utf8_and_malformed_stream_bytes() {
        let body = "data:  <think>ế</think>\r\n\r\ninvalid JSON  ";
        let (_, trace) = capture(async {
            begin(200, true);
            for chunk in body.as_bytes().chunks(1) {
                receive(chunk);
            }
        })
        .await;
        let error = ProbeError::new("invalid_response", "invalid");
        assert_eq!(trace.diagnose(&error, "fixture", 0, true).raw, body);
        let invalid = Capture {
            bytes: vec![0xff, 0x00],
            ..Default::default()
        };
        let report = invalid.diagnose(&error, "fixture", 0, true);
        assert_eq!(report.raw, "/wA=");
        assert!(report.metadata.contains("base64"));
    }
}
