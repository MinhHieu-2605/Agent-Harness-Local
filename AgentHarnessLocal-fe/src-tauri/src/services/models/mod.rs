mod tool_diagnostic;
pub(crate) mod response_diagnostic;
// Dịch vụ kết nối mô hình: không có vòng lặp agent hoặc lịch sử chat.
pub mod connections;
pub mod preflight;
pub mod types;
pub(crate) mod model_timeout;
pub(crate) mod model_preview;
pub(crate) mod validation;
mod http;
mod catalog;
mod adapters;
#[cfg(test)]
mod tests;

pub mod chat_types;
pub mod chat_history;
pub(crate) mod chat_compaction;
pub mod chat_runtime;
pub mod chat_network;
mod chat_adapters;

#[cfg(test)]
mod chat_tests;

#[cfg(test)]
mod stream_tests;

pub(crate) mod stream_decoder;

pub mod agent_network;
mod agent_adapters;
pub(crate) mod agent_colab;
mod agent_stream;
