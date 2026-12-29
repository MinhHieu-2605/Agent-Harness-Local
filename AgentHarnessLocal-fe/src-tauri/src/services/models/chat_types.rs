// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Chat cơ bản, không có công cụ hoặc quyền thực thi ===
use super::types::ConnectionConfig;
use serde::{Deserialize, Serialize};
#[derive(Clone)]
pub struct ChatEndpoint {
    pub connection: ConnectionConfig,
    pub model_id: String,
    pub model_name: String,
    pub supports_thinking: bool,
}

#[derive(Clone)]
pub enum ChatTarget {
    Endpoint(ChatEndpoint),
    Colab(u64, crate::services::colab_mcp::ModelConfig),
}

impl From<ChatEndpoint> for ChatTarget {
    fn from(endpoint: ChatEndpoint) -> Self {
        Self::Endpoint(endpoint)
    }
}

impl ChatTarget {
    pub fn identity(&self) -> (&str, &str) {
        match self {
            Self::Endpoint(endpoint) => (&endpoint.model_id, &endpoint.model_name),
            Self::Colab(_, model) => (&model.id, &model.name),
        }
    }
}
#[derive(Clone, Serialize, Deserialize)]
pub struct ChatTurn {
    pub role: String,
    pub content: String,
    #[serde(skip)]
    pub code_mode: bool,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatBegin {
    pub session_id: String,
    pub request_id: String,
    pub model_id: String,
    pub thinking: bool,
    pub ssh_session_id: Option<String>,
}
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatJob {
    pub session_id: String,
    pub request_id: String,
    pub owner: String,
}
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PromptDocument {
    pub path: String,
    pub output: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub status: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub code: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub activity_id: Option<String>,
}

// Only the newly appended web instruction, never the rest of the system message.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(tag = "reason", content = "instruction", rename_all = "snake_case")]
pub enum WebReminder {
    Route(String),
    ContinueRead(String),
    MissingSource(String),
    InvalidCitation(String),
}

impl WebReminder {
    pub fn instruction(&self) -> &str {
        match self {
            Self::Route(text) | Self::ContinueRead(text) | Self::MissingSource(text) | Self::InvalidCitation(text) => text,
        }
    }
}

// Each actual model attempt owns the activities from its start until the
// next boundary. The job's activity list is append-only, including retries.
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelStep {
    pub activity_start: usize,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub web_reminder: Option<WebReminder>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub web_retry: Option<serde_json::Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub colab_trace: Option<serde_json::Value>,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub thinking: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub thinking_ms: Option<u64>,
    #[serde(skip)]
    clock: Option<std::time::Instant>,
}

impl ModelStep {
    pub fn new(activity_start: usize) -> Self {
        Self { activity_start, ..Self::default() }
    }

    pub fn append(&mut self, chunk: &super::stream_decoder::StreamChunk) {
        if !chunk.thinking.is_empty() {
            self.clock.get_or_insert_with(std::time::Instant::now);
            self.thinking.push_str(&chunk.thinking);
        }
        if !chunk.content.is_empty() {
            self.stop();
        }
    }

    pub fn running(&self) -> bool {
        self.clock.is_some()
    }

    pub fn stop(&mut self) {
        if let Some(clock) = self.clock.take() {
            let elapsed = clock.elapsed().as_millis() as u64;
            self.thinking_ms = Some(self.thinking_ms.unwrap_or_default().saturating_add(elapsed));
        }
    }
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatReply {
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub model_steps: Vec<ModelStep>,
    #[serde(default,skip_serializing_if="Vec::is_empty")]
    pub activities:Vec<crate::services::agent_types::AgentActivity>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub prompt_documents: Vec<PromptDocument>,
    pub content: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub thinking: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub thinking_ms: Option<u64>,
    pub model_id: String,
    pub model_name: String,
}

// Snapshot chỉ có nội dung phản hồi và ID, không chứa thông tin xác thực.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatPartial {
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub model_steps: Vec<ModelStep>,
    #[serde(default,skip_serializing_if="Vec::is_empty")]
    pub activities:Vec<crate::services::agent_types::AgentActivity>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub prompt_documents: Vec<PromptDocument>,
    pub session_id: String,
    pub request_id: String,
    pub sequence: u64,
    pub content: String,
    pub thinking: String,
    #[serde(default)]
    pub thinking_active: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub thinking_ms: Option<u64>,
    pub model_id: String,
    pub model_name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub parent_message_id: Option<String>,
}
