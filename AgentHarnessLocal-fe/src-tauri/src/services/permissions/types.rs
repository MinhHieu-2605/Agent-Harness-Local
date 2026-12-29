// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: DTO không nhận mode/root/approval từ model ===
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum ApprovalMode {
    Ask,
    Assisted,
    Full,
}
impl ApprovalMode {
    pub(crate) fn from_session(session: &serde_json::Value) -> Result<Self, String> {
        match session.get("approvalMode") {
            None => Ok(Self::Ask),
            Some(value) => {
                serde_json::from_value(value.clone()).map_err(|_| "Invalid approval mode".into())
            }
        }
    }
}
#[derive(Clone, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(tag = "type", rename_all = "camelCase", deny_unknown_fields)]
pub enum Action {
    Read {
        path: String,
    },
    List {
        path: String,
    },
    Search {
        path: String,
    },
    Write {
        path: String,
        #[serde(rename = "contentSha256")]
        content_sha256: String,
    },
    Copy {
        source: String,
        destination: String,
    },
    CodeMode {
        #[serde(rename = "codeSha256")]
        code_sha256: String,
    },
    CreateDirectory {
        path: String,
    },
    Delete {
        path: String,
    },
    RunSandbox {
        language: String,
        #[serde(rename = "codeSha256")]
        code_sha256: String,
    },
    SshCommand {
        session: String,
        command: String,
    },
    HostCommand {
        command: String,
    },
    Network {
        url: String,
    },
}
#[derive(Clone, Copy, Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum Decision {
    Allow,
    ApprovalRequired,
    Deny,
}
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Preview {
    pub decision: Decision,
    pub reason: String,
    pub request_id: Option<String>,
    pub action: Action,
}
/// One-shot native capability. Never serialize/clone this or accept one from IPC.
/// A future executor must verify content against its digest and use pinned,
/// no-follow file access; this preflight capability alone does not perform IO.
#[derive(Debug, PartialEq, Eq)]
pub enum ExecutionBoundary {
    ProjectFiles,
    OfflineFilteredBox,
    RemoteSsh,
}

pub struct Permit {
    pub(super) action: Action,
    pub(super) session_id: String,
    pub(super) root: Option<PathBuf>,
    pub(super) protected_roots: Vec<PathBuf>,
}
impl Permit {
    /// Box executors MUST exclude protected paths from the snapshot. The existing
    /// manual Run snapshot is not an agent executor and must not be reused as-is.
    pub fn boundary(&self) -> ExecutionBoundary {
        if matches!(self.action, Action::SshCommand { .. }) {
            ExecutionBoundary::RemoteSsh
        } else if matches!(self.action, Action::RunSandbox { .. } | Action::CodeMode { .. }) {
            ExecutionBoundary::OfflineFilteredBox
        } else {
            ExecutionBoundary::ProjectFiles
        }
    }
    pub fn project_root(&self) -> Option<&Path> {
        self.root.as_deref()
    }
    pub fn protected_roots(&self) -> &[PathBuf] {
        &self.protected_roots
    }
    pub fn action(&self) -> &Action {
        &self.action
    }
    pub fn session_id(&self) -> &str {
        &self.session_id
    }
}
