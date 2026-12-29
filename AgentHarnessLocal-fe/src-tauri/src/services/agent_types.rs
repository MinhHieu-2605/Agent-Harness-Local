// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: DTO chung cho protocol, executor và activity; không cấp quyền ===
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::BTreeMap;
#[derive(Clone, Debug, Deserialize, Serialize, PartialEq)]
pub struct ToolCall {
    pub id: String,
    pub name: String,
    pub arguments: Value,
}
#[derive(Clone, Debug, Default)]
pub struct ModelTurn {
    // Internal per-request metadata, never inferred from model or document text.
    pub(crate) discovered_tools: std::collections::HashSet<String>,
    pub(crate) project_selected: Option<bool>,
    pub(crate) thinking_output_limit: Option<u32>,
    pub role: String,
    pub content: String,
    pub tool_calls: Vec<ToolCall>,
    pub tool_call_id: Option<String>,
    pub tool_name: Option<String>,
    pub thinking: Option<String>,
    pub provider_blocks: Option<Value>,
    pub gemini_tool_signatures: BTreeMap<String, String>,
}
#[derive(Debug, Default)]
pub struct ModelToolReply {
    pub(crate) environment_envelope: Option<String>,
    pub retried_without_thinking: bool,
    pub provider_blocks: Option<Value>,
    pub gemini_tool_signatures: BTreeMap<String, String>,
    pub content: String,
    pub thinking: Option<String>,
    pub calls: Vec<ToolCall>,
}
#[derive(Clone, Debug, Default, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct WebSource {
    pub url: String,
    pub title: String,
}
// Text extracted by web_fetch, with the same limits as the tool result.
#[derive(Clone, Debug, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct WebExcerpt {
    pub text: String,
    pub truncated: bool,
    pub focus_matched: Option<bool>,
    pub section_id: Option<String>,
}

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct WebLogText {
    pub text: String,
    pub truncated: bool,
}
impl WebLogText {
    pub fn bounded(text: &str, limit: usize, already_truncated: bool) -> Self {
        let end = text.floor_char_boundary(text.len().min(limit));
        Self { text: text[..end].into(), truncated: already_truncated || end < text.len() }
    }
}
#[derive(Clone, Debug, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct WebHttpLog {
    pub url: String,
    pub status: u16,
    pub content_type: Option<String>,
    pub body: Option<WebLogText>,
}
#[derive(Clone, Debug, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct WebTrace {
    pub input: WebLogText,
    pub responses: Vec<WebHttpLog>,
    pub result: Option<WebLogText>,
}

#[derive(Clone, Copy, Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ExecutionOrder {
    Sequential,
    Parallel,
    Skipped,
}

#[derive(Clone, Debug, Default, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ToolPreview {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub web_source: Option<WebSource>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub web_excerpt: Option<WebExcerpt>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub web_trace: Option<WebTrace>,
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub execution_input: Option<serde_json::Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub execution_action: Option<serde_json::Value>,
    #[serde(skip)]
    pub execution_code_mode: Option<bool>,
    #[serde(skip)]
    pub execution_order: Option<ExecutionOrder>,
    #[serde(skip)]
    pub execution_batch_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub started_at: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub finished_at: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub path: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub query: Option<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub steps: Vec<CodeModeStep>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub source_path: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub diff: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub command: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub request_source: Option<String>,
    #[serde(default, skip_serializing_if = "is_false")]
    pub request_source_truncated: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub shell: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub working_directory: Option<String>,
}
fn is_false(value: &bool) -> bool {
    !value
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum CodeModeTool {
    ListFiles,
    SearchFiles,
    ReadFile,
    WriteFile,
    ReplaceText,
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum CodeModeStepStatus {
    Succeeded,
    Error,
    Staged,
}

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CodeModeStep {
    pub sequence: u16,
    pub tool: CodeModeTool,
    pub status: CodeModeStepStatus,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub path: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub query: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub start_line: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub end_line: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub count: Option<u16>,
}
#[derive(Clone, Debug, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AgentActivity {
    pub id: String,
    pub tool_call_id: String,
    pub session_id: String,
    pub request_id: String,
    pub status: String,
    pub preview: ToolPreview,
    #[serde(default)]
    pub output: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub exit_code: Option<i32>,
}
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolResult {
    pub output: String,
    pub exit_code: Option<i32>,
}
