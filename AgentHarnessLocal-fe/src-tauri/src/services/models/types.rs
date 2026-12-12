// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: DTO riêng của kiểm tra kết nối, không mang phiên chat hoặc công cụ ===
use serde::{Deserialize, Serialize};
// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Không derive Debug cho cấu hình có API key ===
#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionConfig {
    pub protocol: String,
    pub base_url: String,
    pub auth: String,
    #[serde(default)]
    pub api_key: String,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelProbeRequest {
    pub connection: ConnectionConfig,
    pub model_id: String,
}
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProbeResult {
    pub latency_ms: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub model_id: Option<String>,
}
#[derive(Debug, Serialize)]
pub struct ProbeError {
    pub code: &'static str,
    pub message: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub status: Option<u16>,
}
impl ProbeError {
    pub fn new(code: &'static str, message: &'static str) -> Self {
        Self {
            code,
            message,
            status: None,
        }
    }
}
#[derive(Clone, Copy, PartialEq)]
pub enum Protocol {
    OpenAi,
    Ollama,
    Anthropic,
}
