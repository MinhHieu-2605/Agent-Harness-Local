// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Điều phối đúng hai thao tác kiểm tra kết nối và model ===
use super::{
    adapters, catalog, http,
    types::{ConnectionConfig, ModelProbeRequest, ProbeError, ProbeResult, Protocol},
    validation,
};
use std::time::{Duration, Instant};
// === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Chỉ chạy khi người dùng bấm kiểm tra, không gọi API khi mở app/lưu cấu hình ===
// Kiểm tra endpoint metadata; không tự chọn hoặc nhập danh sách model vào ứng dụng.
pub fn check_connection(config: &ConnectionConfig) -> Result<ProbeResult, ProbeError> {
    let (protocol, base) = validation::connection(config)?;
    let client = http::client()?;
    let start = Instant::now();
    let body = http::request(
        &client,
        config,
        protocol,
        http::endpoint(&base, protocol, false),
        None,
    )?;
    if !catalog::valid_listing(protocol, &body) {
        return Err(invalid());
    }
    Ok(ProbeResult {
        latency_ms: start.elapsed().as_millis() as u64,
        model_id: None,
    })
}
// Gửi một phép thử ngắn với đúng Model ID; không đọc/ghi lịch sử chat và không kích hoạt công cụ.
pub fn check_model(request: &ModelProbeRequest, timeout_seconds: Option<u32>) -> Result<ProbeResult, ProbeError> {
    let config = &request.connection;
    let (protocol, base) = validation::connection(config)?;
    let model = validation::model_id(&request.model_id)?;
    let client = http::client_with_timeout(timeout_seconds.map(|seconds| Duration::from_secs(seconds.into())))?;
    let start = Instant::now();
    let endpoint = http::endpoint(&base, protocol, true);
    let mut result = http::request(
        &client,
        config,
        protocol,
        endpoint.clone(),
        Some(&adapters::probe_body(protocol, model)),
    );
    if protocol == Protocol::OpenAi
        && result
            .as_ref()
            .is_err_and(|error| error.code == "token_parameter")
    {
        result = http::request(
            &client,
            config,
            protocol,
            endpoint,
            Some(&adapters::openai::request(model, true)),
        );
    }
    let body = result?;
    if !adapters::valid_response(protocol, &body) {
        return Err(invalid());
    }
    Ok(ProbeResult {
        latency_ms: start.elapsed().as_millis() as u64,
        model_id: Some(model.to_string()),
    })
}
fn invalid() -> ProbeError {
    ProbeError::new(
        "invalid_response",
        "The server did not return a valid model API response.",
    )
}
