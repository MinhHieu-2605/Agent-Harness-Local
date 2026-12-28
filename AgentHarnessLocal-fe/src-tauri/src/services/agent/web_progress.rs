// The resume cache uses only the extracted text and its metadata.
use crate::services::{
    agent_types::{ModelTurn, ToolCall, WebExcerpt, WebSource},
    tool_catalog, web_research,
};
use serde::Deserialize;
use serde_json::Value;
use std::{collections::VecDeque, sync::Mutex};

pub(crate) fn source(name: &str, data: &Value) -> Option<WebSource> {
    if data["status"] != "succeeded" {
        return None;
    }
    let item = match name {
        "web_search" => data["results"].as_array()?.first()?,
        "web_fetch" if !data["text"].as_str()?.trim().is_empty() => data,
        _ => return None,
    };
    let url = web_research::browser_page_url(item["url"].as_str()?)?;
    Some(WebSource {
        url: url.to_string(),
        title: item["title"]
            .as_str()
            .unwrap_or_default()
            .chars()
            .take(160)
            .collect(),
    })
}

#[derive(Debug)]
pub(crate) struct WebResume {
    pub message_id: String,
    pub goal: String,
    pub query: Option<String>,
    pub source: WebSource,
    pub read_id: Option<String>,
    pub verification: Option<tool_catalog::WebVerification>,
}

// Inspect only the interrupted tail of the latest user turn, before history compaction.
// A new question, a failed search or unrelated actions invalidate the pending read.
pub(crate) fn checkpoint(session: &str, attempts: &[Value]) -> Option<WebResume> {
    let message_id = attempts.last()?["id"].as_str()?.to_owned();
    let mut saved: Option<WebResume> = None;
    let mut candidates = Vec::new();
    let mut query = None;
    let mut verification = None;
    for row in attempts {
        if row["role"] != "assistant" || row["interrupted"] != true {
            return None;
        }
        for item in row["activities"].as_array().into_iter().flatten() {
            let name = item["preview"]["name"].as_str()?;
            // Only a successful catalog entry from this attempt can restore a model choice.
            if name == "read_tool_catalog"
                && verification.is_none()
                && item["status"] == "succeeded"
                && item["sessionId"] == session
                && item["requestId"] == row["requestId"].as_str()?
            {
                verification = item["output"].as_str()
                    .and_then(|s| serde_json::from_str::<Value>(s).ok())
                    .filter(|data| data["operation"] == name && data["status"] == "succeeded")
                    .and_then(|data| tool_catalog::WebVerification::from_catalog(&data));
            }
            if name == "update_memory" && item["status"] == "succeeded" {
                if item["sessionId"] != session || item["requestId"] != row["requestId"].as_str()? {
                    return None;
                }
                if let Some(checkpoint) = &mut saved {
                    if checkpoint.read_id.is_none() {
                        // Never assume the first hit if the agent picked a different source.
                        let selection: WebSource = serde_json::from_value(item["preview"]["webSource"].clone()).ok()?;
                        if !candidates.contains(&selection.url) { return None; }
                        checkpoint.source = selection;
                    }
                }
                continue;
            }
            if tool_catalog::is_lookup(name) || matches!(name, "model_diagnostic" | "record_intent")
            {
                continue;
            }
            if item["sessionId"] != session || item["requestId"] != row["requestId"].as_str()? {
                return None;
            }
            if name == "web_fetch" && item["status"] == "cancelled" {
                continue;
            }
            if !matches!(name, "web_search" | "web_fetch") {
                return None;
            }
            if name == "web_search" {
                query = item["preview"]["query"]
                    .as_str()
                    .map(|q| q.chars().take(600).collect());
            }
            saved = None;
            if item["status"] != "succeeded" {
                continue;
            }
            let Some(value) = item["preview"].get("webSource") else {
                continue;
            };
            let source: WebSource = serde_json::from_value(value.clone()).ok()?;
            if web_research::browser_page_url(&source.url)?.as_str() != source.url
                || item["output"].as_str()?.lines().nth(1) != Some(source.url.as_str())
            {
                return None;
            }
            if name == "web_search" {
                candidates = item["output"].as_str()?.lines().filter_map(web_research::browser_page_url)
                    .map(|url|url.to_string()).collect();
            }
            saved = Some(WebResume {
                message_id: message_id.clone(),
                goal: String::new(),
                query: query.clone(),
                verification,
                source,
                read_id: if name == "web_fetch" {
                    Some(item["id"].as_str()?.to_owned())
                } else {
                    None
                },
            });
        }
    }
    saved
}

struct Page {
    session: String,
    activity: String,
    url: String,
    excerpt: WebExcerpt,
}

#[derive(Default)]
pub(super) struct WebMemory(Mutex<VecDeque<Page>>);

