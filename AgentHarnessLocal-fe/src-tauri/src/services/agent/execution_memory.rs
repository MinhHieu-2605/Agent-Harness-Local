// The turn journal records tool results and explicit, user-visible work notes.
use crate::services::agent_types::{AgentActivity, ExecutionOrder, ToolCall};
use chrono::{DateTime, SecondsFormat, Utc};
use serde::Deserialize;
use serde_json::{json, Map, Value};
use std::borrow::Cow;

pub(crate) const READ: &str = "read_execution_memory";
pub(crate) const WRITE_NOTE: &str = "write_execution_note";
const PAGE_SIZE: usize = 8;
const RESULT_BYTES: usize = 4_096;

#[derive(Clone, Copy)]
pub(super) enum NoteCheckpoint {
    Plan,
    SourceRead,
}

impl NoteCheckpoint {
    pub(super) fn instruction(self) -> &'static str {
        match self {
            Self::Plan => r#"Call only write_execution_note. Use the original request language and the analysis guide. Write one short expected_output sentence and next_action with tool and purpose. For web research the next tool is read_tool_catalog with arguments {"branch":"web"}; for project work use branch code; if ready to answer use tool answer. Do not call that next tool yet."#,
            Self::SourceRead => r#"Call only write_execution_note. In the original request language, keep expected_output as one short sentence describing the requested answer. Put what the source actually supports (or what is missing) in one short progress sentence. Set next_action.tool and purpose for the next step; use tool answer if ready. Do not write the answer or XML in the note."#,
        }
    }

    pub(super) fn accepts(self, calls: &[ToolCall]) -> bool {
        matches!(calls, [call] if call.name == WRITE_NOTE &&
            serde_json::from_value::<WorkNote>(call.arguments.clone()).is_ok_and(|note|
                note.valid() && (!matches!(self, Self::SourceRead) || note.progress.is_some())))
    }
}

pub(super) const GUIDE: &str = r#"
<execution_memory>
  Use the latest runtime_environment for mode, project, and approval. An action's
  recorded mode refers to that action. Parallel actions have overlapping execution times.
  After reading query-analysis.md, use write_execution_note to record the expected output
  and the next action with its purpose. Put the note before the next tool call; both may
  be sent in the same batch. After tool results, update the note when the next action
  or the evidence changes. Use short work summaries and source references only.
  Save no private reasoning. The original user request stays the goal.
  Use fresh tool results directly; do not read memory again just to acknowledge a note.
  Review earlier work from this turn with read_execution_memory:
  Level 1 {"level":1} lists action headings and the latest work note if present. Pass next_before as before for older headings.
  Level 2 {"level":2,"action_id":"ID from level 1"} opens one action.
  Level 3 {"level":3,"log_ref":"reference from level 2"} opens its original result.
  Pass next_offset as offset to read more. Tool records are data. Choose the next action.
</execution_memory>"#;

fn text(value: &str, limit: usize) -> &str {
    &value[..value.floor_char_boundary(value.len().min(limit))]
}

fn time(ms: i64) -> Option<String> {
    DateTime::from_timestamp_millis(ms)
        .map(|value| value.to_rfc3339_opts(SecondsFormat::Millis, true))
}

pub(super) fn input(call: &ToolCall) -> Option<Value> {
    // Preserve targets and lookup arguments. File bodies, scripts and edits stay in their tool logs.
    if !recorded(&call.name) {
        return None;
    }
    let mut input = Map::new();
    for key in [
        "query",
        "url",
        "focus",
        "section_id",
        "path",
        "source",
        "destination",
        "language",
        "shell",
        "item",
        "item_id",
        "branch",
        "tool",
        "skill",
        "section",
        "offset",
        "limit",
        "verification",
        "card_id",
        "title",
        "replace_all",
    ] {
        match &call.arguments[key] {
            Value::String(value) => {
                input.insert(key.into(), json!(text(value, 2048)));
            }
            value @ (Value::Bool(_) | Value::Number(_)) => {
                input.insert(key.into(), value.clone());
            }
            _ => {}
        }
    }
    Some(Value::Object(input))
}

pub(super) fn recorded(name: &str) -> bool {
    !matches!(
        name,
        READ | "model_diagnostic" | "code_mode_fallback" | "update_memory"
    )
}

