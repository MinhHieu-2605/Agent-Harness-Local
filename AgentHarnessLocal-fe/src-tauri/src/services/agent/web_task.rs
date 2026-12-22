// One request's public work summary. Only observed tool results can advance it.
// The question is already in history. Never copy provider reasoning into this state.
use super::web_progress::{source, WebResume};
use crate::services::{agent_types::ModelTurn, tool_catalog};
use pulldown_cmark::{Event, Parser, Tag};
use serde_json::{json, Value};
use std::collections::BTreeSet;

const VERIFY_GUIDANCE: &str = "\nThis turn asks to verify an earlier web claim. Identify the claim from the previous answer. Read a relevant public source in this turn with web_fetch, web_api, or web_browser before answering. Reopen the prior URL if relevant. Compare the new data, state any change, and cite the URL just read.";
const INDEPENDENT_GUIDANCE: &str = " The user asked for another source. Search for and read a source from a different site.";
const UNVERIFIED: &str = "Could not verify the earlier claim with a source read in this turn.";
const RESEARCH_UNVERIFIED: &str = "Could not verify the information because no suitable source was read in this turn.";

// Requests that explicitly ask to consult the public web are guarded even
// if the model tries to answer before routing. Other requests become web
// research when the model actually searches or attempts a valid source read.
pub(super) fn explicit_web_lookup(question: &str) -> bool {
    let text = question.to_lowercase();
    let text = text.trim_start();
    let text = text.strip_prefix("hãy ").or_else(|| text.strip_prefix("please ")).unwrap_or(text);
    ["tra cứu web", "tìm trên web", "tìm kiếm trên web", "search the web", "look up online"]
        .iter().any(|phrase| text.starts_with(phrase))
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub(super) enum VerifyIntent {
    Recheck,
    Independent,
}

impl VerifyIntent {
    pub fn from_question(question: &str) -> Option<Self> {
        let normalized = question.split_whitespace().collect::<Vec<_>>().join(" ").to_lowercase();
        let mut text = normalized.trim_end_matches(['.', '?', '!', ' ']);
        loop {
            let Some(next) = ["hãy ", "bạn ", "vui lòng ", "please ", "can you ", "could you "]
                .iter().find_map(|prefix| text.strip_prefix(prefix)) else { break };
            text = next;
        }
        let starts = |phrase: &str| {
            text.strip_prefix(phrase).is_some_and(|rest| {
                rest.is_empty() || rest.starts_with([' ', ',', ':'])
            })
        };
        let other = ["nguồn khác", "nguồn độc lập", "another source", "independent source"]
            .iter().any(|term| text.contains(term));
        let explicit = [
            "xác nhận lại", "xác minh lại", "kiểm chứng lại", "kiểm tra lại thông tin",
            "kiểm tra lại số liệu", "kiểm tra lại dữ kiện", "verify again",
            "confirm again", "double-check", "fact-check", "verify the claim",
            "cross-check", "kiểm tra lại nguồn",
        ].iter().any(|phrase| starts(phrase));
        if other && (explicit || starts("đối chiếu") || starts("use another source")) { Some(Self::Independent) }
        else if explicit { Some(Self::Recheck) }
        else { None }
    }
}

#[derive(Default)]
struct Verification {
    independent_of: Option<BTreeSet<String>>,

}

fn links(text: &str) -> impl Iterator<Item = String> + '_ {
    Parser::new(text).filter_map(|event| match event {
        Event::Start(Tag::Link { dest_url, .. }) => Some(dest_url.into_string()),
        _ => None,
    })
}

fn site(url: &reqwest::Url) -> Option<String> {
    let host = url.host_str()?;
    Some(host.strip_prefix("www.").unwrap_or(host).to_owned())
}

fn read_evidence(name: &str, data: &Value) -> Option<reqwest::Url> {
    if data["status"] != "succeeded" { return None; }
    let usable = match name {
        "web_fetch" | "web_browser" => data["text"].as_str().is_some_and(|text| !text.trim().is_empty()),
        "web_api" => match &data["data"] {
            Value::Array(data) => !data.is_empty(),
            Value::Object(data) => !data.is_empty(),
            Value::String(text) => !text.trim().is_empty(),
            Value::Number(_) | Value::Bool(_) => true,
            Value::Null => false,
        },
        _ => false,
    };
    if !usable { return None; }
    crate::services::web_research::browser_page_url(data["url"].as_str()?)
}


