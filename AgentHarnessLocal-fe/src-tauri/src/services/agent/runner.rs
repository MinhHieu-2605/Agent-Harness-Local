// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Vòng lặp công cụ dùng quyền đã lưu của phiên ===
use super::{
    runtime::{AgentJob, AgentRuntime, UndoDeletion},
    execution_memory,
    web_progress::{self, WebResume, WebMemory},
};
use crate::{
    config::*,
    services::{
        agent_tools, history_memory, task_intent, tool_catalog, web_research,
        agent_types::{AgentActivity, ExecutionOrder, ModelToolReply, ModelTurn, ToolCall, ToolPreview, WebLogText, WebTrace},
        colab_mcp::{self, ColabMcp},
        models::{
            agent_colab, agent_network, model_timeout, response_diagnostic,
            chat_types::{ChatEndpoint, ChatReply, ChatTurn, ModelStep, PromptDocument},
            stream_decoder::StreamChunk,
            types::{ProbeError, Protocol},
            validation,
        },
        permissions::{Action, AgentPolicyKey, Decision, DirectoryTarget, PermissionGate},
    },
    storage::Store,
};
use std::{
    collections::{HashMap, HashSet, VecDeque},
    path::{Component, Path, PathBuf},
    sync::{atomic::Ordering, Arc},
    time::Instant,
};
pub(super) const LATEST_REQUEST_ROUTING: &str = concat!("\n\n", r#"Route the latest user message. Use prior chat only to resolve references. A greeting or a request you can answer from the supplied content may receive a direct answer in the user's language. If the answer depends on current information, external evidence, verification, or work in a project, call read_prompt_document with {"item":"analysis"} before answering. Apex can access public web sources after this call, even when the initial list of tools is short. Continue with the tool call when sources are needed."#);
const SSH_FOLLOW_UP_ROUTING: &str = concat!(
    " For a follow-up about the selected SSH server, interpret the latest request in context. ",
    "If the user asks for an explanation of observed results, use those results and label them as prior observations. ",
    "If the user narrows or corrects the target, requests current state, or asks for a fact not established earlier, ",
    "use an available read-only SSH check before answering. Earlier checks do not establish the new scope. ",
    "For example, if a server inventory is followed by a clarification about deployed web apps, inspect active proxy routes ",
    "and their listening upstreams with run_ssh_command in Code Mode. Skip the general inventory in this case. ",
    "If the requested evidence cannot be obtained, say what is missing."
);

pub enum AgentUpdate {
    StepStarted(ModelStep),
    StepTiming(Option<u64>, Option<serde_json::Value>),
    Text(StreamChunk),
    RollbackResponse(usize),
    PromptDocuments(Vec<PromptDocument>),
    Activities(Vec<AgentActivity>),
    WorkspaceChanged {
        project_id: String,
        relative_parent: String,
    },
}
pub type Publisher = Arc<dyn Fn(AgentUpdate) + Send + Sync>;

#[derive(Clone, Copy)]
pub enum AgentModel<'a> {
    Endpoint(&'a ChatEndpoint, Option<u32>),
    Colab(&'a ColabMcp, u64, colab_mcp::ColabModel<'a>, Option<u32>),
}

impl<'a> From<&'a ChatEndpoint> for AgentModel<'a> {
    fn from(endpoint: &'a ChatEndpoint) -> Self {
        Self::Endpoint(endpoint, None)
    }
}

impl AgentModel<'_> {
    fn identity(self) -> (String, String) {
        match self {
            Self::Endpoint(endpoint, _) => (endpoint.model_id.clone(), endpoint.model_name.clone()),
            Self::Colab(_, _, selected, _) => (selected.id.into(), selected.name.into()),
        }
    }

    fn offers_tools(self) -> bool {
        match self {
            Self::Endpoint(..) => true,
            Self::Colab(colab, _, selected, _) => {
                colab.resolve(selected.id).is_some_and(|config| config.tools)
            }
        }
    }

    fn needs_short_checkpoints(self) -> bool {
        // Ollama's thinking stream may consume its output budget before emitting a note.
        matches!(self, Self::Endpoint(endpoint, _) if endpoint.supports_thinking
            && matches!(validation::protocol(&endpoint.connection.protocol), Ok(Protocol::Ollama)))
    }

    fn require_current_session(self) -> Result<(), ProbeError> {
        if let Self::Colab(colab, generation, _, _) = self {
            colab.require_generation(generation)?;
        }
        Ok(())
    }

    async fn complete_turn(
        self,
        turns: &[ModelTurn],
        thinking: bool,
        code_mode: bool,
        trace: &mut Option<serde_json::Value>,
        mut emit: impl FnMut(StreamChunk) + Send,
    ) -> Result<ModelToolReply, ProbeError> {
        match self {
            Self::Endpoint(endpoint, timeout_seconds) => model_timeout::wait(
                timeout_seconds,
                agent_network::send_stream_for_mode(endpoint, turns, thinking, code_mode, emit),
            ).await,
            Self::Colab(colab, generation, selected, timeout_seconds) => {
                let mut compact = None;
                let reply = loop {
                    let wire_turns = compact.as_deref().unwrap_or(turns);
                    let result = match agent_colab::payload(wire_turns, code_mode, thinking) {
                        Ok(mut request) => {
                            request["model"] = selected.repo.into();
                            request["traceDelivery"] = true.into();
                            colab.request_with_trace(Some(generation), request, timeout_seconds).await
                                .map(|(answer, receipt)| { *trace = receipt; answer })
                        }
                        Err(error) => Err(error),
                    }.and_then(|text| {
                        response_diagnostic::receive(text.as_bytes());
                        let reply = agent_colab::reply(&text)?;
                        if !reply.calls.is_empty() && colab.resolve(selected.id).is_some_and(|m| !m.tools) {
                            return Err(ProbeError::new("colab_tools_disabled", "Tool calling is disabled for this model."));
                        }
                        Ok(reply)
                    });
                    match result {
                        Err(error) if error.code == "context_limit" && compact.is_none() => {
                            compact = Some(agent_colab::compact_turns(turns));
                        }
                        result => break result?,
                    }
                };
                if !reply.content.is_empty() || reply.thinking.as_ref().is_some_and(|text| !text.is_empty()) {
                    emit(StreamChunk {
                        content:reply.content.clone(),
                        thinking:reply.thinking.clone().unwrap_or_default(),
                    });
                }
                Ok(reply)
            }
        }
    }
}

struct Recovery<'a> {
    job: &'a AgentJob,
    gate: &'a PermissionGate,
    store: &'a Store,
    policy: &'a AgentPolicyKey,
    publish: &'a Publisher,
    ollama_web_thinking_failed: bool,
}

