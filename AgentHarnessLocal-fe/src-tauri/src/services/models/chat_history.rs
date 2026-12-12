// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Chỉ đọc nội dung hội thoại/tệp đã được người dùng đính kèm ===
use super::{chat_types::ChatTurn, types::ProbeError};
use crate::config::{MODEL_CHAT_CONTEXT_BYTES, MODEL_CHAT_MESSAGES};
use base64::Engine;
use serde_json::Value;
// === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Không đọc đường dẫn trên máy và không cắt bỏ lịch sử âm thầm ===
// Tạo lịch sử văn bản hữu hạn, bao gồm tệp code UTF-8 đã lưu trong phiên.
pub fn messages(session: &Value) -> Result<Vec<ChatTurn>, ProbeError> {
    let rows = session
        .get("messages")
        .and_then(Value::as_array)
        .ok_or_else(invalid)?;
    let rows: Vec<&Value> = rows
        .iter()
        .enumerate()
        .filter_map(|(index, row)| {
            let interrupted = row.get("role").and_then(Value::as_str) == Some("assistant")
                && row.get("interrupted").and_then(Value::as_bool) == Some(true);
            if interrupted
                && (index + 1 == rows.len()
                    || row
                        .get("content")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .trim()
                        .is_empty())
            {
                None
            } else {
                Some(row)
            }
        })
        .collect();
    if rows.is_empty() || rows.len() > MODEL_CHAT_MESSAGES {
        return Err(limit());
    }
    let mut total = 0;
    let mut turns = Vec::new();
    for row in rows {
        let role = row
            .get("role")
            .and_then(Value::as_str)
            .filter(|role| matches!(*role, "user" | "assistant"))
            .ok_or_else(invalid)?;
        let mut content = row
            .get("content")
            .and_then(Value::as_str)
            .ok_or_else(invalid)?
            .to_string();
        total += content.len();
        if total > MODEL_CHAT_CONTEXT_BYTES {
            return Err(limit());
        }
        if let Some(attachments) = row.get("attachments").and_then(Value::as_array) {
            for attachment in attachments {
                for file in attachment
                    .get("files")
                    .and_then(Value::as_array)
                    .ok_or_else(invalid)?
                {
                    let data = file
                        .get("data")
                        .and_then(Value::as_str)
                        .ok_or_else(invalid)?;
                    if data.len() > MODEL_CHAT_CONTEXT_BYTES * 4 / 3 + 4 {
                        return Err(limit());
                    }
                    let bytes = base64::engine::general_purpose::STANDARD
                        .decode(data)
                        .map_err(|_| attachment_error())?;
                    if bytes.contains(&0) {
                        return Err(attachment_error());
                    }
                    let text = String::from_utf8(bytes).map_err(|_| attachment_error())?;
                    let name = file
                        .get("relativePath")
                        .or_else(|| file.get("name"))
                        .and_then(Value::as_str)
                        .unwrap_or("attachment");
                    let block = format!("\n\n[Attached file: {name}]\n{text}");
                    total += block.len();
                    if total > MODEL_CHAT_CONTEXT_BYTES {
                        return Err(limit());
                    }
                    content.push_str(&block);
                }
            }
        }
        if content.trim().is_empty() {
            return Err(invalid());
        }
        turns.push(ChatTurn {
            role: role.into(),
            content,
        });
    }
    if turns.last().map(|turn| turn.role.as_str()) != Some("user") {
        return Err(invalid());
    }
    Ok(turns)
}
// Tạo lại chỉ bỏ câu trả lời cuối trùng ID trong bản gửi API; dữ liệu đã lưu giữ nguyên đến khi thành công.
pub fn for_generation(
    session: &Value,
    regenerate: Option<&str>,
) -> Result<Vec<ChatTurn>, ProbeError> {
    let Some(id) = regenerate else {
        return messages(session);
    };
    let mut copy = session.clone();
    let rows = copy
        .get_mut("messages")
        .and_then(Value::as_array_mut)
        .ok_or_else(invalid)?;
    if !rows.last().is_some_and(|row| {
        row.get("id").and_then(Value::as_str) == Some(id)
            && row.get("role").and_then(Value::as_str) == Some("assistant")
    }) {
        return Err(invalid());
    }
    rows.pop();
    messages(&copy)
}
fn invalid() -> ProbeError {
    ProbeError::new(
        "invalid_history",
        "This conversation cannot be sent. Start a new chat or check the last message.",
    )
}
fn attachment_error() -> ProbeError {
    ProbeError::new(
        "attachments",
        "This file is not supported for API chat. Use UTF-8 text or code files.",
    )
}
fn limit() -> ProbeError {
    ProbeError::new(
        "context_limit",
        "This conversation is too large. Start a new chat or remove attachments.",
    )
}