#[derive(Default)]
pub(super) struct WebTask {
    goal: String,
    query: Option<String>,
    candidate: Option<String>,
    read: BTreeSet<String>,
    mixed: bool,
    correcting: bool,
    verification: Option<Verification>,
    source_required: bool,
    reminded: bool,
    pub recovering_read: bool,
}

impl WebTask {
    pub fn new(question: &str) -> Self {
        Self {
            goal: question.trim().chars().take(280).collect(),
            ..Self::default()
        }
    }

    pub fn verify_follow_up(&mut self, intent: VerifyIntent, session: &Value, instruction: &mut String) {
        let Some(rows) = session["messages"].as_array() else { return };
        let Some(last_user) = rows.iter().rposition(|row| row["role"] == "user") else { return };
        let Some(previous) = rows[..last_user].last()
            .filter(|row| row["role"] == "assistant" && row["interrupted"] != true) else { return };
        let activities = previous["activities"].as_array().into_iter().flatten();
        let mut has_web_activity = false;
        let mut sites = BTreeSet::new();
        for activity in activities {
            let name = activity["preview"]["name"].as_str().unwrap_or_default();
            if !crate::services::web_research::is_tool(name) { continue; }
            has_web_activity = true;
            if !matches!(name, "web_fetch" | "web_api" | "web_browser") || activity["status"] != "succeeded" {
                continue;
            }
            if let Some(host) = activity["preview"]["webSource"]["url"].as_str()
                .or_else(|| activity["output"].as_str()?.lines().nth(1))
                .and_then(crate::services::web_research::browser_page_url)
                .as_ref().and_then(site)
            {
                sites.insert(host);
            }
        }
        sites.extend(links(previous["content"].as_str().unwrap_or_default())
            .filter_map(|url| crate::services::web_research::browser_page_url(&url).as_ref().and_then(site)));
        if !has_web_activity && sites.is_empty() { return; }
        let independent_of = (intent == VerifyIntent::Independent).then_some(sites);
        instruction.push_str(VERIFY_GUIDANCE);
        if independent_of.is_some() { instruction.push_str(INDEPENDENT_GUIDANCE); }
        self.require_source();
        self.verification = Some(Verification { independent_of });
    }

    pub fn verifying(&self) -> bool {
        self.verification.is_some()
    }

    pub fn require_source(&mut self) {
        self.source_required = true;
    }

    pub fn needs_source(&self) -> bool {
        self.source_required && self.read.is_empty()
    }

    pub fn unverified_error(&self) -> crate::services::models::types::ProbeError {
        use crate::services::models::types::ProbeError;
        if self.verifying() {
            ProbeError::new("web_verification", UNVERIFIED)
        } else {
            ProbeError::new("web_research_unverified", RESEARCH_UNVERIFIED)
        }
    }

    pub fn remind_read_once(&mut self, instruction: &mut String) -> bool {
        if self.reminded { return false; }
        self.reminded = true;
        instruction.push_str("\nNo suitable source has been read in this turn. Continue with the web catalog and the guide for the next required tool. Treat earlier answers and search snippets as unverified. Read the source before returning text.");
        true
    }

    pub fn accepts_verification_site(&self, url: &reqwest::Url) -> bool {
        let independent_of = self.verification.as_ref().and_then(|item| item.independent_of.as_ref());
        !independent_of.is_some_and(|sites| site(url).is_some_and(|host| sites.contains(&host)))
    }

    pub fn resume(&mut self, saved: &WebResume, cached: bool) {
        self.query.clone_from(&saved.query);
        self.candidate = Some(saved.source.url.clone());
        if cached {
            self.read.insert(saved.source.url.clone());
        }
    }

    // Project the current task into model context only, never into system instructions
    // or persistent activity output. The original question defines the full scope.
    pub fn progress(&self) -> Value {
        let (next, missing) = if self
            .candidate
            .as_ref()
            .is_some_and(|url| !self.read.contains(url))
        {
            ("web_fetch", "page_text")
        } else if !self.read.is_empty() {
            ("check_text_and_cite", "answer")
        } else {
            ("find_or_open_source", "source")
        };
        json!({
            "goal": self.goal, "query": self.query, "candidateUrl": self.candidate,
            "readUrls": self.read, "missing": missing, "next": next
        })
    }

