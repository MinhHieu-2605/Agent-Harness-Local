// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Agent dùng công cụ theo chính sách của phiên ===
mod project_analysis;
pub(crate) mod project_evidence;
mod runner;
pub mod runtime;
pub use runner::{run, AgentModel, AgentUpdate, Publisher};
#[cfg(test)]
mod tests;

#[cfg(test)]
mod code_mode_benchmark;
