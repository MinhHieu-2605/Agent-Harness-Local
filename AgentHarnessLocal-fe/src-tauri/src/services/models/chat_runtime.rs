// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Một yêu cầu mỗi phiên, có hủy HTTP và giữ lease đến khi FE lưu xong ===
use super::stream_decoder::StreamChunk;
use super::{
    chat_types::{ChatTarget, ChatJob, ChatPartial, ModelStep},
    types::ProbeError,
};
use crate::config::MODEL_CHAT_MAX_JOBS;
use crate::config::MODEL_CHAT_STREAM_INTERVAL_MS;
use std::{
    collections::HashMap,
    future::Future,
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};
use tokio::sync::oneshot;
struct Active {
    job: ChatJob,
    target: ChatTarget,
    ssh: Option<Arc<crate::services::terminal::Session>>,
    thinking: bool,
    sender: Option<oneshot::Sender<()>>,
    receiver: Option<oneshot::Receiver<()>>,
    partial: ChatPartial,
    emitted: Option<Instant>,
}
#[derive(Default)]
pub struct ChatRuntime {
    jobs: Mutex<HashMap<String, Active>>,
}
impl ChatRuntime {
    pub fn set_prompt_documents(&self, owner: &str, id: &str, request: &str,
        documents: Vec<super::chat_types::PromptDocument>) -> Option<ChatPartial> {
        let mut jobs = self.jobs.lock().ok()?;
        let active = jobs.get_mut(id).filter(|active| active.job.owner == owner
            && active.job.request_id == request && active.sender.is_some())?;
        active.partial.prompt_documents = documents;
        active.partial.sequence += 1;
        Some(partial_snapshot(active))
    }

    pub fn set_activities(&self,owner:&str,id:&str,request:&str,activities:Vec<crate::services::agent_types::AgentActivity>)->Option<ChatPartial> {
        let mut jobs=self.jobs.lock().ok()?;
        let active=jobs.get_mut(id).filter(|active|active.job.owner==owner&&active.job.request_id==request&&active.sender.is_some())?;
        stop_thinking(active);
        active.partial.activities = activities;
        active.partial.sequence += 1;
        Some(partial_snapshot(active))
    }

