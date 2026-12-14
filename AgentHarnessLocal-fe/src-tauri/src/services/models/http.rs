// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: HTTP client chạy ngoài luồng UI, giới hạn timeout và kích thước phản hồi ===
use super::types::{ConnectionConfig, ProbeError, Protocol};
use crate::config::{
    MODEL_ANTHROPIC_VERSION, MODEL_CONNECT_TIMEOUT_SECS, MODEL_REQUEST_TIMEOUT_SECS,
    MODEL_RESPONSE_BYTES,
};
use reqwest::{
    blocking::Client,
    header::{HeaderMap, HeaderValue, AUTHORIZATION, CONTENT_TYPE},
    redirect::Policy,
    Url,
};
use serde_json::Value;
use std::{io::Read, time::Duration};
// === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Không theo redirect và không chèn thông tin bí mật vào lỗi ===
// Dùng prefix của gateway do người dùng nhập, chỉ thêm /v1 hoặc /api khi Base URL là gốc.
pub fn endpoint(base: &Url, protocol: Protocol, model: bool) -> Url {
    let mut url = base.clone();
    let path = base.path().trim_end_matches('/');
    let prefix = match protocol {
        Protocol::Ollama => {
            if path.ends_with("/api") {
                path.to_string()
            } else {
                format!("{path}/api")
            }
        }
        _ => {
            if path.is_empty() {
                "/v1".into()
            } else {
                path.to_string()
            }
        }
    };
    let suffix = if model {
        match protocol {
            Protocol::OpenAi => "chat/completions",
            Protocol::Ollama => "chat",
            Protocol::Anthropic => "messages",
        }
    } else {
        if protocol == Protocol::Ollama {
            "tags"
        } else {
            "models"
        }
    };
    url.set_path(&format!("{prefix}/{suffix}"));
    url
}
// Mọi yêu cầu giữ kiểm tra TLS; tắt proxy tự động để địa chỉ LAN không đi qua proxy ngoài.
pub fn client() -> Result<Client, ProbeError> {
    client_with_timeout(Duration::from_secs(MODEL_REQUEST_TIMEOUT_SECS))
}
pub(super) fn client_with_timeout(timeout: impl Into<Option<Duration>>) -> Result<Client, ProbeError> {
    Client::builder()
        .connect_timeout(Duration::from_secs(MODEL_CONNECT_TIMEOUT_SECS))
        .timeout(timeout)
        .redirect(Policy::none())
        .retry(reqwest::retry::never())
        .no_proxy()
        .build()
        .map_err(|_| ProbeError::new("network", "Could not create the model HTTP client."))
}
// Header key kế thừa chuẩn adapter; không đưa key vào JSON body hoặc URL.
pub(super) fn headers(config: &ConnectionConfig, protocol: Protocol) -> Result<HeaderMap, ProbeError> {
    let mut headers = HeaderMap::new();
    headers.insert(CONTENT_TYPE, HeaderValue::from_static("application/json"));
    if config.auth != "none" {
        let (key, value) = if config.auth == "bearer" {
            (AUTHORIZATION, format!("Bearer {}", config.api_key))
        } else {
            (
                reqwest::header::HeaderName::from_static(if protocol == Protocol::Anthropic {
                    "x-api-key"
                } else {
                    "api-key"
                }),
                config.api_key.clone(),
            )
        };
        let mut value = HeaderValue::from_str(&value)
            .map_err(|_| ProbeError::new("invalid_auth", "Enter a valid API key or token."))?;
        value.set_sensitive(true);
        headers.insert(key, value);
    }
    if protocol == Protocol::Anthropic {
        headers.insert(
            "anthropic-version",
            HeaderValue::from_static(MODEL_ANTHROPIC_VERSION),
        );
    }
    Ok(headers)
}
// Lấy JSON hữu hạn; lỗi không phản chiếu nội dung server có thể chứa key hoặc dữ liệu riêng.
pub fn request(
    client: &Client,
    config: &ConnectionConfig,
    protocol: Protocol,
    url: Url,
    body: Option<&Value>,
) -> Result<Value, ProbeError> {
    let request = if let Some(body) = body {
        client.post(url).json(body)
    } else {
        client.get(url)
    };
    let response = request
        .headers(headers(config, protocol)?)
        .send()
        .map_err(network_error)?;
    let status = response.status();
    if status.is_redirection() {
        return Err(status_error(
            "redirect",
            "The server redirected the request. Enter the final API base URL.",
            status.as_u16(),
        ));
    }
    if response
        .content_length()
        .is_some_and(|len| len > MODEL_RESPONSE_BYTES as u64)
    {
        return Err(ProbeError::new(
            "response_too_large",
            "The server response exceeds the connection test limit.",
        ));
    }
    let mut bytes = Vec::new();
    response
        .take(MODEL_RESPONSE_BYTES as u64 + 1)
        .read_to_end(&mut bytes)
        .map_err(read_error)?;
    if bytes.len() > MODEL_RESPONSE_BYTES {
        return Err(ProbeError::new(
            "response_too_large",
            "The server response exceeds the connection test limit.",
        ));
    }
    decode_response(status,&bytes)
}
pub(super) fn decode_response(status:reqwest::StatusCode,bytes:&[u8])->Result<Value,ProbeError>{
    let body = serde_json::from_slice::<Value>(bytes);
    if !status.is_success() {
        if status.as_u16()==400&&body.as_ref().ok().is_some_and(|value|value.pointer("/error/param").and_then(Value::as_str)==Some("reasoning_effort")){return Err(status_error("thinking","This model does not support the selected Thinking setting.",400));}
        if status.as_u16()==400&&body.as_ref().ok().is_some_and(|value|value.pointer("/error/type").and_then(Value::as_str)==Some("invalid_request_error")&&value.pointer("/error/message").and_then(Value::as_str).is_some_and(|message|{let text=message.to_ascii_lowercase();text.contains("thinking")&&text.contains("adaptive")})){return Err(status_error("thinking_parameter","The model requires a different Thinking mode.",400));}
        if status.as_u16() == 400
            && body.as_ref().ok().is_some_and(|body| {
                body.pointer("/error/param").and_then(Value::as_str) == Some("max_tokens")
                    && matches!(
                        body.pointer("/error/code").and_then(Value::as_str),
                        Some("unsupported_parameter" | "unknown_parameter")
                    )
            })
        {
            return Err(status_error(
                "token_parameter",
                "The server requires max_completion_tokens.",
                400,
            ));
        }
        let(code,message)=match status.as_u16(){401|403=>("authentication","Authentication failed. Check the API key or token."),404=>("not_found","The API endpoint or model was not found. Check the base URL, API format and model ID."),429=>("rate_limit","The server rejected the request due to a rate or quota limit."),_=>("http","The server rejected the connection test.")};
        return Err(status_error(code, message, status.as_u16()));
    }
    body.map_err(|_| {
        ProbeError::new(
            "invalid_response",
            "The server did not return a valid model API response.",
        )
    })
}
fn status_error(code: &'static str, message: &'static str, status: u16) -> ProbeError {
    ProbeError {
        code,
        message,
        status: Some(status),
    }
}
pub(super) fn network_error(error: reqwest::Error) -> ProbeError {
    if error.is_timeout() {
        ProbeError::new("timeout", "The model connection test timed out.")
    } else {
        ProbeError::new(
            "network",
            "Could not reach the model server. Check the address, network and TLS certificate.",
        )
    }
}

fn read_error(error: std::io::Error) -> ProbeError {
    if error.kind() == std::io::ErrorKind::TimedOut
        || error
            .get_ref()
            .and_then(|source| source.downcast_ref::<reqwest::Error>())
            .is_some_and(reqwest::Error::is_timeout)
    {
        ProbeError::new("timeout", "The model connection test timed out.")
    } else {
        ProbeError::new(
            "network",
            "Could not read the server response. Check the connection or timeout.",
        )
    }
}