    pub fn mark_mixed(&mut self) {
        // The fetch-only citation check must not reject other tools' valid links.
        self.mixed = true;
    }

    pub fn observe(&mut self, result: &mut ModelTurn) {
        self.recovering_read = false;
        let Some(name) = result.tool_name.as_deref() else {
            return;
        };
        if !crate::services::web_research::is_tool(name) {
            self.mark_mixed();
            return;
        }
        let Ok(mut data) = serde_json::from_str::<Value>(&result.content) else {
            return;
        };
        if !data.is_object() {
            return;
        }
        // A rejected URL never reached the web. Keep incidental invalid calls
        // in unrelated chat tasks from turning the rest of that answer into research.
        if name == "web_search"
            || (name != "web_inspect" && !matches!(data["code"].as_str(), Some("INVALID_INPUT" | "URL_BLOCKED")))
        {
            self.require_source();
        }
        let value = source(name, &data);
        if name == "web_search" {
            self.query = data["query"].as_str().map(str::to_owned);
            self.candidate = value.map(|s| s.url);
        } else if matches!(name, "web_fetch" | "web_browser" | "web_api") {
            self.candidate = None;
            if let Some(url) = read_evidence(name, &data) {
                if self.accepts_verification_site(&url) {
                    self.candidate = Some(url.to_string());
                    self.read.insert(url.to_string());
                } else {
                    data["verification"] = json!("Read a different site to cross-check the earlier source.");
                }
            }
        }
        data["webProgress"] = self.progress();
        result.content = data.to_string();
    }

    pub fn pending_url(&self) -> Option<&str> {
        self.candidate
            .as_deref()
            .filter(|url| !self.mixed && !self.read.contains(*url))
    }

    pub fn checking(&self) -> bool {
        (!self.mixed || self.verifying()) && !self.read.is_empty()
    }

    pub fn correcting(&self) -> bool {
        self.correcting
    }

    // Match link destinations, not strings inside examples, images or URL prefixes.
    // A matching destination does not prove that a claim follows from the text.
    pub fn cited(&self, answer: &str) -> bool {
        let mut matched = false;
        for link in links(answer) {
            let Ok(url) = reqwest::Url::parse(&link) else { return false };
            if !self.read.contains(url.as_str()) { return false; }
            matched = true;
        }
        matched
    }

