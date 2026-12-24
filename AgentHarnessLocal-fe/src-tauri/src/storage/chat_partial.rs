// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Giữ phần đã nhận khi cửa sổ đóng/reload, không ghi đè câu trả lời hoàn tất ===
use super::Store;
use crate::services::models::chat_types::ChatPartial;
use serde_json::{json, Value};
impl Store {
    // CAS và parent ID bảo vệ phiên bị xóa/sửa hoặc reply khác đã được lưu.
    pub fn save_interrupted_chat(&self, partial: &ChatPartial) -> Result<bool, String> {
        if partial.content.is_empty()
            && partial.thinking.is_empty()
            && partial.model_steps.iter().all(|step| step.thinking.is_empty() && step.web_reminder.is_none() && step.colab_trace.is_none())
            && partial.prompt_documents.is_empty()
            && partial.activities.is_empty()
        {
            return Ok(false);
        }
        let Some(parent) = partial.parent_message_id.as_deref() else {
            return Ok(false);
        };
        for _ in 0..2 {
            let mut session = self.load_session(&partial.session_id)?;
            let revision = session.get("revision").and_then(Value::as_u64).unwrap_or(0);
            let messages = session
                .get_mut("messages")
                .and_then(Value::as_array_mut)
                .ok_or("Invalid messages")?;
            let current_parent = messages
                .iter()
                .rev()
                .find(|item| item.get("role").and_then(Value::as_str) == Some("user"))
                .and_then(|item| item.get("id"))
                .and_then(Value::as_str);
            if current_parent != Some(parent) {
                return Ok(false);
            }
            if let Some(last) = messages.last() {
                if last.get("role").and_then(Value::as_str) == Some("assistant") {
                    let same_request = last.get("requestId").and_then(Value::as_str)
                        == Some(partial.request_id.as_str());
                    let interrupted =
                        last.get("interrupted").and_then(Value::as_bool) == Some(true);
                    let has_log = ["activities", "promptDocuments", "modelSteps"].iter().any(|key| {
                        last.get(*key).and_then(Value::as_array).is_some_and(|items| !items.is_empty())
                    });
                    if !interrupted && (same_request || partial.activities.is_empty()) {
                        return Ok(false);
                    }
                    if last.get("requestId").and_then(Value::as_str) == Some(&partial.request_id)
                        && last
                            .get("streamSequence")
                            .and_then(Value::as_u64)
                            .unwrap_or(0)
                            >= partial.sequence
                    {
                        return Ok(false);
                    }
                    if same_request || (interrupted && !has_log) {
                        messages.pop();
                    }
                }
            }
            let mut message = json!({"id":uuid::Uuid::new_v4().to_string(),"role":"assistant","createdAt":std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_millis() as u64,"content":partial.content,"modelId":partial.model_id,"modelName":partial.model_name,"requestId":partial.request_id,"streamSequence":partial.sequence,"interrupted":true});
            if !partial.prompt_documents.is_empty() {
                message["promptDocuments"] = json!(partial.prompt_documents);
            }
            if !partial.activities.is_empty() {
                let mut activities = partial.activities.clone();
                for item in &mut activities {
                    if matches!(item.status.as_str(), "pending" | "running") {
                        item.status = "cancelled".into();
                    }
                }
                message["activities"] =
                    serde_json::to_value(&activities).map_err(|e| e.to_string())?;
            }
            if !partial.model_steps.is_empty() {
                message["modelSteps"] = json!(partial.model_steps);
            }
            if let Some(ms) = partial.thinking_ms {
                message["thinkingMs"] = json!(ms);
            }
            if !partial.thinking.is_empty() {
                message["thinking"] = json!(partial.thinking);
            }
            messages.push(message);
            session["expectedRevision"] = json!(revision);
            session["revision"] = json!(revision + 1);
            match self.save_session(session) {
                Ok(()) => return Ok(true),
                Err(error) if error.contains("conflict") => continue,
                Err(error) => return Err(error),
            }
        }
        Ok(false)
    }
}
