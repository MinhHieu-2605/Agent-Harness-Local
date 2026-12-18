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
    Colab(u64),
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
            Self::Colab(_) => (crate::services::colab_mcp::MODEL_ID, crate::services::colab_mcp::MODEL_NAME),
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
}
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatJob {
    pub session_id: String,
    pub request_id: String,
    pub owner: String,
}
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
pub struct PromptDocument {
    pub path: String,
    pub output: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatReply {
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