    // Đặt chỗ trước khi FE xóa bản nháp, ngăn gửi trùng từ chat chính và chat tách.
    pub fn begin(
        &self,
        owner: &str,
        session_id: &str,
        request_id: &str,
        target: impl Into<ChatTarget>,
        thinking: bool,
        ssh: Option<Arc<crate::services::terminal::Session>>,
    ) -> Result<(), ProbeError> {
        let mut jobs = self.jobs.lock().map_err(|_| internal())?;
        if jobs.contains_key(session_id) {
            return Err(busy());
        }
        if jobs.len() >= MODEL_CHAT_MAX_JOBS {
            return Err(ProbeError::new(
                "capacity",
                "Too many chats are waiting for a model. Wait or stop another response.",
            ));
        }
        let (sender, receiver) = oneshot::channel();
        let target = target.into();
        let (model_id, model_name) = target.identity();
        jobs.insert(
            session_id.into(),
            Active {
                job: ChatJob {
                    session_id: session_id.into(),
                    request_id: request_id.into(),
                    owner: owner.into(),
                },
                partial: ChatPartial {
                    model_steps: Vec::new(),
                    prompt_documents:vec![],activities:vec![],
                    session_id: session_id.into(),
                    request_id: request_id.into(),
                    sequence: 0,
                    content: String::new(),
                    thinking: String::new(),
                    thinking_active: false,
                    thinking_ms: None,
                    model_id: model_id.into(),
                    model_name: model_name.into(),
                    parent_message_id: None,
                },
                emitted: None,
                target,
                ssh,
                thinking,
                sender: Some(sender),
                receiver: Some(receiver),
            },
        );
        Ok(())
    }
    // Receiver chỉ lấy được một lần; requestId và chủ sở hữu phải khớp lease đã đặt.
    pub fn take(
        &self,
        owner: &str,
        session_id: &str,
        request_id: &str,
    ) -> Result<(ChatTarget, bool, oneshot::Receiver<()>, Option<Arc<crate::services::terminal::Session>>), ProbeError> {
        let mut jobs = self.jobs.lock().map_err(|_| internal())?;
        let active = jobs
            .get_mut(session_id)
            .filter(|active| {
                active.job.owner == owner
                    && active.job.request_id == request_id
                    && active.sender.is_some()
            })
            .ok_or_else(cancelled)?;
        let receiver = active.receiver.take().ok_or_else(busy)?;
        Ok((active.target.clone(), active.thinking, receiver, active.ssh.clone()))
    }
    // Gắn câu trả lời vào đúng tin người dùng trước khi bắt đầu nhận delta.
    pub fn set_parent(
        &self,
        owner: &str,
        id: &str,
        request: &str,
        parent: String,
    ) -> Result<(), ProbeError> {
        let mut jobs = self.jobs.lock().map_err(|_| internal())?;
        let active = jobs
            .get_mut(id)
            .filter(|a| a.job.owner == owner && a.job.request_id == request && a.sender.is_some())
            .ok_or_else(cancelled)?;
        active.partial.parent_message_id = Some(parent);
        Ok(())
    }
    // Lưu mọi phần nhận được, chỉ gộp việc phát sự kiện UI để không dồn hàng nghìn render mỗi giây.
    pub fn rollback_response(&self,owner:&str,id:&str,request:&str,bytes:usize)->Option<ChatPartial>{
        let mut jobs=self.jobs.lock().ok()?;
        let active=jobs.get_mut(id).filter(|a|a.job.owner==owner && a.job.request_id==request && a.sender.is_some())?;
        let text=&mut active.partial.content;
        let end=text.len().checked_sub(bytes)?;
        if !text.is_char_boundary(end){return None;}
        text.truncate(end);
        active.partial.sequence+=1;
        Some(partial_snapshot(active))
    }
    pub fn start_step(&self, owner: &str, id: &str, request: &str, step: ModelStep) -> Option<ChatPartial> {
        let mut jobs = self.jobs.lock().ok()?;
        let active = jobs.get_mut(id).filter(|a| {
            a.job.owner == owner && a.job.request_id == request && a.sender.is_some()
        })?;
        stop_thinking(active);
        let show_reminder = step.web_reminder.is_some();
        active.partial.model_steps.push(step);
        active.emitted = None;
        // Send the instruction before any response token, even if the model stalls.
        if !show_reminder { return None; }
        active.partial.sequence += 1;
        Some(partial_snapshot(active))
    }

    pub fn finish_step(&self, owner: &str, id: &str, request: &str, ms: Option<u64>, trace: Option<serde_json::Value>) -> Option<ChatPartial> {
        let mut jobs = self.jobs.lock().ok()?;
        let active = jobs.get_mut(id).filter(|a| {
            a.job.owner == owner && a.job.request_id == request && a.sender.is_some()
        })?;
        let step = active.partial.model_steps.last_mut()?;
        step.stop();
        step.thinking_ms = ms;
        step.colab_trace = trace;
        active.partial.sequence += 1;
        Some(partial_snapshot(active))
    }