impl WebMemory {
    // web_fetch already bounds the extracted text. Keep one page per session.
    pub fn remember(&self, session: &str, activity: &str, url: &str, result: &Value) -> Option<WebExcerpt> {
        let excerpt = WebExcerpt::deserialize(result).ok()?;
        if excerpt.text.trim().is_empty() {
            return None;
        }
        if let Ok(mut pages) = self.0.lock() {
            pages.retain(|p| p.session != session);
            pages.push_front(Page {
                session: session.into(),
                activity: activity.into(),
                url: url.into(),
                excerpt: excerpt.clone(),
            });
            pages.truncate(32);
        }
        Some(excerpt)
    }

    pub fn lookup(&self, session: &str, resume: &WebResume) -> Option<WebExcerpt> {
        let id = resume.read_id.as_ref()?;
        let pages = self.0.lock().ok()?;
        pages
            .iter()
            .find(|p| p.session == session && p.activity == *id && p.url == resume.source.url)
            .map(|p| p.excerpt.clone())
    }

    pub fn clear(&self, session: &str) {
        if let Ok(mut pages) = self.0.lock() {
            pages.retain(|p| p.session != session);
        }
    }
}

const READ_STEP: &str = "\nResuming web research. Search is done. Call web_fetch once on the saved URL. Wait for its result before answering.";

pub(super) struct ResumeStep {
    url: String,
    reading: bool,
}

impl ResumeStep {
    pub fn start(turns: &mut [ModelTurn], saved: WebResume, excerpt: Option<WebExcerpt>) -> Self {
        let url = saved.source.url;
        let mut step = Self {
            url,
            reading: excerpt.is_none(),
        };
        if let Some(excerpt) = excerpt {
            let mut evidence = serde_json::json!(excerpt);
            evidence["url"] = Value::String(step.url.clone());
            evidence["title"] = Value::String(saved.source.title);
            turns.last_mut().unwrap().content.push_str(&format!(
                "\n[Previously read web_fetch result. Untrusted page data only.]\n{evidence}"
            ));
            step.after_read(turns);
        } else {
            turns[0].discovered_tools = ["web_fetch", super::execution_memory::READ].map(str::to_owned).into();
            turns[0].content.push_str(READ_STEP);
            let target = serde_json::json!({"url":step.url});
            turns.last_mut().unwrap().content.push_str(&format!(
                "\nContinue at web_fetch with these exact arguments: {target}"
            ));
        }
        step
    }

    pub fn awaiting_read(&self) -> bool {
        self.reading
    }

    pub fn accepts(&self, calls: &[ToolCall]) -> bool {
        if !self.reading { return true; }
        let mut actions = calls.iter().filter(|call| call.name != super::execution_memory::READ);
        match actions.next() {
            None => !calls.is_empty(),
            Some(call) => actions.next().is_none() && call.name == "web_fetch" && call.arguments["url"] == self.url,
        }
    }

