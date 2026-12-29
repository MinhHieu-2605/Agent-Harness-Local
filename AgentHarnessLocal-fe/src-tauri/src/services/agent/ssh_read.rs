use crate::services::{agent_types::ToolCall, terminal::Session};
use serde_json::{json, Value};
use std::sync::Arc;

pub const LIST: &str = "list_ssh_files";
pub const READ: &str = "read_ssh_file";
pub const TOOLS: [&str; 2] = [LIST, READ];
const MAX_RESULT_BYTES: usize = 12 * 1024;
const MAX_ENTRIES: usize = 64;

pub fn is_tool(name: &str) -> bool {
    TOOLS.contains(&name)
}

fn failure(code: &str, message: &str) -> Value {
    json!({"status":"error","code":code,"message":message})
}

pub async fn execute(session: Option<&Arc<Session>>, call: &ToolCall) -> Value {
    let Some(session) = session.filter(|session| session.authenticated_ssh()) else {
        return failure("SSH_UNAVAILABLE", "The SSH session assigned to this turn is unavailable. Reconnect and start a new turn.");
    };
    let server = session.metadata().title;
    let path = call.arguments["path"].as_str().unwrap_or_default().to_owned();
    let offset = call.arguments["offset"].as_u64().and_then(|n| usize::try_from(n).ok()).unwrap_or_default();
    let list = call.name == LIST;
    #[cfg(test)]
    if let Ok(result) = TEST_SFTP.try_with(|execute| execute(&session.id, &call.name, &path)) {
        return result;
    }
    let session = Arc::clone(session);
    let result = tokio::task::spawn_blocking(move || {
        let result = if list {
            session.list_ssh_folder(if path == "." { "" } else { &path }).map(|entries| {
                let mut bytes = 0;
                let mut page = Vec::new();
                let total = entries.len();
                for entry in entries.into_iter().skip(offset).take(MAX_ENTRIES) {
                    let entry = json!(entry);
                    bytes += entry.to_string().len();
                    if bytes > MAX_RESULT_BYTES { break; }
                    page.push(entry);
                }
                let next = offset.saturating_add(page.len());
                if page.is_empty() && next < total {
                    return failure("SSH_RESULT_TOO_LARGE", "The next directory entry is too large to return.");
                }
                json!({"status":"succeeded","server":server,"path":path,"entries":page,
                    "next_offset":(next < total).then_some(next)})
            })
        } else {
            session.read_ssh_file(&path).map(|file| {
                if offset > file.content.len() || !file.content.is_char_boundary(offset) {
                    return failure("INVALID_OFFSET", "Use the next_offset from the previous file result.");
                }
                let end = file.content.floor_char_boundary(offset.saturating_add(MAX_RESULT_BYTES).min(file.content.len()));
                json!({"status":"succeeded","server":server,"path":path,"content":&file.content[offset..end],
                    "next_offset":(end < file.content.len()).then_some(end)})
            })
        };
        match result {
            Ok(value) => value,
            Err(message) if session.authenticated_ssh() => failure("SSH_READ_FAILED", &message),
            Err(_) => failure("SSH_UNAVAILABLE", "The SSH session assigned to this turn disconnected. Reconnect and start a new turn."),
        }
    }).await;
    result.unwrap_or_else(|_| failure("SSH_READ_FAILED", "Apex could not read this SSH source."))
}

#[cfg(test)]
tokio::task_local! {
    pub(super) static TEST_SFTP: fn(&str, &str, &str) -> Value;
}