    pub fn append(
        &self,
        owner: &str,
        id: &str,
        request: &str,
        delta: StreamChunk,
    ) -> Option<ChatPartial> {
        let mut jobs = self.jobs.lock().ok()?;
        let active = jobs.get_mut(id).filter(|a| {
            a.job.owner == owner && a.job.request_id == request && a.sender.is_some()
        })?;
        if active.partial.model_steps.is_empty() {
            active.partial.model_steps.push(ModelStep::new(active.partial.activities.len()));
        }
        active.partial.model_steps.last_mut()?.append(&delta);
        active.partial.content.push_str(&delta.content);
        active.partial.sequence += 1;
        if active.emitted.is_none_or(|time| {
            time.elapsed() >= Duration::from_millis(MODEL_CHAT_STREAM_INTERVAL_MS)
        }) {
            active.emitted = Some(Instant::now());
            Some(partial_snapshot(active))
        } else {
            None
        }
    }
    pub fn partial(&self, owner: &str, id: &str, request: &str) -> Option<ChatPartial> {
        let jobs = self.jobs.lock().ok()?;
        jobs.get(id)
            .filter(|a| a.job.owner == owner && a.job.request_id == request)
            .map(partial_snapshot)
    }
    // Dừng HTTP nhưng giữ lease đến khi FE lưu phần dở dang và gọi release.
    pub fn abort(
        &self,
        owner: &str,
        id: &str,
        request: &str,
    ) -> Result<Option<ChatPartial>, ProbeError> {
        let mut jobs = self.jobs.lock().map_err(|_| internal())?;
        if let Some(active) = jobs
            .get_mut(id)
            .filter(|a| a.job.owner == owner && a.job.request_id == request)
        {
            stop_thinking(active);
            if let Some(sender) = active.sender.take() {
                let _ = sender.send(());
            }
            return Ok(Some(partial_snapshot(active)));
        }
        Ok(None)
    }
    // Giải phóng cả lease đang chuẩn bị và request đang chờ, không ảnh hưởng phiên khác.
    pub fn cancel(
        &self,
        owner: &str,
        session_id: &str,
        request_id: &str,
    ) -> Result<(), ProbeError> {
        let mut jobs = self.jobs.lock().map_err(|_| internal())?;
        if jobs
            .get(session_id)
            .is_some_and(|active| active.job.owner == owner && active.job.request_id == request_id)
        {
            if let Some(mut active) = jobs.remove(session_id) {
                if let Some(sender) = active.sender.take() {
                    let _ = sender.send(());
                }
            }
        }
        Ok(())
    }
    pub fn cancel_session(&self, id: &str) {
        if let Ok(mut jobs) = self.jobs.lock() {
            jobs.remove(id);
        }
    }
    pub fn cancel_owner(&self, owner: &str) -> Vec<ChatPartial> {
        let Ok(mut jobs) = self.jobs.lock() else {
            return Vec::new();
        };
        let ids: Vec<String> = jobs
            .iter()
            .filter(|(_, a)| a.job.owner == owner)
            .map(|(id, _)| id.clone())
            .collect();
        ids.into_iter()
            .filter_map(|id| jobs.remove(&id).map(|active| partial_snapshot(&active)))
            .collect()
    }
    pub fn snapshot(&self) -> Vec<ChatJob> {
        if let Ok(jobs) = self.jobs.lock() {
            jobs.values().map(|active| active.job.clone()).collect()
        } else {
            Vec::new()
        }
    }
}
fn stop_thinking(active: &mut Active) {
    if let Some(step) = active.partial.model_steps.last_mut() {
        step.stop();
    }
}

fn partial_snapshot(active: &Active) -> ChatPartial {
    let mut partial = active.partial.clone();
    if let Some(step) = partial.model_steps.last_mut() {
        partial.thinking_active = step.running();
        // Freeze only the snapshot's clock while the live step keeps running.
        step.stop();
    }
    partial
}
// Hủy thắng nếu cả phản hồi và lệnh dừng cùng sẵn sàng; drop future sẽ đóng HTTP đang chờ.
pub async fn wait_for_reply<T>(
    cancel: oneshot::Receiver<()>,
    reply: impl Future<Output = Result<T, ProbeError>>,
) -> Result<T, ProbeError> {
    tokio::select! {biased;_=cancel=>Err(cancelled()),result=reply=>result}
}
fn internal() -> ProbeError {
    ProbeError::new("internal", "Chat is temporarily unavailable.")
}
fn busy() -> ProbeError {
    ProbeError::new("busy", "This chat is already waiting for a model response.")
}
fn cancelled() -> ProbeError {
    ProbeError::new(
        "cancelled",
        "Response stopped. You can retry the last message.",
    )
}