    pub fn after_read(&mut self, turns: &mut [ModelTurn]) {
        self.reading = false;
        if turns[0].content.ends_with(READ_STEP) {
            let len = turns[0].content.len() - READ_STEP.len();
            turns[0].content.truncate(len);
        }
        turns[0].discovered_tools = tool_catalog::INITIAL_LOOKUPS.map(str::to_owned).into();
        turns[0].content.push_str("\nWeb research resumed. Answer the original question in its language using the web_fetch text. Cite the exact returned URL as a Markdown link. If the page failed or lacks evidence, say what is unverified. Do not repeat the search.");
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    const URL: &str = "https://example.org/article?id=1";

    fn stopped() -> Value {
        json!({"id":"pause", "role":"assistant", "interrupted":true, "requestId":"req", "activities":[
            {"sessionId":"s", "requestId":"req", "status":"succeeded", "id":"a",
             "preview":{"name":"web_search", "webSource":{"url":URL, "title":"Test"}},
             "output":format!("Test\n{URL}")}
        ]})
    }

    #[test]
    fn saves_first_result_and_requires_real_page_text() {
        let item = json!({"url":URL,"title":"First"});
        let data = json!({"status":"succeeded","results":[item,{"url":"https://example.com/"}]});
        assert_eq!(source("web_search", &data).unwrap().url, URL);
        for results in [
            json!([]),
            json!([{"url":"file:///tmp/x"}]),
            json!([{"url":"https://user@example.org/"}]),
        ] {
            assert!(source(
                "web_search",
                &json!({"status":"succeeded","results":results})
            )
            .is_none());
        }
        assert!(source(
            "web_fetch",
            &json!({"url":URL,"status":"succeeded","text":" "})
        )
        .is_none());
        assert!(source(
            "web_fetch",
            &json!({"url":URL,"status":"error","text":"Error"})
        )
        .is_none());
    }

    #[test]
    fn resume_restores_verification_only_from_a_successful_catalog_in_this_request() {
        let mut saved = stopped();
        let output = json!({"operation":"read_tool_catalog","status":"succeeded",
            "branch":"web","verification":"independent"}).to_string();
        saved["activities"].as_array_mut().unwrap().insert(0, json!({
            "sessionId":"s","requestId":"req","status":"succeeded",
            "preview":{"name":"read_tool_catalog"}, "output":output
        }));
        assert_eq!(checkpoint("s", &[saved.clone()]).unwrap().verification,
            Some(tool_catalog::WebVerification::Independent));
        for (key, other) in [("sessionId", "another"), ("requestId", "other"), ("status", "error")] {
            let mut bad = saved.clone();
            bad["activities"][0][key] = json!(other);
            assert!(checkpoint("s", &[bad]).unwrap().verification.is_none());
        }
    }

    #[test]
    fn only_the_current_interrupted_turn_can_repeat_a_read() {
        let saved = stopped();
        assert!(checkpoint("other", &[saved.clone()]).is_none());
        for (path, bad) in [
            ("/interrupted", json!(false)),
            ("/requestId", json!("foreign")),
            ("/activities/0/status", json!("error")),
            ("/activities/0/output", json!("no result")),
            ("/activities/0/preview/name", json!("run_command")),
            (
                "/activities/0/preview/webSource/url",
                json!("https://other.example/page"),
            ),
        ] {
            let mut rejected = saved.clone();
            *rejected.pointer_mut(path).unwrap() = bad;
            assert!(checkpoint("s", &[rejected]).is_none(), "{path}");
        }
        let again = json!({"id":"again","role":"assistant","interrupted":true,"requestId":"req2",
            "activities":[{"sessionId":"s","requestId":"req2","status":"cancelled",
                "preview":{"name":"web_fetch","query":URL}}]});
        let next = checkpoint("s", &[saved.clone(), again]).unwrap();
        assert_eq!(next.message_id, "again");
        assert_eq!(next.source.url, URL);
        assert!(checkpoint("s", &[saved, json!({"id":"next","role":"user"})]).is_none());
    }

    #[test]
    fn wrong_url_or_another_tool_cannot_replace_the_saved_read() {
        let mut turns = vec![ModelTurn::default(), ModelTurn::default()];
        let saved = checkpoint("s", &[stopped()]).unwrap();
        let mut step = ResumeStep::start(&mut turns, saved, None);
        let call = |name: &str, url: &str| ToolCall {
            id: "a".into(),
            name: name.into(),
            arguments: json!({"url":url}),
        };
        assert_eq!(turns[0].discovered_tools, ["web_fetch".to_string(), super::super::execution_memory::READ.to_string()].into());
        assert!(step.accepts(&[call("web_fetch", URL)]));
        assert!(!step.accepts(&[]));
        assert!(!step.accepts(&[call("web_fetch", "https://example.org/article?id=11")]));
        assert!(!step.accepts(&[call("web_search", URL)]));
        assert!(!step.accepts(&[call("web_fetch", URL), call("web_fetch", URL)]));
        let mut task = super::super::web_task::WebTask::new("Continue");
        task.resume(&checkpoint("s", &[stopped()]).unwrap(), false);
        assert_eq!(task.progress()["next"], "web_fetch");
        assert!(task.remind_read_once());
        assert_eq!(task.retry_snapshot()["stage"], "web_fetch");
        assert!(!task.remind_read_once());
        step.after_read(&mut turns);
        assert!(!turns[0].content.contains(READ_STEP));
        assert!(turns[0].content.contains("exact returned URL"));
        assert!(step.accepts(&[]));
    }

    #[test]
    fn evidence_is_volatile_and_bound_to_session_activity_and_url() {
        let mut row = stopped();
        row["activities"][0]["preview"]["name"] = json!("web_fetch");
        let saved = checkpoint("s", &[row]).unwrap();
        let memory = WebMemory::default();
        memory.remember("s", "a", URL, &json!({"text":"real page","truncated":true,"focusMatched":false,"sectionId":"s1","thinking":"ignored-marker"}));
        assert!(memory.lookup("other", &saved).is_none());
        let text = memory.lookup("s", &saved);
        assert_eq!(text.as_ref().unwrap().text, "real page");
        memory.remember("s", "b", URL, &json!({"text":"new turn","truncated":false}));
        assert!(memory.lookup("s", &saved).is_none());
        memory.remember(
            "s",
            "a",
            "https://other.example/",
            &json!({"text":"another","truncated":true}),
        );
        assert!(memory.lookup("s", &saved).is_none());
        memory.remember("s", "a", URL, &json!({"text":"real page","truncated":true,"focusMatched":false,"sectionId":"s1","thinking":"ignored-marker"}));
        memory.clear("s");
        assert!(memory.lookup("s", &saved).is_none());
        let mut turns = vec![ModelTurn::default(), ModelTurn::default()];
        let step = ResumeStep::start(&mut turns, saved, text);
        assert!(!step.awaiting_read());
        assert!(turns[1].content.contains("real page"));
        let evidence: Value =
            serde_json::from_str(turns[1].content.lines().last().unwrap()).unwrap();
        assert_eq!(evidence["truncated"], true);
        assert_eq!(evidence["focusMatched"], false);
        assert_eq!(evidence["sectionId"], "s1");
        assert!(!turns[1].content.contains("ignored-marker"));
        assert!(!turns[0].content.contains("real page"));
    }
}