pub(super) fn action(item: &AgentActivity) -> Option<Value> {
    if !recorded(&item.preview.name)
        || matches!(item.status.as_str(), "pending" | "running")
        || item.preview.name == WRITE_NOTE && item.status == "already_recorded"
    {
        return None;
    }
    let finished = time(item.preview.finished_at?)?;
    let source = item.preview.web_source.as_ref();
    let trace = item
        .preview
        .web_trace
        .as_ref()
        .and_then(|trace| trace.result.as_ref());
    let value = trace.and_then(|log| serde_json::from_str::<Value>(&log.text).ok());
    let mut result = json!({});
    if item.preview.name == WRITE_NOTE && item.status == "succeeded" {
        if let Ok(output) = serde_json::from_str::<Value>(&item.output) {
            result = json!({"note": output["note"]});
        }
    } else if item.preview.name == "web_search" {
        let mut urls = value.as_ref().and_then(|raw| raw["results"].as_array())
            .into_iter().flatten().filter_map(|row| {
                let url = crate::services::web_research::browser_page_url(row["url"].as_str()?)?;
                Some(json!({"url":text(url.as_str(), 2048), "title":text(row["title"].as_str().unwrap_or_default(), 160)}))
            }).take(5).collect::<Vec<_>>();
        if urls.is_empty() {
            if let Some(source) = source {
                urls.push(json!({"url":source.url,"title":source.title}));
            }
        }
        for (index, row) in urls.iter_mut().enumerate() {
            row["id"] = json!(format!("{}:S{}", item.id, index + 1));
        }
        result["sources"] = json!(urls);
    } else if let Some(source) = source {
        result = json!({"url":source.url, "title":source.title,
            "content_available":item.preview.web_excerpt.as_ref().is_some_and(|excerpt| !excerpt.text.is_empty())});
    }
    if let Some(value) = &value {
        for key in ["code", "httpStatus", "sectionId"] {
            if let Some(v @ (Value::String(_) | Value::Number(_))) = value.get(key) {
                result[key] = v.clone();
            }
        }
    }
    if let Some(error) = &item.error {
        result["error"] = json!(text(error, 320));
    }
    if let Some(exit) = item.exit_code {
        result["exit_code"] = json!(exit);
    }
    if !item.output.is_empty() && item.preview.web_trace.is_none() {
        if let Some(path) = &item.preview.path {
            result["path"] = json!(path);
        }
        if !matches!(
            item.preview.name.as_str(),
            "read_prompt_document"
                | "read_tool_catalog"
                | "read_tool_guide"
                | "read_skill"
                | "check_environment"
                | WRITE_NOTE
        ) {
            result["output_preview"] = json!(text(&item.output, 300));
        }
    }
    let mut action = json!({
        "id":item.id, "tool":item.preview.name,
        "input":item.preview.execution_input.as_ref().cloned().unwrap_or_else(||json!({})),
        "finished_at":finished, "status":item.status, "result":result, "log_ref":item.id
    });
    if let Some(code_mode) = item.preview.execution_code_mode {
        action["mode"] = json!(if code_mode { "code" } else { "standard" });
    }
    if let Some(start) = item.preview.started_at.and_then(time) {
        action["started_at"] = json!(start);
    }
    if let Some(batch) = &item.preview.execution_batch_id {
        action["batch_id"] = json!(batch);
    }
    let order = item.preview.execution_order.or_else(|| {
        item.preview
            .execution_code_mode
            .filter(|_| item.preview.execution_batch_id.is_none())
            .map(|_| {
                if matches!(
                    item.status.as_str(),
                    "blocked" | "denied" | "skipped" | "not_run"
                ) || item.status == "cancelled" && item.preview.started_at.is_none()
                {
                    ExecutionOrder::Skipped
                } else {
                    ExecutionOrder::Sequential
                }
            })
    });
    if let Some(order) = order {
        action["execution"] = json!(order);
    }
    Some(action)
}

pub(super) struct TurnMemory {
    session_id: String,
    turn_id: String,
    user_request: String,
    started_at: String,
    previous: Vec<AgentActivity>,
}

