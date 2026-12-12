// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Mỗi định dạng API có bộ đóng gói/đọc JSON riêng ===
pub mod anthropic;
pub mod ollama;
pub mod openai;
use super::types::Protocol;
use serde_json::Value;
// === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Định tuyến theo chuẩn API, không theo hãng hoặc tên model ===
// Tạo đúng body của phép thử theo adapter đã kiểm tra.
pub fn probe_body(protocol: Protocol, model: &str) -> Value {
    match protocol {
        Protocol::OpenAi => openai::request(model, false),
        Protocol::Ollama => ollama::request(model),
        Protocol::Anthropic => anthropic::request(model),
    }
}
// Mỗi adapter xác nhận response riêng, tránh báo thành công từ một server HTTP bất kỳ.
pub fn valid_response(protocol: Protocol, body: &Value) -> bool {
    match protocol {
        Protocol::OpenAi => openai::valid_response(body),
        Protocol::Ollama => ollama::valid_response(body),
        Protocol::Anthropic => anthropic::valid_response(body),
    }
}
