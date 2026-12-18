// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Chờ UI tin cậy; dữ liệu thật/vé nằm trong Rust ===
use crate::{
    config::{AGENT_ACTIVITY_BYTES, AGENT_DELETE_UNDO_LIMIT, AGENT_TOOL_OUTPUT_BYTES},
    services::{
        agent_tools::DeletedFile,
        agent_types::{AgentActivity, CodeModeStep},
        permissions::{AgentPolicyKey, PermissionGate},
    },
    storage::Store,
};
use std::{
    collections::{HashMap, VecDeque},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex,
    },
};
use tokio::sync::oneshot;
type Answer = Result<bool, String>;
struct Pending {
    activity_id: String,
    ticket: String,
    sender: oneshot::Sender<Answer>,
}
pub struct AgentJob {
    pub owner: String,
    pub session_id: String,
    pub request_id: String,
    pub cancelled: Arc<AtomicBool>,
    pub(super) execution: Mutex<()>,
    activities: Mutex<Vec<AgentActivity>>,
    pending: Mutex<Option<Pending>>,
}
#[derive(Default)]
pub struct AgentRuntime {
    jobs: Mutex<HashMap<String, Arc<AgentJob>>>,
    deleted: Arc<Mutex<VecDeque<UndoDeletion>>>,
}
pub(super) struct UndoDeletion {
    pub session: String,
    pub activity: String,
    pub policy: AgentPolicyKey,
    pub relative_parent: String,
    pub file: DeletedFile,
}
pub struct Registration<'a> {
    runtime: &'a AgentRuntime,
    gate: &'a PermissionGate,
    pub job: Arc<AgentJob>,
    pub(super) on_drop: Option<Arc<dyn Fn(&AgentJob) + Send + Sync>>,
}
impl Drop for Registration<'_> {
    fn drop(&mut self) {
        self.job.cancel(self.gate);
        if let Some(publish) = &self.on_drop {
            publish(&self.job);
        }
        if let Ok(mut jobs) = self.runtime.jobs.lock() {
            if jobs
                .get(&self.job.session_id)
                .is_some_and(|job| Arc::ptr_eq(job, &self.job))
            {
                jobs.remove(&self.job.session_id);
            }
        }
    }
}
impl AgentRuntime {
    pub(super) fn record_deletion(&self) -> impl FnOnce(UndoDeletion) + Send + 'static {
        let deleted = self.deleted.clone();
        move |backup| {
            if let Ok(mut entries) = deleted.lock() {
                if entries.len() >= AGENT_DELETE_UNDO_LIMIT {
                    entries.pop_front();
                }
                entries.push_back(backup);
            }
        }
    }
    pub(crate) fn recoverable_deletions(
        &self,
        store: &Store,
        gate: &PermissionGate,
        session: &str,
    ) -> Vec<String> {
        let Ok(policy) = gate.policy_key(store, session) else {
            return Vec::new();
        };
        self.deleted
            .lock()
            .map(|entries| {
                entries
                    .iter()
                    .filter(|item| item.session == session && item.policy.same_project(&policy))
                    .map(|item| item.activity.clone())
                    .collect()
            })
            .unwrap_or_default()
    }
    pub(crate) fn undo_deletion(
        &self,
        store: &Store,
        gate: &PermissionGate,
        session: &str,
        activity: &str,
    ) -> Result<(String, String), &'static str> {
        let jobs = self.jobs.lock().map_err(|_| "undo_unavailable")?;
        if jobs.contains_key(session) {
            return Err("undo_busy".into());
        }
        let policy = gate
            .policy_key(store, session)
            .map_err(|_| "undo_unavailable")?;
        let mut entries = self.deleted.lock().map_err(|_| "undo_unavailable")?;
        let index = entries
            .iter()
            .position(|item| {
                item.session == session
                    && item.activity == activity
                    && item.policy.same_project(&policy)
            })
            .ok_or("undo_unavailable")?;
        let item = &entries[index];
        item.file.restore().map_err(|error| {
            if error == "A file already exists at this path." {
                "undo_exists"
            } else {
                "undo_failed"
            }
        })?;
        let item = entries.remove(index).unwrap();
        Ok((policy.project_id.unwrap(), item.relative_parent))
    }
    pub(crate) fn forget_deletions(&self, session: &str) {
        if let Ok(mut entries) = self.deleted.lock() {
            entries.retain(|item| item.session != session);
        }
    }
    pub fn register<'a>(
        &'a self,
        gate: &'a PermissionGate,
        owner: &str,
        session: &str,
        request: &str,
    ) -> Result<Registration<'a>, String> {
        let mut jobs = self.jobs.lock().map_err(|_| "Agent runtime is busy")?;
        if jobs.contains_key(session) {
            return Err("Agent is already running in this chat".into());
        }
        let job = Arc::new(AgentJob {
            owner: owner.into(),
            session_id: session.into(),
            request_id: request.into(),
            cancelled: Arc::new(AtomicBool::new(false)),
            execution: Mutex::new(()),
            activities: Mutex::new(vec![]),
            pending: Mutex::new(None),
        });
        jobs.insert(session.into(), job.clone());
        Ok(Registration {
            runtime: self,
            gate,
            job,
            on_drop: None,
        })
    }
    pub fn respond(
        &self,
        store: &Store,
        gate: &PermissionGate,
        owner: &str,
        session: &str,
        request: &str,
        activity: &str,
        allow: bool,
    ) -> Result<(), String> {
        let job = self
            .jobs
            .lock()
            .map_err(|_| "Agent runtime is busy")?
            .get(session)
            .cloned()
            .ok_or("Approval is no longer active")?;
        if job.owner != owner || job.request_id != request || job.cancelled.load(Ordering::Acquire)
        {
            return Err("Approval owner or request mismatch".into());
        }
        let mut pending = job.pending.lock().map_err(|_| "Approval is busy")?;
        if pending
            .as_ref()
            .is_none_or(|pending| pending.activity_id != activity)
        {
            return Err("Approval is no longer pending".into());
        }
        let pending = pending.take().unwrap();
        let answer = gate
            .resolve(store, owner, &pending.ticket, allow)
            .map(|_| allow);
        let response = answer.clone();
        if pending.sender.send(answer).is_err() {
            let _ = gate.resolve(store, owner, &pending.ticket, false);
            return Err("Approval was cancelled".into());
        }
        response.map(|_| ())
    }
    pub fn cancel_session(
        &self,
        gate: &PermissionGate,
        owner: &str,
        session: &str,
        request: Option<&str>,
    ) -> Option<Arc<AgentJob>> {
        let job = self.jobs.lock().ok()?.get(session).cloned()?;
        if job.owner != owner || request.is_some_and(|request| job.request_id != request) {
            return None;
        }
        job.cancel(gate);
        Some(job)
    }
    pub(crate) fn policy_snapshots(
        &self,
        store: &Store,
        gate: &PermissionGate,
    ) -> Vec<(String, Option<AgentPolicyKey>)> {
        let sessions = self
            .jobs
            .lock()
            .map(|jobs| jobs.keys().cloned().collect::<Vec<_>>())
            .unwrap_or_default();
        sessions
            .into_iter()
            .map(|session| {
                let key = gate.policy_key(store, &session).ok();
                (session, key)
            })
            .collect()
    }
    pub fn cancel_any_session(
        &self,
        gate: &PermissionGate,
        session: &str,
    ) -> Option<Arc<AgentJob>> {
        let job = self.jobs.lock().ok()?.get(session).cloned()?;
        job.cancel(gate);
        Some(job)
    }
    pub fn cancel_owner(&self, gate: &PermissionGate, owner: &str) -> Vec<Arc<AgentJob>> {
        let jobs = self
            .jobs
            .lock()
            .map(|jobs| {
                jobs.values()
                    .filter(|job| job.owner == owner)
                    .cloned()
                    .collect::<Vec<_>>()
            })
            .unwrap_or_default();
        for job in &jobs {
            job.cancel(gate);
        }
        jobs
    }
}
impl AgentJob {
    pub fn activities(&self) -> Vec<AgentActivity> {
        self.activities
            .lock()
            .map(|items| items.clone())
            .unwrap_or_default()
    }
    pub fn push(&self, mut activity: AgentActivity) -> Result<(), String> {
        let mut items = self
            .activities
            .lock()
            .map_err(|_| "Agent activities are busy")?;
        // Phản hồi đã có giới hạn ở tầng mạng, tách khỏi ngân sách công cụ.
        if activity.preview.name == "model_diagnostic" {
            items.push(activity);
            return Ok(());
        }
        let tools: Vec<_> = items.iter().filter(|a| a.preview.name != "model_diagnostic").collect();
        let used = serde_json::to_vec(&tools).map_err(|e| e.to_string())?.len();
        let fits = |activity: &AgentActivity| -> Result<bool, String> {
            let size = serde_json::to_vec(activity).map_err(|e| e.to_string())?.len();
            Ok(used.saturating_add(size).saturating_add(AGENT_TOOL_OUTPUT_BYTES) <= AGENT_ACTIVITY_BYTES)
        };
        if !fits(&activity)? {
            if activity.preview.request_source.take().is_some() {
                activity.preview.request_source_truncated = true;
            }
            if !fits(&activity)? {
                return Err("Agent activity history is too large for this turn".into());
            }
        }
        items.push(activity);
        Ok(())
    }
    pub fn update(
        &self,
        id: &str,
        status: &str,
        output: Option<&str>,
        error: Option<String>,
        exit: Option<i32>,
    ) {
        if let Ok(mut items) = self.activities.lock() {
            if let Some(item) = items.iter_mut().find(|item| item.id == id) {
                item.status = if self.cancelled.load(Ordering::Acquire)
                    && matches!(status, "pending" | "running")
                {
                    "cancelled"
                } else {
                    status
                }
                .into();
                if let Some(output) = output {
                    let mut end = output.len().min(AGENT_TOOL_OUTPUT_BYTES);
                    while !output.is_char_boundary(end) {
                        end -= 1;
                    }
                    item.output = output[..end].into();
                }
                item.error = error;
                item.exit_code = exit;
            }
        }
    }
    pub(super) fn record_code_step(&self, id: &str, step: CodeModeStep) -> bool {
        let Ok(mut items) = self.activities.lock() else { return false; };
        let Some(item) = items.iter_mut().find(|item| item.id == id && item.preview.name == "code_mode") else { return false; };
        let steps = &mut item.preview.steps;
        let Err(index) = steps.binary_search_by_key(&step.sequence, |existing| existing.sequence) else { return false; };
        steps.insert(index, step);
        true
    }
    pub fn wait_for_approval(
        &self,
        activity_id: &str,
        ticket: &str,
    ) -> Result<oneshot::Receiver<Answer>, String> {
        let mut pending = self.pending.lock().map_err(|_| "Approval is busy")?;
        if self.cancelled.load(Ordering::Acquire) || pending.is_some() {
            return Err("Approval was cancelled or is already pending".into());
        }
        let (sender, receiver) = oneshot::channel();
        *pending = Some(Pending {
            activity_id: activity_id.into(),
            ticket: ticket.into(),
            sender,
        });
        Ok(receiver)
    }
    fn cancel(&self, gate: &PermissionGate) {
        self.cancelled.store(true, Ordering::Release);
        gate.invalidate_session(&self.session_id);
        if let Ok(mut pending) = self.pending.lock() {
            if let Some(pending) = pending.take() {
                gate.invalidate_session(&self.session_id);
                let _ = pending.sender.send(Err("Agent operation cancelled".into()));
            }
        }
        let _completed = self.execution.lock().ok();
        if let Ok(mut items) = self.activities.lock() {
            for item in items
                .iter_mut()
                .filter(|item| matches!(item.status.as_str(), "pending" | "running"))
            {
                item.status = "cancelled".into();
            }
        }
    }
}
