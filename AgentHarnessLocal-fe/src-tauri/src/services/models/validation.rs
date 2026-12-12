// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Kiểm tra dữ liệu trước khi tạo bất kỳ yêu cầu mạng nào ===
use super::types::{ConnectionConfig, ProbeError, Protocol};
use crate::config::{MODEL_API_KEY_LIMIT, MODEL_FIELD_LIMIT, MODEL_URL_LIMIT};
use reqwest::Url;
// === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Tên nhà cung cấp/model tự do; chuẩn giao tiếp cần có adapter tương ứng ===
// Chuẩn hóa tên định dạng quen thuộc, không đoán chuẩn từ tên nhà cung cấp hoặc model.
pub fn protocol(value: &str) -> Result<Protocol, ProbeError> {
    let name: String = value
        .trim()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .flat_map(char::to_lowercase)
        .collect();
    match name.as_str() {
        "openai" | "openaicompatible" => Ok(Protocol::OpenAi),
        "ollama" => Ok(Protocol::Ollama),
        "anthropic" => Ok(Protocol::Anthropic),
        _ => Err(ProbeError::new(
            "unsupported_format",
            "Unsupported API format. Use openai, openai-compatible, ollama or anthropic.",
        )),
    }
}
// Chỉ nhận HTTP(S); thông tin xác thực ở header, không nhúng trong URL.
pub fn connection(value: &ConnectionConfig) -> Result<(Protocol, Url), ProbeError> {
    if value.protocol.len() > MODEL_FIELD_LIMIT
        || value.base_url.len() > MODEL_URL_LIMIT
        || value.api_key.len() > MODEL_API_KEY_LIMIT
    {
        return Err(invalid());
    }
    let protocol = protocol(&value.protocol)?;
    let url = Url::parse(value.base_url.trim()).map_err(|_| invalid())?;
    if !matches!(url.scheme(), "http" | "https")
        || url.host_str().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
        || url.query().is_some()
        || url.fragment().is_some()
    {
        return Err(invalid());
    }
    if !matches!(value.auth.as_str(), "none" | "bearer" | "api-key")
        || value.auth != "none"
            && (value.api_key.trim().is_empty()
                || reqwest::header::HeaderValue::from_str(&value.api_key).is_err())
    {
        return Err(ProbeError::new(
            "invalid_auth",
            "Enter a valid API key or token.",
        ));
    }
    Ok((protocol, url))
}
// Không thay thế hoặc suy đoán Model ID; giữ nguyên chữ hoa, dấu cách và ký tự của server.
pub fn model_id(value: &str) -> Result<&str, ProbeError> {
    let id = value.trim();
    if id.is_empty() || id.len() > MODEL_FIELD_LIMIT || id.chars().any(char::is_control) {
        return Err(ProbeError::new(
            "invalid_model",
            "Enter the exact model ID served by this API.",
        ));
    }
    Ok(id)
}
fn invalid() -> ProbeError {
    ProbeError::new(
        "invalid_config",
        "Enter a valid HTTP or HTTPS base URL without credentials, query or fragment.",
    )
}
