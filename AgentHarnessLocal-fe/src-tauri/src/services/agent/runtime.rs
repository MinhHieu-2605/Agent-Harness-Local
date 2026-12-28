// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Chờ UI tin cậy; dữ liệu thật/vé nằm trong Rust ===
use crate::{
    config::{AGENT_ACTIVITY_BYTES, AGENT_DELETE_UNDO_LIMIT, AGENT_TOOL_OUTPUT_BYTES},
    services::{
        agent_tools::DeletedFile,
        agent_types::{AgentActivity, CodeModeStep, ExecutionOrder, WebExcerpt, WebHttpLog, WebLogText, WebSource},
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
    code_mode: AtomicBool,
    pending: Mutex<Option<Pending>>,
}
#[derive(Default)]
pub struct AgentRuntime {
    pub(super) web: super::web_progress::WebMemory,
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
        self.web.clear(session);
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
            code_mode: AtomicBool::new(false),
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
// Raw HTTP logs are bounded by the web reader and used only by the UI.
fn activity_budget_size(activity: &mut AgentActivity) -> Result<usize, String> {
    let trace = activity.preview.web_trace.take();
    let result = serde_json::to_vec(activity).map(|bytes| bytes.len()).map_err(|e| e.to_string());
    activity.preview.web_trace = trace;
    result
}

impl AgentJob {
    pub(super) fn set_code_mode(&self, enabled: bool) {
        self.code_mode.store(enabled, Ordering::Release);
    }

    pub(super) fn activity_count(&self) -> usize {
        self.activities.lock().map(|items| items.len()).unwrap_or_default()
    }

    pub fn activities(&self) -> Vec<AgentActivity> {
        self.activities
            .lock()
            .map(|items| items.iter().cloned().map(|mut item| {
                item.preview.execution_action = super::execution_memory::action(&item);
                item
            }).collect())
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
        if super::execution_memory::recorded(&activity.preview.name) {
            activity.preview.execution_code_mode = Some(self.code_mode.load(Ordering::Acquire));
            if activity.status == "running" {
                if activity.preview.execution_batch_id.is_none() {
                    activity.preview.started_at.get_or_insert_with(|| chrono::Utc::now().timestamp_millis());
                }
            } else if activity.status != "pending" {
                activity.preview.finished_at = Some(chrono::Utc::now().timestamp_millis());
            }
        }
        let used = items.iter_mut().filter(|a| a.preview.name != "model_diagnostic")
            .try_fold(2usize, |total, item| activity_budget_size(item)
                .map(|size| total.saturating_add(size).saturating_add(1)))?;
        let fits = |activity: &mut AgentActivity| -> Result<bool, String> {
            let size = activity_budget_size(activity)?;
            Ok(used.saturating_add(size).saturating_add(AGENT_TOOL_OUTPUT_BYTES) <= AGENT_ACTIVITY_BYTES)
        };
        if !fits(&mut activity)? {
            if activity.preview.request_source.take().is_some() {
                activity.preview.request_source_truncated = true;
            }
            if !fits(&mut activity)? {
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
                if super::execution_memory::recorded(&item.preview.name) {
                    if item.status == "running" {
                        item.preview.started_at.get_or_insert_with(|| chrono::Utc::now().timestamp_millis());
                    } else if item.status != "pending" {
                        item.preview.finished_at.get_or_insert_with(|| chrono::Utc::now().timestamp_millis());
                    }
                }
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
    pub(super) fn web_timing(&self, id: &str, timing: Option<(i64, i64)>) {
        if let Ok(mut items) = self.activities.lock() {
            if let Some(item) = items.iter_mut().find(|item| item.id == id) {
                if let Some((start, end)) = timing {
                    item.preview.started_at = Some(start);
                    item.preview.finished_at = Some(end);
                } else {
                    item.preview.execution_order = Some(ExecutionOrder::Skipped);
                }
            }
        }
    }

    pub(super) fn web_execution_order(&self, id: &str, order: ExecutionOrder) {
        if let Ok(mut items) = self.activities.lock() {
            if let Some(item) = items.iter_mut().find(|item| item.id == id) {
                item.preview.execution_order = Some(order);
            }
        }
    }

    pub(super) fn web_responses(&self, id: &str, responses: Vec<WebHttpLog>) {
        if let Ok(mut items) = self.activities.lock() {
            if let Some(trace) = items.iter_mut().find(|item| item.id == id)
                .and_then(|item| item.preview.web_trace.as_mut())
            {
                trace.responses = responses;
            }
        }
    }
    pub(super) fn web_result(&self, call_id: &str, result: &str) {
        if let Ok(mut items) = self.activities.lock() {
            if let Some(trace) = items.iter_mut().find(|item| item.tool_call_id == call_id)
                .and_then(|item| item.preview.web_trace.as_mut())
            {
                trace.result = Some(WebLogText::bounded(result, 24 * 1024, false));
            }
        }
    }
    pub(super) fn web_succeeded(
        &self, id: &str, summary: &str, source: Option<WebSource>, excerpt: Option<WebExcerpt>,
    ) {
        if let Ok(mut items) = self.activities.lock() {
            if let Some(item) = items.iter_mut().find(|item| item.id == id && item.status == "running") {
                item.status = "succeeded".into();
                item.preview.finished_at.get_or_insert_with(|| chrono::Utc::now().timestamp_millis());
                item.preview.web_source = source;
                item.preview.web_excerpt = excerpt;
                item.output = summary[..summary.floor_char_boundary(summary.len().min(AGENT_TOOL_OUTPUT_BYTES))].into();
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
                item.preview.finished_at = Some(chrono::Utc::now().timestamp_millis());
            }
        }
    }
}