impl Recovery<'_> {
    fn log(
        &self,
        log: response_diagnostic::Diagnostic,
        status: &str,
    ) -> Result<String, ProbeError> {
        let id = uuid::Uuid::new_v4().to_string();
        let activity = AgentActivity {
            id: id.clone(),
            tool_call_id: id,
            session_id: self.job.session_id.clone(),
            request_id: self.job.request_id.clone(),
            status: status.into(),
            preview: ToolPreview {
                name: "model_diagnostic".into(),
                query: Some(log.metadata),
                ..Default::default()
            },
            output: log.raw,
            error: None,
            exit_code: None,
        };
        self.job.push(activity).map_err(error)?;
        notify(self.publish, self.job);
        Ok(log.feedback)
    }

    // Chỉ gọi lại model ở bước hiện tại, giữ nguyên quyền và các kết quả đã xác nhận.
    async fn request(
        &mut self,
        model: AgentModel<'_>,
        turns: &[ModelTurn],
        web: &mut super::web_task::WebTask,
        scoped_step: Option<super::retry_step::RetryStep>,
        thinking: bool,
        code_mode: bool,
        steps: &mut Vec<ModelStep>,
        mut emit: impl FnMut(StreamChunk) -> usize + Send,
    ) -> Result<ModelToolReply, ProbeError> {
        use super::retry_step::RetryStep;
        let is_scoped_step = scoped_step.is_some();
        let thinking = thinking && !is_scoped_step
            && !(web.needs_source() && self.ollama_web_thinking_failed);
        let step = scoped_step.unwrap_or_else(|| {
            let current = RetryStep::current(turns, web);
            if matches!(current, RetryStep::Cite | RetryStep::CiteArticles)
                && model.needs_short_checkpoints() && !web.citation_sources(turns).is_empty()
            {
                RetryStep::AnswerFromSources
            } else {
                current
            }
        });
        let is_note = matches!(step, RetryStep::WorkNote(_));
        // A recovered guide is a real completed step. Its follow-up must use the
        // saved URL, while retaining the original request and permission policy.
        let follow_up = is_scoped_step || (web.recovering_read && step.reading())
            || matches!(step, RetryStep::CiteArticles)
            || matches!(step, RetryStep::AnswerFromSources) && web.correcting()
            || (web.pending_reminder.is_some() && matches!(step, super::retry_step::RetryStep::ChooseArticle));
        let mut retry_turns = follow_up.then(|| step.request(turns, web, step.instruction()));
        let mut attempt = 0;
        let mut rejected = HashSet::new();
        loop {
            require_active(self.job, self.gate, self.store, self.policy)?;
            model.require_current_session()?;
            let retry = attempt > 0;
            let scoped = retry || follow_up;
            let mut shown = 0;
            let mut attempt_step = ModelStep::new(self.job.activity_count());
            // Attribute a correction only to the first request that includes it.
            if !is_scoped_step && web.pending_reminder.is_some() {
                let mut snapshot = web.retry_snapshot();
                if follow_up {
                    snapshot["stepInstruction"] = serde_json::Value::String(step.instruction());
                }
                attempt_step.web_retry = Some(snapshot);
                attempt_step.web_reminder = web.pending_reminder.take();
            } else if !is_scoped_step && follow_up && !retry {
                use crate::services::models::chat_types::WebReminder;
                attempt_step.web_reminder = Some(WebReminder::ContinueRead(step.instruction()));
            }
            (self.publish)(AgentUpdate::StepStarted(attempt_step.clone()));
            let mut trace = None;
            let (result, capture) = response_diagnostic::capture(model.complete_turn(
                retry_turns.as_deref().unwrap_or(turns),
                thinking && !retry,
                code_mode,
                &mut trace,
                |mut chunk| {
                    let ends_thinking = !chunk.content.is_empty()
                        && (attempt_step.running() || !chunk.thinking.is_empty());
                    attempt_step.append(&chunk);
                    if scoped && step.reading() {
                        chunk.content.clear();
                    }
                    let visible = emit(chunk);
                    shown += visible;
                    // A withheld draft has no visible text delta to stop the live timer.
                    if ends_thinking && visible == 0 {
                        (self.publish)(AgentUpdate::StepTiming(attempt_step.thinking_ms, None));
                    }
                },
            ))
            .await;
            attempt_step.stop();
            attempt_step.colab_trace = trace;
            (self.publish)(AgentUpdate::StepTiming(attempt_step.thinking_ms, attempt_step.colab_trace.clone()));
            steps.push(attempt_step);
            let problem = match result {
                Ok(reply) if scoped && !step.accepts(&reply.calls) =>
                    ProbeError::new("invalid_response", match step {
                        RetryStep::WorkNote(_) => "Return one valid write_execution_note call for the current checkpoint.",
                        _ => "The response did not match the pending web step.",
                    }),
                Ok(mut reply) => {
                    if scoped && step.reading() {
                        web.recovering_read = true;
                    }
                    if is_note || scoped && step.reading() {
                        reply.content.clear();
                    }
                    if retry {
                        require_active(self.job, self.gate, self.store, self.policy)?;
                        model.require_current_session()?;
                        self.log(capture.accepted(&model.identity().0, attempt), "succeeded")?;
                    }
                    reply.retried_without_thinking |= retry && thinking;
                    return Ok(reply);
                }
                Err(problem) => problem,
            };
            require_active(self.job, self.gate, self.store, self.policy)?;
            model.require_current_session()?;
            if thinking && web.needs_source() && problem.code == "thinking_only"
                && matches!(model, AgentModel::Endpoint(endpoint, _)
                    if matches!(validation::protocol(&endpoint.connection.protocol), Ok(Protocol::Ollama)))
            {
                // The retry already disables Thinking. Keep it off on further source-discovery calls.
                self.ollama_web_thinking_failed = true;
            }
            let log = capture
                .at_step(step.label(), step.instruction())
                .prepare_retry(&mut rejected, &problem)
                .diagnose(&problem, &model.identity().0, attempt, !is_note || attempt == 0);
            let retrying = log.retry;
            let feedback = self.log(log, "error")?;
            if !retrying {
                return Err(problem);
            }
            attempt += 1;
            if shown > 0 {
                (self.publish)(AgentUpdate::RollbackResponse(shown));
            }
            retry_turns = Some(step.request(turns, web, feedback));
            if problem.status.is_some()
                || matches!(
                    problem.code,
                    "network"
                        | "http"
                        | "timeout"
                        | "model_timeout"
                        | "stream_incomplete"
                        | "stream_error"
                )
            {
                tokio::time::sleep(std::time::Duration::from_millis(500)).await;
            }
        }
    }
}

fn error(_message: impl std::fmt::Display) -> ProbeError {
    ProbeError::new(
        "agent",
        "Agent could not continue. Review tool activity and send a new request.",
    )
}
fn complete(
    prompt_documents: Vec<PromptDocument>,
    job: &AgentJob,
    model: AgentModel<'_>,
    content: String,
    model_steps: Vec<ModelStep>,
) -> ChatReply {
    let (model_id, model_name) = model.identity();
    ChatReply {
        prompt_documents,
        activities: job.activities(),
        content,
        model_steps,
        thinking: None,
        thinking_ms: None,
        model_id,
        model_name,
    }
}
fn notify(publish: &Publisher, job: &AgentJob) {
    (publish)(AgentUpdate::Activities(job.activities()));
}
fn tool_path_key(path: &str) -> PathBuf {
    Path::new(path).components().filter(|part| *part != Component::CurDir).collect()
}

fn preserve_request_source(preview: &mut ToolPreview, call: &ToolCall) {
    if preview.command.is_some() || preview.diff.is_some() {
        return;
    }
    let field = match call.name.as_str() {
        "code_mode" => "code",
        "run_command" => "command",
        "write_file" => "content",
        "edit_file" => "new_string",
        _ => return,
    };
    if let Some(source) = call.arguments[field].as_str() {
        const MAX_REQUEST_PREVIEW_BYTES: usize = 16 * 1024;
        let end = source.floor_char_boundary(source.len().min(MAX_REQUEST_PREVIEW_BYTES));
        preview.request_source = Some(source[..end].into());
        preview.request_source_truncated = end < source.len();
    }
}

fn web_batch(first: ToolCall, remaining: &mut VecDeque<ToolCall>) -> Vec<ToolCall> {
    let mut batch = vec![first];
    while batch.len() < web_research::MAX_PARALLEL
        && remaining.front().is_some_and(|call| call.name == batch[0].name)
    {
        if let Some(call) = remaining.pop_front() {
            batch.push(call);
        }
    }
    batch
}

// Once the model starts research, an earlier preamble is not a verified answer.
fn hold_web_answer(web: &mut super::web_task::WebTask, content: &mut String, publish: &Publisher) {
    web.require_source();
    if web.needs_source() && !content.is_empty() {
        publish(AgentUpdate::RollbackResponse(content.len()));
        content.clear();
    }
}

fn failed_page_key(tool: &str, url: &str) -> Option<(String, reqwest::Url)> {
    Some((tool.to_owned(), web_research::browser_page_url(url)?))
}

struct WebTiming {
    start: Instant,
    end: Instant,
    wall: (i64, i64),
}

impl WebTiming {
    fn overlaps(&self, other: &Self) -> bool {
        self.start < other.end && other.start < self.end
    }
}