impl TurnMemory {
    pub(super) fn new(
        session: &str,
        request: &str,
        question: &str,
        turn: Option<(&str, Option<&str>)>,
        stored: Option<&Value>,
    ) -> Self {
        let rows = stored
            .and_then(|value| value["messages"].as_array())
            .map(Vec::as_slice)
            .unwrap_or_default();
        let record_index = turn.and_then(|(id, _)| {
            rows.iter()
                .position(|row| row["id"] == id && row["role"] == "user")
        });
        let record = record_index.map(|index| &rows[index]);
        let previous = record_index
            .zip(turn.and_then(|(_, resume)| resume))
            .and_then(|(index, resume)| {
                let after = &rows[index + 1..];
                let end = after
                    .iter()
                    .take_while(|row| row["role"] == "assistant" && row["interrupted"] == true)
                    .position(|row| row["id"] == resume)?;
                Some(
                    after[..=end]
                        .iter()
                        .flat_map(|row| row["activities"].as_array().into_iter().flatten())
                        .filter_map(|item| {
                            serde_json::from_value::<AgentActivity>(item.clone()).ok()
                        })
                        .filter(|item| item.session_id == session)
                        .collect(),
                )
            })
            .unwrap_or_default();
        Self {
            session_id: session.into(),
            turn_id: turn.map_or(request, |(id, _)| id).into(),
            user_request: text(
                record
                    .and_then(|row| row["content"].as_str())
                    .unwrap_or(question),
                2048,
            )
            .into(),
            started_at: record
                .and_then(|row| row["createdAt"].as_i64())
                .and_then(time)
                .unwrap_or_else(|| Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true)),
            previous,
        }
    }

    fn latest_note(&self, current: &[AgentActivity]) -> Option<Value> {
        self.previous.iter().chain(current).rev()
            .find(|item| item.preview.name == WRITE_NOTE && item.status == "succeeded")
            .and_then(|item| serde_json::from_str::<Value>(&item.output).ok())
            .and_then(|mut output| output.get_mut("note").map(Value::take))
    }

    pub(super) fn write_note(&self, args: &Value, current: &[AgentActivity]) -> Value {
        let Ok(note) = serde_json::from_value::<WorkNote>(args.clone()) else {
            return failure(NOTE_ARGUMENTS);
        };
        if !note.valid() {
            return failure(NOTE_ARGUMENTS);
        }
        let status = if self.latest_note(current).as_ref() == Some(args) {
            "already_recorded"
        } else {
            "succeeded"
        };
        json!({"status":status, "note":args})
    }

    pub(super) fn read(&self, args: &Value, current: &[AgentActivity]) -> Value {
        let Ok(args) = serde_json::from_value::<Args>(args.clone()) else {
            return failure(READ_ARGUMENTS);
        };
        if !args.valid() {
            return failure(READ_ARGUMENTS);
        }
        let items = self.previous.iter().chain(current).filter(|item| {
            item.preview.execution_action.is_some()
                || (recorded(&item.preview.name)
                    && !matches!(item.status.as_str(), "pending" | "running"))
        });
        if let Some(id) = args.action_id {
            let Some(detail) = items.filter(|item| item.id == id).last().and_then(entry) else {
                return failure("Use an action_id from level 1 of this turn's execution memory.");
            };
            return json!({"status":"succeeded","level":2,"action":detail.as_ref()});
        }
        if let Some(reference) = args.log_ref {
            let Some(item) = items.filter(|item| item.id == reference).last() else {
                return failure("Use a log_ref from this turn's execution memory.");
            };
            let web_result = item
                .preview
                .web_trace
                .as_ref()
                .and_then(|trace| trace.result.as_ref());
            let output = web_result.map_or(item.output.as_str(), |result| result.text.as_str());
            let start =
                output.ceil_char_boundary(args.offset.unwrap_or_default().min(output.len()));
            let end =
                output.floor_char_boundary(start.saturating_add(RESULT_BYTES).min(output.len()));
            let mut result = json!({"status":"succeeded","log_ref":item.id,
                "result":&output[start..end], "error":item.error.as_deref().map(|e|text(e, 512)),
                "next_offset": (end < output.len()).then_some(end),
                "truncated_at_source":web_result.is_some_and(|result| result.truncated)});
            if args.level == Some(3) {
                result["level"] = json!(3);
            }
            return result;
        }
        let actions = items.filter_map(entry).collect::<Vec<_>>();
        let end = args.before.unwrap_or(actions.len()).min(actions.len());
        let start = end.saturating_sub(PAGE_SIZE);
        let page = &actions[start..end];
        let mut memory = json!({
            "schema_version":1,"session_id":self.session_id,"turn_id":self.turn_id,
            "user_request":self.user_request,"started_at":self.started_at,"status":"running",
            "next_before": (start > 0).then_some(start)
        });
        if args.level == Some(1) {
            if let Some(note) = self.latest_note(current) {
                memory["latest_note"] = note;
            }
            memory["headings"] = json!(page.iter().map(|item| heading(item)).collect::<Vec<_>>());
            return json!({"status":"succeeded","level":1,"memory":memory});
        }
        memory["actions"] = json!(page);
        json!({"status":"succeeded","memory":memory})
    }
}