    pub fn correct_once(&mut self, turns: &mut [ModelTurn]) -> bool {
        if self.correcting {
            return false;
        }
        self.correcting = true;
        turns[0].discovered_tools = tool_catalog::INITIAL_LOOKUPS.map(str::to_owned).into();
        turns[0].content.push_str("\nThe draft failed the source check. Answer once using only the returned page text. Cite each source with [title](URL) using its exact readUrls entry. If the page lacks evidence, state what could not be verified and link the page checked. No tool calls.");
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    const URL: &str = "https://example.org/report?day=2";
    fn outcome(name: &str, value: Value) -> ModelTurn {
        ModelTurn {
            tool_name: Some(name.into()),
            content: value.to_string(),
            ..Default::default()
        }
    }

    #[test]
    fn verification_uses_only_newly_read_evidence_from_a_requested_independent_site() {
        let old = "https://example.org/old";
        let new = "https://report.example.com/latest";
        let session = json!({"messages":[
            {"role":"user","content":"Latest report"},
            {"role":"assistant","content":format!("Previous value is 42. [Report]({old})")},
            {"role":"user","content":"Đối chiếu với nguồn khác"}
        ]});
        let mut task = WebTask::new("Đối chiếu với nguồn khác");
        let intent = VerifyIntent::from_question("Đối chiếu với nguồn khác").unwrap();
        task.verify_follow_up(intent, &session, &mut String::new());
        assert!(task.needs_source());
        assert!(!task.cited(&format!("[Old]({old})")));
        task.observe(&mut outcome("web_search",json!({"status":"succeeded","results":[{"url":new}]})));
        task.observe(&mut outcome("web_api",json!({"status":"succeeded","url":new,"data":[]})));
        task.observe(&mut outcome("web_fetch",json!({"status":"error","url":new,"text":"47"})));
        task.observe(&mut outcome("web_browser",json!({"status":"succeeded","url":"https://www.example.org/today","text":"42"})));
        assert!(task.needs_source());
        task.observe(&mut outcome("web_api",json!({"status":"succeeded","url":new,"data":[{"value":47}]})));
        assert!(!task.needs_source());
        assert!(task.checking());
        assert!(task.cited(&format!("New value is 47. [New report]({new})")));
        assert!(!task.cited(&format!("Still 42. [Old report]({old})")));
    }

    #[test]
    fn verification_intent_is_explicit_and_requires_a_previous_web_answer() {
        for question in ["xác nhận lại", "Bạn hãy xác minh lại nhé", "Please double-check that."] {
            assert_eq!(VerifyIntent::from_question(question), Some(VerifyIntent::Recheck));
        }
        for question in ["Tóm tắt lại", "Giải thích đoạn trên", "Đừng xác nhận lại", "Dịch \"xác nhận lại\"", "Đối chiếu với đoạn tôi gửi"] {
            assert_eq!(VerifyIntent::from_question(question), None);
        }
        let mut task = WebTask::default();
        task.verify_follow_up(VerifyIntent::Recheck, &json!({"messages":[
            {"role":"user","content":"2 + 2?"},{"role":"assistant","content":"4"},{"role":"user","content":"xác nhận lại"}
        ]}), &mut String::new());
        assert!(!task.verifying());
    }

    #[test]
    fn a_new_web_research_turn_cannot_use_search_snippets_or_failed_reads() {
        let mut task = WebTask::new("Hãy phân tích cho tôi nền kinh tế hôm nay có những ý chính gi");
        task.observe(&mut outcome("web_search",json!({
            "status":"succeeded","query":"current economy main points",
            "results":[{"url":URL,"snippet":"Growth was modest"}]
        })));
        assert!(task.needs_source());
        assert!(!task.checking());
        task.observe(&mut outcome("web_fetch",json!({"status":"error","code":"PAGE_BLOCKED","httpStatus":403,"url":URL})));
        task.observe(&mut outcome("web_inspect",json!({"status":"succeeded","url":URL,"headings":["Summary"]})));
        task.observe(&mut outcome("web_api",json!({"status":"succeeded","url":URL,"data":[]})));
        assert!(task.needs_source());
        assert_eq!(task.unverified_error().code,"web_research_unverified");
        let mut guidance = String::new();
        assert!(task.remind_read_once(&mut guidance));
        assert!(!task.remind_read_once(&mut guidance));
        task.observe(&mut outcome("web_browser",json!({"status":"succeeded","url":URL,"text":"public evidence from the page"})));
        assert!(!task.needs_source());
        assert!(task.cited(&format!("[Source]({URL})")));
    }

    #[test]
    fn only_real_text_advances_a_candidate_to_evidence() {
        let mut task = WebTask::new("Check the report");
        let mut search = outcome(
            "web_search",
            json!({"status":"succeeded","query":"report","results":[{"url":URL}]}),
        );
        task.observe(&mut search);
        assert_eq!(task.progress()["next"], "web_fetch");
        assert!(!task.checking());
        let mut empty = outcome(
            "web_fetch",
            json!({"status":"succeeded","url":URL,"text":" "}),
        );
        task.observe(&mut empty);
        assert!(!task.checking());
        let mut page = outcome(
            "web_fetch",
            json!({"status":"succeeded","url":URL,"text":"real excerpt"}),
        );
        task.observe(&mut page);
        let progress = &serde_json::from_str::<Value>(&page.content).unwrap()["webProgress"];
        assert_eq!(progress["goal"], "Check the report");
        assert_eq!(progress["query"], "report");
        assert_eq!(progress["readUrls"], json!([URL]));
        assert_eq!(progress["next"], "check_text_and_cite");
        assert!(!progress.to_string().contains("real excerpt"));
        assert!(task.checking());
        assert!(task.cited(&format!("[Report]({URL})")));
        assert!(task.cited(&format!("[Report][r]\n\n[r]: {URL}")));
        for s in [
            format!("[wrong]({URL}0)"),
            format!("[fragment]({URL}#other)"),
            format!("![image]({URL})"),
            format!("`[code]({URL})`"),
            format!("[ok]({URL}) [wrong](https://example.org/)"),
            format!("\n```\n[example]({URL})\n```"),
        ] {
            assert!(!task.cited(&s));
        }
        task.mark_mixed();
        assert!(!task.checking());
    }
}