async fn run_web_batch(
    job: &AgentJob,
    calls: Vec<ToolCall>,
    publish: &Publisher,
    unavailable_pages: &mut HashMap<(String, reqwest::Url), &'static str>,
    searches: &mut web_research::SearchState,
    memory: &WebMemory,
) -> Result<Vec<ModelTurn>, ProbeError> {
    let mut tasks = tokio::task::JoinSet::new();
    let batch_id = uuid::Uuid::new_v4().to_string();
    let mut executed = Vec::<(String, WebTiming)>::new();
    let mut results = vec![ModelTurn::default(); calls.len()];
    let mut blocked = Vec::new();
    for (index, call) in calls.into_iter().enumerate() {
        let field = if call.name == "web_search" { "query" } else { "url" };
        let value = call.arguments[field].as_str().unwrap_or_default();
        let preview = value[..value.floor_char_boundary(value.len().min(2048))].to_owned();
        let id = uuid::Uuid::new_v4().to_string();
        job.push(AgentActivity {
            id: id.clone(),
            tool_call_id: call.id.clone(),
            session_id: job.session_id.clone(),
            request_id: job.request_id.clone(),
            status: "running".into(),
            preview: ToolPreview {
                name: call.name.clone(),
                execution_input: execution_memory::input(&call),
                execution_batch_id: Some(batch_id.clone()),
                query: Some(preview),
                web_trace: Some(WebTrace {
                    input: WebLogText::bounded(&call.arguments.to_string(), 4 * 1024, false),
                    responses: Vec::new(),
                    result: None,
                }),
                ..Default::default()
            },
            output: String::new(),
            error: None,
            exit_code: None,
        }).map_err(error)?;
        let previous_error = if field == "url" {
            failed_page_key(&call.name, value).and_then(|key| unavailable_pages.get(&key).copied())
        } else {
            searches.skipped(call.arguments["source"].as_str())
        };
        #[cfg(test)]
        let fixture = super::tests::WEB_FIXTURES.try_with(|map| map.get(value).cloned());
        tasks.spawn(async move {
            if let Some(problem) = previous_error {
                return (index, id, call, (Err(problem), Vec::new()), None);
            }
            let start = Instant::now();
            let started_at = chrono::Utc::now().timestamp_millis();
            let execute = || web_research::execute_traced(
                &call.name, call.arguments[field].as_str().unwrap_or_default(),
                call.arguments["focus"].as_str(), call.arguments["section_id"].as_str(), call.arguments["source"].as_str(),
            );
            #[cfg(test)]
            let result = if let Ok(item) = fixture {
                tokio::time::sleep(std::time::Duration::from_millis(10)).await;
                (item.unwrap_or(Err("Unexpected web request in test")), Vec::new())
            } else {
                execute().await
            };
            #[cfg(not(test))]
            let result = execute().await;
            let timing = WebTiming {
                start, end: Instant::now(), wall: (started_at, chrono::Utc::now().timestamp_millis()),
            };
            (index, id, call, result, Some(timing))
        });
    }
    notify(publish, job);
    let mut cancellation = tokio::time::interval(std::time::Duration::from_millis(100));
    while !tasks.is_empty() {
        tokio::select! {
            biased;
            _ = cancellation.tick() => {
                if job.cancelled.load(Ordering::Acquire) {
                    return Err(ProbeError::new("cancelled", "Agent stopped."));
                }
            }
            Some(joined) = tasks.join_next() => {
                let (index, id, call, (result, responses), timing) = joined.map_err(error)?;
                let skipped = timing.is_none();
                job.web_timing(&id, timing.as_ref().map(|timing| timing.wall));
                if let Some(timing) = timing {
                    executed.push((id.clone(), timing));
                }
                job.web_responses(&id, responses);
                let outcome = match result {
                    Ok((data, summary)) => {
                        if call.name == "web_search" {
                            searches.remember(&data);
                        }
                        let source = web_progress::source(&call.name, &data);
                        let excerpt = source.as_ref().filter(|_| call.name == "web_fetch")
                            .and_then(|page| memory.remember(&job.session_id, &id, &page.url, &data));
                        job.web_succeeded(&id, &summary, source, excerpt);
                        data
                    }
                    Err(problem) => {
                        let (status, code) = web_research::error_details(problem);
                        let stage = match call.name.as_str() {
                            "web_search" => "search",
                            "web_api" => "api",
                            "web_browser" => "browser",
                            "web_inspect" => "inspect",
                            _ => "read",
                        };
                        let phase = web_research::failure_phase(problem);
                        let input_url = call.arguments["url"].as_str().unwrap_or_default();
                        let switch_source = stage != "search" && web_research::page_recovery(code);
                        if let Some(key) = failed_page_key(&call.name, input_url).filter(|_| switch_source) {
                            unavailable_pages.insert(key, problem);
                        }
                        let manual = if code == "SEARCH_BLOCKED" {
                            Some(web_research::manual_search_url(call.arguments["query"].as_str().unwrap_or_default()))
                        } else if switch_source {
                            web_research::browser_page_url(input_url)
                        } else {
                            None
                        };
                        let next_action = if problem == web_research::WIKIPEDIA_EN_QUERY_LANGUAGE {
                            "retry_web_search_with_translated_english_query_and_source_wikipedia"
                        } else if switch_source {
                            "This URL did not return usable content. Do not retry this URL with the same tool, including with a different focus. Open a different relevant article URL from the search results, or search again if no candidate fits."
                        } else {
                            match code {
                                "SEARCH_BLOCKED" => "manual_verification_or_other_search_source",
                                "SECTION_NOT_FOUND" => "inspect_again",
                                "RATE_LIMITED" => "use_another_source_or_wait",
                                "INVALID_INPUT" | "URL_BLOCKED" => "check_input",
                                _ => "choose_another_source",
                            }
                        };
                        let link = manual.as_ref().map(|url| {
                            let title = if stage == "search" { "Open search in browser" } else { "Open page in browser" };
                            format!("{title}\n{url}")
                        });
                        let log = if skipped {
                            format!("{status} {code} · No repeat request. {problem}")
                        } else {
                            format!("{status} {code} · {problem}")
                        };
                        job.update(&id, "error", link.as_deref(), Some(log), None);
                        let failure = serde_json::json!({"status":"error","stage":stage,"phase":phase,"httpStatus":status,
                            "code":code,"error":problem,"nextAction":next_action,"repeatSkipped":skipped,
                            "manualUrl":manual.as_ref().map(|url| url.as_str())});
                        if code == "SEARCH_BLOCKED" {
                            blocked.push((index, problem, failure));
                            serde_json::Value::Null
                        } else {
                            failure
                        }
                    }
                };
                job.web_result(&call.id, &outcome.to_string());
                notify(publish, job);
                results[index] = ModelTurn {
                    role: "tool".into(),
                    content: outcome.to_string(),
                    tool_call_id: Some(call.id),
                    tool_name: Some(call.name),
                    ..Default::default()
                };
            }
        }
    }
    for (id, timing) in &executed {
        let overlaps = executed.iter().any(|(other_id, other)| id != other_id && timing.overlaps(other));
        job.web_execution_order(id, if overlaps {ExecutionOrder::Parallel} else {ExecutionOrder::Sequential});
    }
    // A parallel search may finish after the challenge. Include its links too.
    for (index, problem, mut failure) in blocked {
        searches.block(problem, &mut failure);
        results[index].content = failure.to_string();
    }
    Ok(results)
}

#[cfg(test)]
#[test]
fn groups_only_independent_web_calls_and_limits_parallelism() {
    let create = |name: &str| ToolCall { id: uuid::Uuid::new_v4().to_string(), name: name.into(), arguments: serde_json::json!({}) };
    let mut remaining = VecDeque::from([
        create("web_search"), create("web_search"), create("web_search"), create("web_fetch"),
    ]);
    assert_eq!(web_batch(create("web_search"), &mut remaining).len(), 3);
    let next = remaining.pop_front().unwrap();
    assert_eq!(web_batch(next, &mut remaining).len(), 1);
    assert_eq!(remaining.front().unwrap().name, "web_fetch");
}

struct EditRecovery {
    failed_anchors: HashSet<String>,
    offset: usize,
    needs_read: bool,
}

const EDIT_RECOVERY_GUIDANCE: &str = "No file was changed. Follow nextTool to read this region again. Use the exact source text without line numbers, preserving whitespace, in a new edit_file call. Skip the rejected old_string. If a full rewrite is needed, read the current file first and use write_file through the usual approval flow. If a different region is needed, adjust offset and limit. If the change is already present, move on.";
fn require_active(
    job: &AgentJob,
    gate: &PermissionGate,
    store: &Store,
    key: &AgentPolicyKey,
) -> Result<(), ProbeError> {
    if job.cancelled.load(Ordering::Acquire) {
        return Err(ProbeError::new("cancelled", "Agent stopped."));
    }
    let current = gate.policy_key(store, &job.session_id).map_err(|_| {
        ProbeError::new(
            "permission_changed",
            "Agent permissions or project changed. Send a new request.",
        )
    })?;
    if &current != key {
        return Err(ProbeError::new(
            "permission_changed",
            "Agent permissions or project changed. Send a new request.",
        ));
    }
    Ok(())
}
const EMPTY_BOX_GUIDANCE: &str = "The box produced no output and changed no project files. Use a different script that prints useful read results, or call native create_directory, edit_file or write_file for requested project changes.";

fn code_mode_fallback(
    job: &AgentJob,
    publish: &Publisher,
    turns: &mut [ModelTurn],
    code_mode: &mut bool,
    reason: &str,
) -> Result<String, ProbeError> {
    *code_mode = false;
    job.set_code_mode(false);
    turns[0].discovered_tools.remove("code_mode");
    let id = uuid::Uuid::new_v4().to_string();
    job.push(AgentActivity {
        tool_call_id: id.clone(),
        id: id.clone(),
        session_id: job.session_id.clone(),
        request_id: job.request_id.clone(),
        status: "succeeded".into(),
        preview: ToolPreview { name: "code_mode_fallback".into(), ..Default::default() },
        output: reason.into(),
        error: None,
        exit_code: None,
    }).map_err(error)?;
    notify(publish, job);
    Ok(id)
}

#[cfg(test)]
#[allow(clippy::too_many_arguments)]
pub async fn run<'a>(
    store: &Store,
    gate: &PermissionGate,
    runtime: &AgentRuntime,
    owner: &str,
    session: &str,
    request: &str,
    model: impl Into<AgentModel<'a>>,
    messages: &[ChatTurn],
    thinking: bool,
    publish: Publisher,
) -> Result<ChatReply, ProbeError> {
    run_with_resume(store, gate, runtime, owner, session, request, model, messages, thinking, publish, None).await
}

#[cfg(test)]
#[allow(clippy::too_many_arguments)]
pub(crate) async fn run_with_resume<'a>(
    store: &Store,
    gate: &PermissionGate,
    runtime: &AgentRuntime,
    owner: &str,
    session: &str,
    request: &str,
    model: impl Into<AgentModel<'a>>,
    messages: &[ChatTurn],
    thinking: bool,
    publish: Publisher,
    resume: Option<WebResume>,
) -> Result<ChatReply, ProbeError> {
    run_chat(store, gate, runtime, owner, session, request, model, messages, thinking, publish, false, resume, None, None).await
}