fn entry(item: &AgentActivity) -> Option<Cow<'_, Value>> {
    item.preview
        .execution_action
        .as_ref()
        .map(Cow::Borrowed)
        .or_else(|| action(item).map(Cow::Owned))
}

fn heading(action: &Value) -> Value {
    let mut fields = Map::new();
    fields.insert("action_id".into(), action["id"].clone());
    for key in [
        "tool",
        "status",
        "mode",
        "execution",
        "batch_id",
        "started_at",
        "finished_at",
    ] {
        if let Some(value) = action.get(key) {
            fields.insert(key.into(), value.clone());
        }
    }
    if let Some(next) = action["result"]["note"]["next_action"]["tool"].as_str() {
        fields.insert("target".into(), json!(next));
    }
    if let Some(target) = ["path", "url", "query", "item", "tool", "branch"]
        .iter()
        .find_map(|name| action["input"][*name].as_str())
    {
        fields.insert("target".into(), json!(text(target, 120)));
    }
    Value::Object(fields)
}

const NOTE_ARGUMENTS: &str = "Provide a short expected_output, optional progress, and next_action with tool, purpose, and optional arguments (JSON object).";

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct WorkNote {
    expected_output: String,
    progress: Option<String>,
    next_action: NextAction,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct NextAction {
    tool: String,
    purpose: String,
    arguments: Option<Map<String, Value>>,
}

impl WorkNote {
    fn valid(&self) -> bool {
        fn short(text: &str, max: usize) -> bool {
            !text.trim().is_empty() && text.chars().count() <= max
        }
        short(&self.expected_output, 512)
            && self.progress.as_ref().is_none_or(|progress| short(progress, 512))
            && short(&self.next_action.tool, 80)
            && self.next_action.tool != WRITE_NOTE
            && short(&self.next_action.purpose, 384)
            && self.next_action.arguments.as_ref().is_none_or(|args| {
                serde_json::to_vec(args).is_ok_and(|bytes| bytes.len() <= 1024)
            })
    }
}

const READ_ARGUMENTS: &str = "Use level 1 with optional before, level 2 with action_id, or level 3 with log_ref and optional offset.";

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Args {
    level: Option<u8>,
    before: Option<usize>,
    action_id: Option<String>,
    log_ref: Option<String>,
    offset: Option<usize>,
}
impl Args {
    fn valid(&self) -> bool {
        match (
            self.level,
            self.before,
            &self.action_id,
            &self.log_ref,
            self.offset,
        ) {
            (Some(1), _, None, None, None) | (None, _, None, None, None | Some(0)) => true,
            (Some(2), None, Some(id), None, None) | (Some(3) | None, None, None, Some(id), _) => {
                !id.is_empty() && id.len() <= 128
            }
            _ => false,
        }
    }
}

fn failure(message: &str) -> Value {
    json!({"status":"error","correction":message})
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::services::agent_types::ToolPreview;

    fn completed(id: &str) -> AgentActivity {
        AgentActivity {
            id: id.into(),
            tool_call_id: id.into(),
            session_id: "session".into(),
            request_id: "request".into(),
            status: "succeeded".into(),
            preview: ToolPreview {
                name: "read_file".into(),
                finished_at: Some(1797750861000),
                ..Default::default()
            },
            output: "đọc".repeat(2_000),
            error: None,
            exit_code: None,
        }
    }

    #[test]
    fn journal_reads_prior_actions_only_when_resuming_the_same_turn() {
        let earlier = completed("earlier");
        let resumed = completed("resumed");
        let stored = json!({"messages":[
            {"id":"u0","role":"user","content":"Old question"},
            {"id":"a0","role":"assistant","interrupted":true,"activities":[earlier]},
            {"id":"u1","role":"user","content":"Current question","createdAt":1797750860000_i64},
            {"id":"a1","role":"assistant","interrupted":true,"activities":[resumed]}
        ]});
        let turn = TurnMemory::new(
            "session",
            "request",
            "",
            Some(("u1", Some("a1"))),
            Some(&stored),
        );
        let memory = turn.read(&json!({}), &[])["memory"].clone();
        assert_eq!(memory["turn_id"], "u1");
        assert_eq!(memory["user_request"], "Current question");
        assert_eq!(memory["actions"].as_array().unwrap().len(), 1);
        assert_eq!(memory["actions"][0]["log_ref"], "resumed");
        assert_eq!(
            turn.read(&json!({"log_ref":"earlier"}), &[])["status"],
            "error"
        );

        for resume in [None, Some("a0")] {
            let fresh = TurnMemory::new(
                "session",
                "request",
                "",
                Some(("u1", resume)),
                Some(&stored),
            );
            assert_eq!(fresh.read(&json!({}), &[])["memory"]["actions"], json!([]));
        }
    }

    #[test]
    fn journal_opens_headings_one_action_and_raw_result_by_level() {
        let turn = TurnMemory::new("session", "request", "Inspect files", None, None);
        let mut read = completed("read");
        read.preview.execution_input = Some(json!({"path":"src/main.rs"}));
        read.preview.execution_code_mode = Some(true);
        let mut after_fallback = completed("next");
        after_fallback.preview.execution_code_mode = Some(false);
        let activities = [read, after_fallback];

        let list = turn.read(&json!({"level":1}), &activities);
        assert_eq!(list["level"], 1);
        assert_eq!(list["memory"]["headings"][0]["action_id"], "read");
        assert_eq!(list["memory"]["headings"][0]["target"], "src/main.rs");
        assert_eq!(list["memory"]["headings"][0]["mode"], "code");
        assert_eq!(list["memory"]["headings"][1]["mode"], "standard");
        let headings = &list["memory"]["headings"];
        assert!(headings
            .as_array()
            .unwrap()
            .iter()
            .all(|entry| entry.get("input").is_none() && entry.get("result").is_none()));
        assert!(list["memory"].get("actions").is_none());

        let detail = turn.read(&json!({"level":2,"action_id":"read"}), &activities);
        assert_eq!(detail["level"], 2);
        assert_eq!(detail["action"]["input"]["path"], "src/main.rs");
        assert_eq!(detail["action"]["mode"], "code");
        assert_eq!(detail["action"]["log_ref"], "read");
        assert!(detail.get("actions").is_none());

        let raw = turn.read(
            &json!({"level":3,"log_ref":detail["action"]["log_ref"]}),
            &activities,
        );
        assert_eq!(raw["level"], 3);
        let end = raw["next_offset"].as_u64().unwrap() as usize;
        assert_eq!(raw["result"], &activities[0].output[..end]);

        for args in [
            json!({"level":0}),
            json!({"level":1,"log_ref":"read"}),
            json!({"level":2,"action_id":"different-turn"}),
            json!({"level":2,"action_id":"read","before":1}),
            json!({"level":3}),
        ] {
            assert_eq!(turn.read(&args, &activities)["status"], "error");
        }
    }

    #[test]
    fn journal_pages_actions_and_returns_utf8_log_chunks() {
        let turn = TurnMemory::new("session", "request", "Check files", None, None);
        let mut actions: Vec<_> = (0..10).map(|index| completed(&index.to_string())).collect();
        actions.push(AgentActivity {
            status: "running".into(),
            ..completed("unfinished")
        });

        let page = turn.read(&json!({}), &actions);
        assert_eq!(page["memory"]["actions"].as_array().unwrap().len(), 8);
        assert_eq!(page["memory"]["actions"][0]["id"], "2");
        let first = turn.read(&json!({"before":page["memory"]["next_before"]}), &actions);
        assert_eq!(first["memory"]["actions"].as_array().unwrap().len(), 2);
        assert_eq!(first["memory"]["actions"][0]["id"], "0");

        let mut combined = String::new();
        let mut offset = 0;
        loop {
            let log = turn.read(&json!({"log_ref":"0","offset":offset}), &actions);
            combined.push_str(log["result"].as_str().unwrap());
            let Some(next) = log["next_offset"].as_u64() else {
                break;
            };
            offset = next;
        }
        assert_eq!(combined, actions[0].output);
        assert_eq!(
            turn.read(&json!({"log_ref":"unfinished"}), &actions)["status"],
            "error"
        );
    }
}