#[allow(clippy::too_many_arguments)]
pub(crate) async fn run_chat<'a>(
    store: &Store,
    gate: &PermissionGate,
    runtime: &AgentRuntime,
    owner: &str,
    session: &str,
    request: &str,
    model: impl Into<AgentModel<'a>>,
    messages: &[ChatTurn],
    thinking: bool,
    publish: Publisher,
    history_store: bool,
    resume: Option<WebResume>,
    turn: Option<(&str, Option<&str>)>,
    ssh: Option<Arc<crate::services::terminal::Session>>,
) -> Result<ChatReply, ProbeError> {
    let mut catalog = tool_catalog::CatalogSession::default();
    let model = model.into();
    let mut remaining_calls = store.tool_call_limit().map_err(error)?.map(|limit| limit as usize);
    let policy_key = gate.policy_key(store, session).map_err(error)?;
    let requested_code_mode = messages.last().is_some_and(|message| message.role == "user" && message.code_mode);
    let mut code_mode = requested_code_mode;
    let mut registration = runtime
        .register(gate, owner, session, request)
        .map_err(error)?;
    let final_publish = publish.clone();
    registration.on_drop = Some(Arc::new(move |job| notify(&final_publish, job)));
    let job = &registration.job;
    job.set_code_mode(code_mode);
    let project_id = if ssh.is_some() { None } else { policy_key.project_id.as_deref() };
    let title = project_id.map(|id| store.project_title(id))
        .transpose().map_err(error)?;
    let mut prompt = tool_catalog::TurnPrompt::new(policy_key.mode, project_id.is_some(), title.as_deref(), code_mode)
        .ok_or_else(|| ProbeError::new("prompt_document", "Apex could not load system-root.md."))?;
    if let Some(ssh) = &ssh {
        prompt.set_ssh(&ssh.metadata().title, ssh.authenticated_ssh(), code_mode, policy_key.mode);
    }
    let mut prompt_documents = prompt.snapshot();
    let mut instruction = prompt.instruction();
    instruction.push_str(execution_memory::GUIDE);
    let stored_turn = turn.and_then(|_| store.load_session(session).ok());
    let journal = execution_memory::TurnMemory::new(
        session, request, messages.last().map(|message| message.content.as_str()).unwrap_or_default(),
        turn, stored_turn.as_ref(),
    );
    let mut discovered_tools: HashSet<String> = tool_catalog::INITIAL_LOOKUPS.map(str::to_owned).into();
    if ssh.is_some() {
        discovered_tools.extend(super::ssh_read::TOOLS.map(str::to_owned));
        if code_mode {
            discovered_tools.insert(super::ssh_exec::TOOL.into());
        }
    }
    if history_store {
        instruction.push_str(history_memory::GUIDE);
        discovered_tools.extend([history_memory::SEARCH, history_memory::READ, history_memory::SAVE].map(str::to_owned));
    }
    let mut stored_history = None;
    let mut saved_history_title = false;
    publish(AgentUpdate::PromptDocuments(prompt_documents.clone()));
    let mut turns = vec![ModelTurn {
        role: "system".into(),
        content: instruction,
        project_selected: Some(prompt.project_available()),
        discovered_tools,
        ..Default::default()
    }];
    turns.extend(messages.iter().map(|turn| ModelTurn {
        // A compacted chat summary is history, not a system instruction.
        role: if turn.role == "system" { "user".into() } else { turn.role.clone() },
        content: turn.content.clone(),
        ..Default::default()
    }));
    let current_request = turns.len().saturating_sub(1);
    let goal = resume.as_ref().map(|saved| saved.goal.as_str())
        .or_else(|| messages.last().map(|message| message.content.as_str())).unwrap_or_default();
    let mut web_task = super::web_task::WebTask::new(goal);
    let start_check = |task: &mut super::web_task::WebTask, mode, instruction: &mut String| -> Result<(), ProbeError> {
        let history = store.load_session(session).map_err(error)?;
        task.begin_verification(mode, &history, instruction);
        Ok(())
    };
    if let Some(mode) = resume.as_ref().and_then(|saved| saved.verification) {
        start_check(&mut web_task, mode, &mut turns[0].content)?;
    }
    let resume = resume.filter(|saved| reqwest::Url::parse(&saved.source.url)
        .is_ok_and(|url| web_task.accepts_verification_site(&url)));
    let mut web_step = resume.map(|saved| {
        let excerpt = runtime.web.lookup(session, &saved);
        web_task.resume(&saved, excerpt.is_some());
        turns.last_mut().unwrap().content.push_str(&format!(
            "\n[Web task data]\n{}", serde_json::json!({"webProgress": web_task.progress()})
        ));
        web_progress::ResumeStep::start(&mut turns, saved, excerpt)
    });
    if web_step.is_none() {
        runtime.web.clear(session);
    }
    let colab_model = matches!(model, AgentModel::Colab(..));
    let colab_project = project_id.is_some() && colab_model;
    let mut content = String::new();
    let mut model_steps = Vec::new();
    let local_model = matches!(model, AgentModel::Endpoint(endpoint, _)
        if matches!(validation::protocol(&endpoint.connection.protocol), Ok(Protocol::Ollama)));
    let note_checkpoints = model.needs_short_checkpoints();
    let mut route_latest_request = model.offers_tools() && web_step.is_none();
    let mut pending_note = None;
    let mut denied = HashSet::new();
    let mut denied_ssh_commands = HashSet::new();
    let mut ssh_result_pending = false;
    let mut call_ids = HashSet::new();
    let mut recorded_intent = false;
    // A guide is preparation. Give a premature answer one chance to route the
    // original request. Never choose a branch or execute a tool for the model.
    let mut planning_only = false;
    let mut route_reviewed = web_step.is_some();
    let mut unavailable_web_pages = HashMap::new();
    let mut searches = web_research::SearchState::default();
    let mut file_reads: HashMap<PathBuf, (String, usize)> = HashMap::new();
    let mut edit_recovery: HashMap<PathBuf, EditRecovery> = HashMap::new();
    let mut saved_files = HashSet::new();
    let mut file_write_feedback = HashSet::new();
    let mut shown_existing_folders = HashSet::new();
    let mut shown_parent_file_conflicts = HashSet::new();
    let mut last_empty_script = None;
    let mut corrected_code_once = false;
    let mut recovery = Recovery { job, gate, store, policy: &policy_key, publish: &publish,
        ollama_web_thinking_failed: false };
    loop {
        require_active(job, gate, store, &policy_key)?;
        let size = turns
            .iter()
            .map(|turn| {
                turn.content.len()
                    + turn
                        .tool_calls
                        .iter()
                        .map(|call| call.arguments.to_string().len())
                        .sum::<usize>()
            })
            .sum::<usize>();
        if size > MODEL_CHAT_CONTEXT_BYTES {
            if colab_model {
                turns = agent_colab::compact_turns(&turns);
            } else {
                return Err(error("Agent context is too large. Start a new chat."));
            }
        }
        let sent = turns.len();
        let note_checkpoint = pending_note.take();
        let route_request = std::mem::take(&mut route_latest_request);
        let scoped_step = if let Some(checkpoint) = note_checkpoint {
            Some(super::retry_step::RetryStep::WorkNote(checkpoint))
        } else if note_checkpoints && web_task.checking() && !web_task.choosing_article()
            && turns.last().is_some_and(|turn| {
                turn.tool_name.as_deref() == Some(execution_memory::WRITE_NOTE)
                    && serde_json::from_str::<serde_json::Value>(&turn.content).is_ok_and(|data| {
                        data["status"] == "succeeded" && data["note"]["next_action"]["tool"] == "answer"
                    })
            }) && !web_task.citation_sources(&turns).is_empty()
        {
            Some(super::retry_step::RetryStep::AnswerFromSources)
        } else {
            None
        };
        if note_checkpoint.is_some() {
            turns[0].discovered_tools.insert(execution_memory::WRITE_NOTE.into());
        }
        let text_environment;
        let mut calls = {
            // Do not stream a speculative answer while waiting for the saved source to be read.
            let awaiting_read = web_step.as_ref().is_some_and(|step| step.awaiting_read());
            // Hold the draft until the link check passes, including on cancellation.
            let checking = web_task.checking();
            let waiting_for_source = web_task.must_wait_for_source();
            // Scope the correction to this request (including its transport retries).
            // Never carry an obsolete "search now" into a later reading/citation step.
            let base_len = turns[0].content.len();
            let route_follow_up = route_request && turns.iter().any(|turn| turn.role == "assistant");
            if route_request {
                turns[0].content.push_str(LATEST_REQUEST_ROUTING);
                if ssh.is_some() {
                    turns[0].content.push_str(" For SSH questions use the SSH fields and tools in runtime_environment. SSH does not require a local project.");
                    if route_follow_up {
                        turns[0].content.push_str(SSH_FOLLOW_UP_ROUTING);
                    }
                }
            }
            let after_ssh_result = std::mem::take(&mut ssh_result_pending);
            if after_ssh_result {
                turns[0].content.push_str(super::ssh_exec::RESULT_GUIDE);
            }
            if let Some(reminder) = web_task.pending_reminder.as_ref().filter(|_| note_checkpoint.is_none()) {
                turns[0].content.push('\n');
                turns[0].content.push_str(reminder.instruction());
            }
            // Keep the last exchange for references and the complete current operation.
            // The shorter Ollama request preserves the already-read SSH results and tool IDs.
            let ssh_context = (after_ssh_result && local_model && web_step.is_none() && !checking).then(|| {
                let prior_exchange = current_request.min(turns.len()).saturating_sub(2).max(1);
                let mut system = turns[0].clone();
                system.thinking_output_limit = Some(super::ssh_exec::THINKING_OUTPUT_LIMIT);
                let mut context = Vec::with_capacity(turns.len() - prior_exchange + 1);
                context.push(system);
                context.extend(turns[prior_exchange..].iter().cloned().map(|mut turn| {
                    turn.thinking = None;
                    turn
                }));
                context
            });
            let request_turns = ssh_context.as_deref().unwrap_or(&turns);
            let response = recovery.request(model, request_turns, &mut web_task, scoped_step, thinking && !route_follow_up, code_mode, &mut model_steps, |mut delta| {
                if note_checkpoint.is_some() { return 0; }
                if awaiting_read || checking || planning_only || waiting_for_source { delta.content.clear(); }
                let shown = delta.content.len();
                if shown > 0 || !delta.thinking.is_empty() {
                    (publish)(AgentUpdate::Text(delta));
                }
                shown
            }).await;
            turns[0].content.truncate(base_len);
            let reply = match response {
                Err(problem) if note_checkpoint.is_some() && matches!(problem.code, "invalid_response" | "thinking_only") => {
                    // The diagnostic is already saved. Preserve the completed tools
                    // and give the model a normal turn rather than ending the request.
                    require_active(job, gate, store, &policy_key)?;
                    continue;
                }
                response => response?,
            };
            if let Some(step) = web_step.as_mut() {
                if !step.accepts(&reply.calls) {
                    if web_task.remind_read_once() {
                        continue;
                    }
                    return Err(ProbeError::new("web_resume", "The model did not open the saved source. Continue to retry."));
                }
            }
            if waiting_for_source && reply.calls.is_empty() {
                if web_task.remind_read_once() {
                    planning_only = false;
                    route_reviewed = true;
                    continue;
                }
                return Err(web_task.unverified_error());
            }
            if planning_only && reply.calls.is_empty() && web_task.remind_route() {
                planning_only = false;
                route_reviewed = true;
                continue;
            }
            if checking && reply.calls.is_empty() && web_task.review_index_once() {
                continue;
            }
            let answer_only = web_step.is_some() || web_task.correcting();
            if checking && (if reply.calls.is_empty() { !web_task.cited(&reply.content) } else { answer_only && !reply.calls.iter().all(|call| matches!(call.name.as_str(), execution_memory::READ | execution_memory::WRITE_NOTE)) }) {
                if web_task.correct_once(&mut turns) {
                    continue;
                }
                if web_task.verifying() {
                    return Err(web_task.unverified_error());
                }
                return Err(ProbeError::new("web_citation", "The answer did not cite the page read. Continue to retry."));
            }
            if checking && reply.calls.is_empty() {
                // Earlier text may be an unverified preamble from a tool-calling round.
                content.clone_from(&reply.content);
            } else if !awaiting_read && !checking && !planning_only && !waiting_for_source {
                content.push_str(&reply.content);
            }
            if reply.calls.is_empty() {
                runtime.web.clear(session);
                return Ok(complete(prompt_documents, job, model, content, model_steps));
            }
            // Replay textual bootstrap as text, without fabricating provider tool IDs/signatures.
            text_environment = reply.environment_envelope.is_some();
            turns.push(ModelTurn {
                role: "assistant".into(),
                content: reply.environment_envelope.unwrap_or(reply.content),
                tool_calls: if text_environment { Vec::new() } else { reply.calls.clone() },
                thinking: reply.thinking,
                provider_blocks: reply.provider_blocks,
                gemini_tool_signatures: reply.gemini_tool_signatures,
                ..Default::default()
            });
            reply.calls
        };
        let mut skipped_calls = Vec::new();
        if let Some(remaining) = remaining_calls.as_mut() {
            let has_actions = calls.iter().any(|call| !tool_catalog::is_lookup(&call.name) && call.name != task_intent::TOOL);
            if *remaining == 0 && has_actions {
                if web_task.needs_source() {
                    return Err(web_task.unverified_error());
                }
                return Err(ProbeError::new(
                    "tool_call_limit",
                    "The tool call limit for this turn was reached. Review the completed actions before continuing.",
                ));
            }
            calls = calls.into_iter().filter_map(|call| {
                if tool_catalog::is_lookup(&call.name) || call.name == task_intent::TOOL {
                    return Some(call);
                }
                if *remaining == 0 {
                    skipped_calls.push(call);
                    return None;
                }
                *remaining -= 1;
                Some(call)
            }).collect();

        }
        let mut calls = VecDeque::from(calls);
        let mut attempted_parents = HashSet::new();
        while let Some(requested) = calls.pop_front() {
            if !matches!(requested.name.as_str(), "read_prompt_document" | "check_environment" | execution_memory::READ | execution_memory::WRITE_NOTE
                | history_memory::SEARCH | history_memory::READ | history_memory::SAVE)
            {
                planning_only = false;
                route_reviewed = true;
            }
            if requested.name == super::ssh_exec::TOOL {
                require_active(job, gate, store, &policy_key)?;
                model.require_current_session()?;
                if !call_ids.insert(requested.id.clone()) {
                    return Err(error("Duplicate tool call ID"));
                }
                let command = super::ssh_exec::command(&requested.arguments)
                    .ok_or_else(|| error("Invalid SSH command"))?;
                let target = ssh.as_ref().filter(|_| code_mode);
                let metadata = target.map(|ssh| ssh.metadata());
                let destination = metadata.as_ref().and_then(|meta| meta.ssh.as_ref().map(|ssh| {
                    let connection = &ssh.connection;
                    serde_json::json!({"server":meta.title,"host":connection.host,"user":connection.username,"port":connection.port})
                }));
                let id = uuid::Uuid::new_v4().to_string();
                let approval = match target {
                    Some(ssh) if ssh.authenticated_ssh() && !denied_ssh_commands.contains(command) => Some(
                        gate.prepare(store, owner, session, Action::SshCommand {
                            session: ssh.id.clone(), command: command.into()
                        }).map_err(error)?
                    ),
                    _ => None,
                };
                job.push(AgentActivity {
                    id: id.clone(), tool_call_id: requested.id.clone(),
                    session_id: session.into(), request_id: request.into(),
                    status: match approval.as_ref().map(|approval| approval.decision) {
                        Some(Decision::Allow) => "running",
                        Some(Decision::ApprovalRequired) => "pending",
                        _ => "blocked",
                    }.into(),
                    preview: ToolPreview {
                        name: requested.name.clone(), command: Some(command.into()),
                        query: destination.as_ref().map(|target| target.to_string()),
                        execution_input: destination,
                        ..Default::default()
                    },
                    output: String::new(), error: None, exit_code: None,
                }).map_err(error)?;
                let result = if let Some((ssh, (ticket, decision))) = target.zip(
                    approval.as_ref().and_then(|preview| Some((preview.request_id.as_deref()?, preview.decision)))
                ) {
                    let answer = if decision == Decision::ApprovalRequired {
                        let wait = job.wait_for_approval(&id, ticket).map_err(error)?;
                        notify(&publish, job);
                        wait.await.unwrap_or_else(|_| Err("Approval cancelled".into()))
                    } else {
                        notify(&publish, job);
                        Ok(decision == Decision::Allow)
                    };
                    require_active(job, gate, store, &policy_key)?;
                    model.require_current_session()?;
                    match answer {
                        Ok(true) => match gate.consume(store, owner, ticket) {
                            Ok(permit) => {
                                if decision == Decision::ApprovalRequired {
                                    job.update(&id, "running", None, None, None);
                                    notify(&publish, job);
                                }
                                super::ssh_exec::execute(ssh, permit, &job.cancelled).await
                            }
                            Err(reason) => super::ssh_exec::failure("error", "SSH_PERMISSION", &reason),
                        },
                        Ok(false) => {
                            denied_ssh_commands.insert(command.to_owned());
                            super::ssh_exec::failure("denied", "SSH_REJECTED", "The user rejected this command. Do not repeat it in this turn.")
                        }
                        Err(reason) => super::ssh_exec::failure("error", "SSH_PERMISSION", &reason),
                    }
                } else if denied_ssh_commands.contains(command) {
                    super::ssh_exec::failure("denied", "SSH_REJECTED", "The user already rejected this command in this turn.")
                } else {
                    super::ssh_exec::failure("blocked", "SSH_UNAVAILABLE", "Select a connected SSH server and use Code Mode to run an SSH command.")
                };
                ssh_result_pending = true;
                let output = result.to_string();
                job.update(&id, result["status"].as_str().unwrap_or("error"), Some(&output),
                    result["error"].as_str().map(str::to_owned),
                    result["exitCode"].as_i64().and_then(|exit| i32::try_from(exit).ok()));
                notify(&publish, job);
                require_active(job, gate, store, &policy_key)?;
                turns.push(if text_environment {
                    ModelTurn { role: "user".into(), content: output, ..Default::default() }
                } else {
                    ModelTurn { role: "tool".into(), content: output,
                        tool_call_id: Some(requested.id), tool_name: Some(requested.name), ..Default::default() }
                });
                continue;
            }
            let ssh_tool = super::ssh_read::is_tool(&requested.name);
            if tool_catalog::is_lookup(&requested.name) || ssh_tool {
                require_active(job, gate, store, &policy_key)?;
                model.require_current_session()?;
                if !call_ids.insert(requested.id.clone()) {
                    return Err(error("Duplicate tool call ID"));
                }
                let started_at = chrono::Utc::now().timestamp_millis();
                let mut result = if ssh_tool {
                    let result = super::ssh_read::execute(ssh.as_ref(), &requested).await;
                    require_active(job, gate, store, &policy_key)?;
                    model.require_current_session()?;
                    result
                } else if requested.name == execution_memory::READ {
                    journal.read(&requested.arguments, &job.activities())
                } else if requested.name == execution_memory::WRITE_NOTE {
                    journal.write_note(&requested.arguments, &job.activities())
                } else if requested.name == "read_tool_catalog" && pending_note.is_some() {
                    serde_json::json!({"status":"error","code":"WORK_NOTE_REQUIRED","correction":"Call write_execution_note first, then retry the catalog."})
                } else if matches!(requested.name.as_str(), history_memory::SEARCH | history_memory::READ | history_memory::SAVE) {
                    if !history_store {
                        serde_json::json!({"status":"error","correction":"History store is unavailable in the current mode."})
                    } else if requested.name == history_memory::SAVE {
                        history_memory::save_title(&requested.arguments, &mut saved_history_title)
                    } else {
                        let history = match &mut stored_history {
                            Some(saved) => saved,
                            slot @ None => slot.insert(store.load_session(session).map_err(error)?),
                        };
                        history_memory::request(&requested.name, &requested.arguments, history)
                    }
                } else {
                    if requested.name == "check_environment" {
                        if let Some(ssh) = &ssh { prompt.set_ssh_connected(ssh.authenticated_ssh()); }
                    }
                    catalog.request(&requested.name, &requested.arguments, &prompt)
                };
                if result["status"] == "succeeded" {
                    let next = match requested.name.as_str() {
                        "read_prompt_document" if result["item"] == "analysis" => {
                            planning_only = !route_reviewed;
                            if note_checkpoints {
                                pending_note = Some(execution_memory::NoteCheckpoint::Plan);
                            }
                            turns[0].discovered_tools.insert(execution_memory::WRITE_NOTE.into());
                            Some("read_tool_catalog")
                        }
                        "read_tool_catalog" => {
                            if result["skillCatalog"].is_string() {
                                turns[0].discovered_tools.insert("read_skill".into());
                            }
                            Some("read_tool_guide")
                        }
                        "read_tool_guide" => result["tool"].as_str(),
                        _ => None,
                    };
                    if let Some(name) = next {
                        turns[0].discovered_tools.insert(name.to_owned());
                    }
                }
                web_task.observe_lookup(&requested.name, &result);
                if requested.name == "read_tool_catalog" && requested.arguments["branch"] == "web"
                    && result["status"] == "succeeded" {
                    // A catalog chosen after analysis starts research. A standalone
                    // inspection of tool documentation is not a research request.
                    if let Some(mode) = tool_catalog::WebVerification::from_catalog(&result) {
                        start_check(&mut web_task, mode, &mut turns[0].content)?;
                        if !web_task.verifying() {
                            // Keep the original arguments in preview, but never save
                            // an invalid reference as the accepted mode for Continue.
                            result.as_object_mut().unwrap().remove("verification");
                            result["notice"] = serde_json::json!("No previous answer exists. Continue with the current request.");
                        }
                    }
                    if web_task.verifying() || turns[0].discovered_tools.contains("read_tool_catalog") {
                        if local_model || colab_model {
                            super::web_task::retire_guide(&mut turns[..sent], &requested.name);
                        }
                        hold_web_answer(&mut web_task, &mut content, &publish);
                    }
                }
                if result["branch"] == "web" && result["status"] == "succeeded" {
                    result["webProgress"] = web_task.progress();
                }
                job.push(AgentActivity {
                    id: uuid::Uuid::new_v4().to_string(), tool_call_id: requested.id.clone(),
                    session_id: session.into(), request_id: request.into(),
                    status: result["status"].as_str().unwrap_or("error").into(),
                    preview: ToolPreview { name: requested.name.clone(),
                        started_at: Some(started_at),
                        execution_input: execution_memory::input(&requested),
                        path: result["document"]["path"].as_str().or_else(|| if ssh_tool { requested.arguments["path"].as_str() } else { None }).map(str::to_owned),
                        query: Some(requested.arguments.to_string()), ..Default::default() },
                    output: result.to_string(),
                    error: result["correction"].as_str().or_else(|| result["message"].as_str()).map(str::to_owned), exit_code: None,
                }).map_err(error)?;
                notify(&publish, job);
                turns.push(if text_environment {
                    ModelTurn { role: "user".into(), content: result.to_string(), ..Default::default() }
                } else {
                    ModelTurn { role: "tool".into(), content: result.to_string(),
                        tool_call_id: Some(requested.id), tool_name: Some(requested.name), ..Default::default() }
                });
                continue;
            }
            if !prompt.allows_action(&requested.name) && requested.name != "code_mode" {
                require_active(job, gate, store, &policy_key)?;
                model.require_current_session()?;
                if !call_ids.insert(requested.id.clone()) {
                    return Err(error("Duplicate tool call ID"));
                }
                let reason = "This action is unavailable in the current prompt environment.";
                let outcome = serde_json::json!({"status":"blocked","error":reason}).to_string();
                job.push(AgentActivity {
                    id: uuid::Uuid::new_v4().to_string(), tool_call_id: requested.id.clone(),
                    session_id: session.into(), request_id: request.into(), status: "blocked".into(),
                    preview: ToolPreview { name: requested.name.clone(), execution_input: execution_memory::input(&requested), ..Default::default() },
                    output: outcome.clone(), error: Some(reason.into()), exit_code: None,
                }).map_err(error)?;
                notify(&publish, job);
                turns.push(ModelTurn {
                    role: "tool".into(), content: outcome, tool_call_id: Some(requested.id),
                    tool_name: Some(requested.name), ..Default::default()
                });
                continue;
            }
            if requested.name == task_intent::TOOL {
                require_active(job, gate, store, &policy_key)?;
                model.require_current_session()?;
                if !call_ids.insert(requested.id.clone()) {
                    return Err(error("Duplicate tool call ID"));
                }
                let result = if recorded_intent {
                    serde_json::json!({"status":"already_recorded"})
                } else {
                    let task = task_intent::TaskIntent::parse(&requested.arguments).ok_or_else(|| error("Invalid task intent"))?;
                    job.push(AgentActivity {
                        id: uuid::Uuid::new_v4().to_string(),
                        tool_call_id: requested.id.clone(),
                        session_id: session.into(),
                        request_id: request.into(),
                        status: "succeeded".into(),
                        preview: ToolPreview { name: task_intent::TOOL.into(), ..Default::default() },
                        output: task.deliverable.clone(),
                        error: None,
                        exit_code: None,
                    }).map_err(error)?;
                    recorded_intent = true;
                    notify(&publish, job);
                    serde_json::json!({"status":"recorded","task":task})
                };
                turns.push(ModelTurn {
                    role:"tool".into(), content: result.to_string(),
                    tool_call_id:Some(requested.id), tool_name:Some(requested.name), ..Default::default()
                });
                continue;
            }
            if web_research::is_tool(&requested.name) {
                require_active(job, gate, store, &policy_key)?;
                model.require_current_session()?;
                let batch = web_batch(requested, &mut calls);
                if batch.iter().any(|call| {
                    call.name == "web_search"
                        || (matches!(call.name.as_str(), "web_fetch" | "web_api" | "web_browser")
                            && call.arguments["url"].as_str().and_then(web_research::browser_page_url).is_some())
                }) {
                    hold_web_answer(&mut web_task, &mut content, &publish);
                }
                if batch.iter().any(|call| !call_ids.insert(call.id.clone())) {
                    return Err(error("Duplicate tool call ID"));
                }
                let mut results = run_web_batch(job, batch, &publish,
                    &mut unavailable_web_pages, &mut searches, &runtime.web).await?;
                require_active(job, gate, store, &policy_key)?;
                model.require_current_session()?;
                let sources_before = web_task.read_source_count();
                for result in &mut results {
                    if local_model || colab_model {
                        if let Some(name) = result.tool_name.as_deref() {
                            super::web_task::retire_guide(&mut turns[..sent], name);
                        }
                    }
                    web_task.observe(result);
                    if let Some(id) = &result.tool_call_id {
                        job.web_result(id, &result.content);
                    }
                }
                if note_checkpoints && web_task.read_source_count() > sources_before {
                    pending_note = Some(execution_memory::NoteCheckpoint::SourceRead);
                }
                notify(&publish, job);
                turns.extend(results);
                if let Some(step) = web_step.as_mut().filter(|step| step.awaiting_read()) {
                    step.after_read(&mut turns);
                }
                continue;
            }

            require_active(job, gate, store, &policy_key)?;
            model.require_current_session()?;
            web_task.mark_mixed();
            let parent = if colab_project && requested.name == "create_directory" {
                gate.first_missing_directory_parent(store, session, requested.arguments["path"].as_str().unwrap_or_default())
                    .map_err(error)?
                    .filter(|path| attempted_parents.insert((requested.id.clone(), path.clone())))
            } else {
                None
            };
            let (call, deferred) = if let Some(path) = parent {
                (ToolCall { id:uuid::Uuid::new_v4().to_string(), name:"create_directory".into(),
                    arguments:serde_json::json!({"path":path}) }, Some(requested))
            } else {
                (requested, None)
            };
            if !call_ids.insert(call.id.clone()) {
                return Err(error("Duplicate tool call ID"));
            }
            let repeated_empty_script = call.name == "code_mode"
                && last_empty_script.as_ref() == Some(&call.arguments);
            if !repeated_empty_script {
                last_empty_script = None;
            }
            let id = uuid::Uuid::new_v4().to_string();
            let existing = if call.name == "create_directory" {
                gate.existing_directory_target(store, session, call.arguments["path"].as_str().unwrap_or_default())
                    .map_err(error)?
            } else {
                None
            };
            let request_path = call.arguments["path"].as_str().map(tool_path_key);
            let rejected_anchor = call.arguments["old_string"].as_str()
                .filter(|_| call.name == "edit_file").map(|text| agent_tools::digest(text.as_bytes()));
            let recovery_refusal = request_path.as_ref().and_then(|path| edit_recovery.get(path)).and_then(|recovery| {
                if rejected_anchor.as_ref().is_some_and(|anchor| recovery.failed_anchors.contains(anchor)) {
                    Some(("edit_repeat_skipped", "This old_string already failed. Use a different exact snippet from the file."))
                } else if recovery.needs_read && matches!(call.name.as_str(), "edit_file" | "write_file") {
                    Some(("edit_recovery_read_required", "Read the current file again before changing it after the failed edit."))
                } else {
                    None
                }
            });
            let plan = existing.is_none().then(|| if call.name == "code_mode" && policy_key.project_id.is_none() {
                Err(agent_tools::PrepareError::Blocked("Code Mode requires a selected project to run a script.".into()))
            } else if repeated_empty_script {
                Err(agent_tools::PrepareError::Blocked(EMPTY_BOX_GUIDANCE.into()))
            } else if !code_mode && call.name == "code_mode" {
                Err(agent_tools::PrepareError::Blocked("Enable Code Mode in the chat composer to use this tool.".into()))
            } else if !prompt.allows_action(&call.name) {
                Err(agent_tools::PrepareError::Blocked("This action is unavailable in the current prompt environment.".into()))
            } else if let Some((_, problem)) = recovery_refusal {
                Err(agent_tools::PrepareError::Failed(problem.into()))
            } else {
                agent_tools::prepare(store, gate, owner, session, &call)
            });
            let mut activity = AgentActivity {
                id: id.clone(),
                tool_call_id: call.id.clone(),
                session_id: session.into(),
                request_id: request.into(),
                status: "blocked".into(),
                preview: ToolPreview {
                    name: call.name.clone(),
                    execution_input: execution_memory::input(&call),
                    path: call.arguments["path"].as_str().map(|path| {
                        path[..path.floor_char_boundary(AGENT_PERMISSION_PATH_BYTES.min(path.len()))]
                            .chars()
                            .map(|character| if character.is_control() { '�' } else { character })
                            .collect()
                    }),
                    ..Default::default()
                },
                output: String::new(),
                error: None,
                exit_code: None,
            };
            if plan.as_ref().is_some_and(Result::is_err) {
                preserve_request_source(&mut activity.preview, &call);
            }
            let mut outcome = match (existing, plan) {
                (Some(DirectoryTarget::Folder), _) => {
                    activity.status = "succeeded".into();
                    activity.output = "Folder already exists.".into();
                    let result = serde_json::json!({
                        "status":"succeeded","outcome":"already_exists","changed":false,
                        "path":call.arguments["path"],"output":activity.output,
                    });
                    if shown_existing_folders.insert(tool_path_key(call.arguments["path"].as_str().unwrap_or_default())) {
                        job.push(activity).map_err(error)?;
                        notify(&publish, job);
                    }
                    result.to_string()
                }
                (Some(DirectoryTarget::File), _) => {
                    let problem = "A file already exists at the requested folder path.";
                    activity.status = "error".into();
                    activity.error = Some(problem.into());
                    job.push(activity).map_err(error)?;
                    notify(&publish, job);
                    serde_json::json!({
                        "status":"error","outcome":"file_conflict","changed":false,
                        "path":call.arguments["path"],"error":problem,
                    }).to_string()
                }
                (Some(DirectoryTarget::ParentFile(file)), _) => {
                    let path = call.arguments["path"].as_str().unwrap_or_default();
                    let first = shown_parent_file_conflicts.insert((tool_path_key(path), file.clone()));
                    let containing_folder = file.parent().and_then(|parent| parent.to_str())
                        .filter(|parent| !parent.is_empty()).unwrap_or(".");
                    let problem = format!("Cannot create the folder because `{}` is a file.", file.display());
                    activity.status = "error".into();
                    activity.error = Some(problem.clone());
                    if first {
                        job.push(activity).map_err(error)?;
                        notify(&publish, job);
                    }
                    serde_json::json!({
                        "status":"error","outcome":"parent_is_file","changed":false,
                        "path":path,"blockingFile":file,"repeatSkipped":!first,"error":problem,
                        "nextTool":{"name":"list_files","arguments":{"path":containing_folder}},
                        "guidance":"Call list_files on the folder in nextTool. Choose a new path under a real directory. Do not retry this path or remove the file."
                    }).to_string()
                }
                (None, Some(Err(problem))) => {
                    let (outcome, guidance) = match &problem {
                        agent_tools::PrepareError::EditTargetNotFound { .. } => (
                            "edit_text_not_found",
                            EDIT_RECOVERY_GUIDANCE,
                        ),
                        agent_tools::PrepareError::EditTargetAmbiguous => (
                            "edit_text_ambiguous",
                            "No file was changed. Include enough surrounding text to select one occurrence, or use replace_all only when every occurrence must change.",
                        ),
                        agent_tools::PrepareError::Blocked(_) => ("blocked", ""),
                        agent_tools::PrepareError::Failed(_) => ("tool_failed", ""),
                    };
                    let status = if outcome == "blocked" { "blocked" } else { "error" };
                    activity.status = status.into();
                    activity.error = Some(problem.message().into());
                    job.push(activity).map_err(error)?;
                    notify(&publish, job);
                    let mut response = serde_json::json!({
                        "status":status,"outcome":outcome,"changed":false,
                        "path":call.arguments["path"],"error":problem.message(),"guidance":guidance,
                    });
                    if let Some(path) = request_path.as_ref() {
                        if let agent_tools::PrepareError::EditTargetNotFound { suggested_offset } = &problem {
                            let previous = file_reads.remove(path);
                            let offset = suggested_offset.or(previous.map(|(_, offset)| offset)).unwrap_or(1);
                            let recovery = edit_recovery.entry(path.clone()).or_insert_with(|| EditRecovery {
                                failed_anchors: HashSet::new(), offset, needs_read: true,
                            });
                            recovery.offset = offset;
                            recovery.needs_read = true;
                            if let Some(anchor) = rejected_anchor { recovery.failed_anchors.insert(anchor); }
                        }
                        if let Some((outcome, _)) = recovery_refusal {
                            response["outcome"] = outcome.into();
                            response["repeatSkipped"] = (outcome == "edit_repeat_skipped").into();
                            response["guidance"] = EDIT_RECOVERY_GUIDANCE.into();
                        }
                        if let Some(recovery) = edit_recovery.get(path)
                            .filter(|_| outcome == "edit_text_not_found" || recovery_refusal.is_some()) {
                            response["nextTool"] = serde_json::json!({
                                "name":"read_file",
                                "arguments":{"path":call.arguments["path"],"offset":recovery.offset,"limit":12}
                            });
                        }
                    }
                    response.to_string()
                }
                (None, Some(Ok(plan))) => {
                    activity.preview = plan.preview();
                    activity.preview.execution_input = execution_memory::input(&call);
                    preserve_request_source(&mut activity.preview, &call);
                    let file_key = activity.preview.path.as_deref().map(tool_path_key);
                    let observed = file_key.as_ref().and_then(|path| file_reads.get(path)).map(|(digest, _)| digest.as_str());
                    let fingerprint =
                        serde_json::to_string(plan.action()).map_err(|e| error(e.to_string()))?;
                    let unchanged = plan.unchanged_write();
                    let rewrite_needs_read = call.name == "write_file" && unchanged.is_none()
                        && file_key.as_ref().is_some_and(|path| {
                            saved_files.contains(path) || edit_recovery.contains_key(path)
                        })
                        && !plan.matches_current_read(observed);
                    let needs_read = rewrite_needs_read
                        || (call.name == "edit_file" && !plan.matches_current_read(observed));
                    let repeat_skipped = file_key.as_ref()
                        .filter(|_| needs_read || unchanged.as_ref().is_some_and(Result::is_ok))
                        .is_some_and(|path| !file_write_feedback.insert(path.clone()));
                    if needs_read {
                        let problem = "Read the current file before changing it again. Use edit_file for a targeted change.";
                        activity.status = "error".into();
                        activity.preview.diff = None;
                        preserve_request_source(&mut activity.preview, &call);
                        activity.error = Some(problem.into());
                        job.push(activity).map_err(error)?;
                        notify(&publish, job);
                        serde_json::json!({
                            "status":"error","outcome":"read_required","changed":false,
                            "repeatSkipped":repeat_skipped,"path":call.arguments["path"],"error":problem,
                            "guidance":if repeat_skipped {
                                "The repeat was skipped. Continue the remaining work on other files, or call read_file on this path first if a different change is still needed."
                            } else {
                                "If a change is still needed, call read_file on this path, then edit_file with the exact current text."
                            },
                        }).to_string()
                    } else if let Some(check) = unchanged {
                        let result = match check {
                            Ok(()) => {
                                if let Some(path) = &file_key {
                                    saved_files.insert(path.clone());
                                }
                                activity.status = "succeeded".into();
                                activity.output = agent_tools::FILE_ALREADY_CURRENT.into();
                                serde_json::json!({
                                    "status":"succeeded","outcome":"unchanged","changed":false,
                                    "path":activity.preview.path,"output":activity.output,"repeatSkipped":repeat_skipped,
                                    "guidance":if repeat_skipped {
                                        "The file already matches. The repeat was skipped. Continue to the next unfinished step on another file or run verification. If nothing remains, report the result."
                                    } else {
                                        "This file already has the requested content. Continue to the next unfinished step. Do not re-read or edit this file again for the same change."
                                    },
                                })
                            }
                            Err(problem) => {
                                activity.status = "error".into();
                                activity.error = Some(problem.clone());
                                serde_json::json!({"status":"error","changed":false,"error":problem})
                            }
                        };
                        job.push(activity).map_err(error)?;
                        notify(&publish, job);
                        result.to_string()
                    } else if denied.contains(&fingerprint) {
                        activity.status = "denied".into();
                        activity.error =
                            Some("This operation was already rejected in this turn.".into());
                        job.push(activity).map_err(error)?;
                        notify(&publish, job);
                        serde_json::json!({"status":"denied","error":"Do not repeat this rejected operation without a new user request."}).to_string()
                    } else {
                        let preview = gate
                            .prepare(store, owner, session, plan.action().clone())
                            .map_err(error)?;
                        activity.status = match preview.decision {
                            Decision::Allow => "running",
                            Decision::ApprovalRequired => "pending",
                            Decision::Deny => "blocked",
                        }
                        .into();
                        if preview.decision == Decision::Deny {
                            activity.error = Some(preview.reason.clone());
                        }
                        job.push(activity).map_err(error)?;
                        let answer = if preview.decision == Decision::ApprovalRequired {
                            let ticket = preview
                                .request_id
                                .as_deref()
                                .ok_or_else(|| error("Missing approval ticket"))?;
                            let wait = job.wait_for_approval(&id, ticket).map_err(error)?;
                            notify(&publish, job);
                            wait.await
                                .unwrap_or_else(|_| Err("Approval cancelled".into()))
                        } else {
                            notify(&publish, job);
                            Ok(preview.decision == Decision::Allow)
                        };
                        require_active(job, gate, store, &policy_key)?;
                        match answer {
                            Ok(true) => {
                                model.require_current_session()?;
                                let ticket = preview
                                    .request_id
                                    .as_deref()
                                    .ok_or_else(|| error("Missing permission ticket"))?;
                                match gate.consume(store, owner, ticket) {
                                    Err(problem) => {
                                        job.update(&id, "error", None, Some(problem.clone()), None);
                                        notify(&publish, job);
                                        serde_json::json!({"status":"error","error":problem})
                                            .to_string()
                                    }
                                    Ok(permit) => {
                                        job.update(&id, "running", None, None, None);
                                        notify(&publish, job);
                                        let cancel = job.cancelled.clone();
                                        let progress_job = job.clone();
                                        let progress_id = id.clone();
                                        let stream = publish.clone();
                                        let changed_folder = match plan.action() {
                                            Action::Write { path, .. }
                                            | Action::Delete { path }
                                            | Action::CreateDirectory { path }
                                            | Action::Copy { destination: path, .. } => {
                                                policy_key.project_id.clone().map(|project_id| {
                                                    let parent = std::path::Path::new(path)
                                                        .parent()
                                                        .unwrap_or(std::path::Path::new(""));
                                                    AgentUpdate::WorkspaceChanged {
                                                        project_id,
                                                        relative_parent: parent
                                                            .components()
                                                            .filter_map(|part| match part {
                                                                std::path::Component::Normal(
                                                                    name,
                                                                ) => name.to_str(),
                                                                _ => None,
                                                            })
                                                            .collect::<Vec<_>>()
                                                            .join("/"),
                                                    }
                                                })
                                            }
                                            _ => None,
                                        };
                                        let record_deletion = runtime.record_deletion();
                                        let undo_policy = policy_key.clone();
                                        let (result, failed_output, read_digest) = tokio::task::spawn_blocking(move || {
                                            let _execution =
                                                progress_job.execution.lock().map_err(|_| {
                                                    "Agent execution is busy".to_string()
                                                })?;
                                            let mut live_output = String::new();
                                            let mut read_digest = None;
                                            let result = agent_tools::execute_with_undo(
                                                plan,
                                                permit,
                                                cancel,
                                                |output| {
                                                    live_output.push_str(output);
                                                    progress_job.update(
                                                        &progress_id,
                                                        "running",
                                                        Some(&live_output),
                                                        None,
                                                        None,
                                                    );
                                                    notify(&stream, &progress_job);
                                                },
                                                |file| {
                                                    if let Some(AgentUpdate::WorkspaceChanged {
                                                        relative_parent,
                                                        ..
                                                    }) = &changed_folder
                                                    {
                                                        record_deletion(UndoDeletion {
                                                            session: progress_job
                                                                .session_id
                                                                .clone(),
                                                            activity: progress_id.clone(),
                                                            policy: undo_policy,
                                                            relative_parent: relative_parent
                                                                .clone(),
                                                            file,
                                                        });
                                                    }
                                                },
                                                |source| {
                                                    read_digest = Some(agent_tools::digest(source.as_bytes()));
                                                },
                                                |_| {},
                                                |step| {
                                                    if progress_job.record_code_step(&progress_id, step) {
                                                        notify(&stream, &progress_job);
                                                    }
                                                },
                                            );
                                            match &result {
                                                Ok(result) => progress_job.update(
                                                    &progress_id,
                                                    if result
                                                        .exit_code
                                                        .is_some_and(|code| code != 0)
                                                    {
                                                        "error"
                                                    } else {
                                                        "succeeded"
                                                    },
                                                    Some(&result.output),
                                                    None,
                                                    result.exit_code,
                                                ),
                                                Err(problem) => progress_job.update(
                                                    &progress_id,
                                                    if progress_job
                                                        .cancelled
                                                        .load(Ordering::Acquire)
                                                    {
                                                        "cancelled"
                                                    } else {
                                                        "error"
                                                    },
                                                    None,
                                                    Some(problem.clone()),
                                                    None,
                                                ),
                                            }
                                            if result.is_ok() {
                                                if let Some(change) = changed_folder {
                                                    stream(change);
                                                }
                                            }
                                            notify(&stream, &progress_job);
                                            let failed_output = result.is_err().then_some(live_output);
                                            Ok::<_, String>((result, failed_output, read_digest))
                                        })
                                        .await
                                        .map_err(error)?
                                        .map_err(error)?;
                                        require_active(job, gate, store, &policy_key)?;
                                        if let Some(path) = file_key {
                                            if let Some(digest) = read_digest.filter(|_| result.is_ok()) {
                                                if file_reads.get(&path).is_none_or(|(previous, _)| previous != &digest) {
                                                    file_write_feedback.remove(&path);
                                                }
                                                let offset = call.arguments["offset"].as_u64().unwrap_or(1) as usize;
                                                file_reads.insert(path.clone(), (digest, offset));
                                                if let Some(recovery) = edit_recovery.get_mut(&path).filter(|_| {
                                                    result.as_ref().is_ok_and(|read| {
                                                        read.output.split_once('\t').is_some_and(|(line, _)| line.parse::<usize>().is_ok())
                                                    })
                                                }) {
                                                    recovery.needs_read = false;
                                                }
                                            } else if matches!(call.name.as_str(), "edit_file" | "write_file" | "delete_file" | "copy_file") {
                                                file_reads.remove(&path);
                                                if result.is_ok() {
                                                    file_write_feedback.remove(&path);
                                                    edit_recovery.remove(&path);
                                                    if call.name == "delete_file" {
                                                        saved_files.remove(&path);
                                                    } else {
                                                        saved_files.insert(path);
                                                    }
                                                }
                                            }
                                        }
                                        match result {
                                            Ok(result) if call.name == "edit_file" => serde_json::json!({
                                                "status":"succeeded","changed":true,"verified":true,
                                                "path":call.arguments["path"],"output":result.output,
                                            }).to_string(),
                                            Ok(result) if call.name == "code_mode" => {
                                                let failed = result.exit_code.is_some_and(|code| code != 0);
                                                let mut response = serde_json::json!({
                                                    "status": if failed { "error" } else { "succeeded" },
                                                    "output": result.output,
                                                    "exitCode": result.exit_code,
                                                    "projectFilesChanged": false,
                                                });
                                                if !failed && response["output"].as_str().is_some_and(|output| output.trim().is_empty()) {
                                                    last_empty_script = Some(call.arguments.clone());
                                                    response["guidance"] = EMPTY_BOX_GUIDANCE.into();
                                                }
                                                response.to_string()
                                            }
                                            Ok(result)=>serde_json::json!({"status":if result.exit_code.is_some_and(|code|code!=0){"error"}else{"succeeded"},"output":result.output,"exitCode":result.exit_code}).to_string(),
                                            Err(problem)=>serde_json::json!({"status":"error","error":problem,"output":failed_output.unwrap_or_default()}).to_string(),
                                        }
                                    }
                                }
                            }
                            Ok(false) => {
                                denied.insert(fingerprint);
                                let status = if preview.decision == Decision::Deny {
                                    "blocked"
                                } else {
                                    "denied"
                                };
                                job.update(&id, status, None, None, None);
                                notify(&publish, job);
                                serde_json::json!({"status":status,"error":"The operation was not permitted. No changes or command execution were performed."}).to_string()
                            }
                            Err(problem) => {
                                job.update(&id, "error", None, Some(problem.clone()), None);
                                notify(&publish, job);
                                serde_json::json!({"status":"error","error":problem}).to_string()
                            }
                        }
                    }
                }
                (None, None) => unreachable!("an unchecked target requires a tool plan"),
            };
            if code_mode && call.name == "code_mode" {
                let mut result: serde_json::Value = serde_json::from_str(&outcome).map_err(error)?;
                let failed = result["status"] == "error";
                if result["status"] == "succeeded" {
                    corrected_code_once = false;
                }
                let syntax_fix = failed && !corrected_code_once && result["output"].as_str()
                    .is_some_and(|output| output.contains("Python syntax error on line"));
                if syntax_fix {
                    corrected_code_once = true;
                } else if failed {
                    let activity_id = code_mode_fallback(job, &publish, &mut turns, &mut code_mode,
                        "The Code Mode script failed. Continuing with standard tools.")?;
                    result["fallbackMode"] = "standard".into();
                    catalog.reset_mode();
                    prompt_documents.push(prompt.fallback(&activity_id));
                    turns[0].content = prompt.instruction();
                    turns[0].content.push_str(execution_memory::GUIDE);
                    if history_store {
                        turns[0].content.push_str(history_memory::GUIDE);
                    }
                    publish(AgentUpdate::PromptDocuments(prompt_documents.clone()));
                    outcome = result.to_string();
                }
            }
            let call = if let Some(requested) = deferred {
                let result: serde_json::Value = serde_json::from_str(&outcome).map_err(error)?;
                if result["status"] == "succeeded" {
                    calls.push_front(requested);
                    continue;
                }
                outcome = serde_json::json!({
                    "status":result["status"],
                    "parent":call.arguments["path"],
                    "error":"The parent directory was not created. The requested child was not attempted. Respect any denial.",
                    "parentResult":result,
                }).to_string();
                requested
            } else {
                call
            };
            turns.push(ModelTurn {
                role: "tool".into(), content: outcome, tool_call_id: Some(call.id),
                tool_name: Some(call.name), ..Default::default()
            });
        }
        // Close the model's tool batch with an explicit result for each unexecuted call.
        for call in skipped_calls {
            turns.push(ModelTurn {
                role: "tool".into(),
                content: serde_json::json!({
                    "status": "not_run",
                    "outcome": "tool_call_limit",
                    "changed": false,
                    "guidance": "The configured tool call limit was reached."
                }).to_string(),
                tool_call_id: Some(call.id),
                tool_name: Some(call.name),
                ..Default::default()
            });
        }
    }
}
