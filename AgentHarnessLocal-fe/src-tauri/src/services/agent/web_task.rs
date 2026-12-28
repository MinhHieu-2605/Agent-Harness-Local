// One request's public work summary. Only observed tool results can advance it.
// The question is already in history. Never copy provider reasoning into this state.
use super::web_progress::{source, WebResume};
use crate::services::{agent_types::ModelTurn, tool_catalog};
use crate::services::models::chat_types::WebReminder;
use pulldown_cmark::{Event, Parser, Tag};
use serde_json::{json, Value};
use std::collections::BTreeSet;

// One correction per distinct step, including routing and citation. Opening
// the same guide twice, changing URLs or failing a call cannot renew the budget.
const MAX_REMINDERS: usize = 6;
const VERIFY_GUIDANCE: &str = "\nThis turn asks to verify an earlier web claim. Identify the claim from the previous answer. Read a relevant public source in this turn with web_fetch, web_api, or web_browser before answering. Reopen the prior URL if relevant. Compare the new data, state any change, and cite the URL just read.";
const INDEPENDENT_GUIDANCE: &str = " The user asked for another source. Search for and read a source from a different site.";
const UNVERIFIED: &str = "Could not verify the earlier claim with a source read in this turn.";
const RESEARCH_UNVERIFIED: &str = "Could not verify the information because no suitable source was read in this turn.";

#[derive(Default)]
struct Verification {
    independent_of: BTreeSet<String>,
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

// Ollama replays the entire conversation. Once the model uses a guide,
// retain its identity and status in subsequent requests. Never trim evidence,
// user messages or the separate activity log that the UI reads.
pub(super) fn retire_guide(turns: &mut [ModelTurn], action: &str) {
    let lookup = if action == "read_tool_catalog" { "read_prompt_document" } else { "read_tool_guide" };
    for turn in turns.iter_mut().rev().filter(|t| t.role == "tool" && t.tool_name.as_deref() == Some(lookup)) {
        let Ok(mut data) = serde_json::from_str::<Value>(&turn.content) else { continue };
        let used = match lookup {
            "read_prompt_document" => data["item"] == "analysis",
            _ => data["branch"] == "web" && data["tool"] == action,
        };
        if used && data["status"] == "succeeded" {
            if let Some(doc) = data["document"].as_object_mut() {
                doc.remove("content");
                data.as_object_mut().unwrap().remove("nextAction");
                turn.content = data.to_string();
            }
            break;
        }
    }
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
    request: String,
    query: Option<String>,
    candidate: Option<String>,
    read: BTreeSet<String>,
    indexes: BTreeSet<String>,
    mixed: bool,
    correcting: bool,
    verification: Option<Verification>,
    source_required: bool,
    can_report_unverified: bool,
    analysis: bool,
    catalog: bool,
    skill_available: bool,
    skill: Option<String>,
    sections: BTreeSet<String>,
    guides: BTreeSet<String>,
    last_guide: Option<String>,
    searched: bool,
    resumed: bool,
    reminded: BTreeSet<&'static str>,
    pub(super) pending_reminder: Option<WebReminder>,
    pub recovering_read: bool,
}

impl WebTask {
    pub fn new(question: &str) -> Self {
        Self {
            request: question.to_owned(),
            ..Self::default()
        }
    }

    fn previous_answer(session: &Value) -> Option<&Value> {
        let rows = session["messages"].as_array()?;
        let user = rows.iter().rposition(|row| row["role"] == "user")?;
        rows[..user].last().filter(|row| row["role"] == "assistant"
            && row["interrupted"] != true
            && row["content"].as_str().is_some_and(|text| !text.trim().is_empty()))
    }

    fn previous_sites(previous: &Value) -> BTreeSet<String> {
        let mut sites = BTreeSet::new();
        let activities = previous["activities"].as_array().into_iter().flatten();
        for activity in activities {
            let name = activity["preview"]["name"].as_str().unwrap_or_default();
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
        sites
    }

    pub fn begin_verification(&mut self, mode: tool_catalog::WebVerification, session: &Value, instruction: &mut String) {
        // A verification option refers to an existing answer. A new chat
        // cannot satisfy that reference, irrespective of the user's language.
        let Some(previous) = Self::previous_answer(session) else { return };
        let mut verification = Verification::default();
        instruction.push_str(VERIFY_GUIDANCE);
        if mode == tool_catalog::WebVerification::Independent {
            verification.independent_of = Self::previous_sites(previous);
            instruction.push_str(INDEPENDENT_GUIDANCE);
            self.read.retain(|url| reqwest::Url::parse(url).ok().as_ref().and_then(site)
                .is_some_and(|host| !verification.independent_of.contains(&host)));
        }
        self.require_source();
        self.verification = Some(verification);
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

    pub fn must_wait_for_source(&self) -> bool {
        self.needs_source() && !self.can_report_unverified
    }

    pub fn unverified_error(&self) -> crate::services::models::types::ProbeError {
        use crate::services::models::types::ProbeError;
        if self.verifying() {
            ProbeError::new("web_verification", UNVERIFIED)
        } else {
            ProbeError::new("web_research_unverified", RESEARCH_UNVERIFIED)
        }
    }

    pub fn observe_lookup(&mut self, name: &str, result: &Value) {
        if result["status"] != "succeeded" { return; }
        match name {
            "read_prompt_document" if result["item"] == "analysis" => self.analysis = true,
            "read_tool_catalog" if result["branch"] == "web" => {
                self.catalog = true;
                self.skill_available = result["skillCatalog"].is_string();
            }
            "read_skill" if result["branch"] == "web" => {
                self.skill = result["skill"].as_str().map(str::to_owned);
                if let Some(section) = result["section"].as_str() {
                    self.sections.insert(section.to_owned());
                }
            }
            "read_tool_guide" if result["branch"] == "web" => {
                if let Some(tool) = result["tool"].as_str() {
                    self.guides.insert(tool.into());
                    self.last_guide = Some(tool.into());
                }
            }
            _ => {}
        }
    }

    // Only metadata from validated operations selects a recovery step.
    fn stage(&self) -> &'static str {
        if self.correcting { return "web_cite"; }
        if self.choosing_article() { return "choose_article"; }
        if self.resumed && self.pending_url().is_some() { return "web_fetch"; }
        if !self.read.is_empty() && self.pending_url().is_none() { return "web_cite"; }
        match self.last_guide.as_deref() {
            Some("web_api") => "web_api",
            Some("web_browser") => "web_browser",
            Some("web_fetch") => "web_fetch",
            _ if self.pending_url().is_some() => {
                if self.guides.contains("web_fetch") { "web_fetch" } else { "web_fetch_guide" }
            }
            Some("web_search") => "web_search",
            _ if self.catalog || self.source_required => "choose_guide",
            _ => "route",
        }
    }

    fn queue(&mut self, stage: &'static str, reminder: WebReminder) -> bool {
        if self.reminded.len() >= MAX_REMINDERS || !self.reminded.insert(stage) { return false; }
        self.pending_reminder = Some(reminder);
        true
    }

    pub fn retry_snapshot(&self) -> Value {
        json!({"stage":self.stage(), "attempt":1, "limit":1,
            "totalAttempt":self.reminded.len(), "totalLimit":MAX_REMINDERS, "progress":self.progress()})
    }

    pub fn remind_route(&mut self) -> bool {
        self.queue("route", WebReminder::Route("Only the analysis guide was opened. Recheck the original request. If it needs web or project work, call read_tool_catalog now. Otherwise answer directly. Never claim a tool ran without its result.".into()))
    }

    // The model chose research and found a list. Offer one opportunity to open
    // an article. Do not choose a story, infer intent from text or block an index summary.
    pub fn choosing_article(&self) -> bool {
        !self.correcting && !self.resumed && !self.mixed && self.pending_url().is_none()
            && !self.read.is_empty() && self.read.is_subset(&self.indexes)
    }

    pub fn review_index_once(&mut self) -> bool {
        self.choosing_article() && self.queue("choose_article", WebReminder::MissingSource(
            "Only an index has been opened. For individual stories choose a relevant articles[].url and call web_fetch now. Check the article date before reporting it. If the request concerns only the index, describe just that page.".into()
        ))
    }

    pub fn remind_read_once(&mut self) -> bool {
        let stage = self.stage();
        let action = match stage {
            "web_search" => "Call web_search now with a public query for the original request. Use the returned URLs to choose a source.",
            "web_fetch_guide" => r#"A URL is saved. Call read_tool_guide with {"branch":"web","tool":"web_fetch"} now. Do not search again."#,
            "web_fetch" if self.resumed => "Call only web_fetch now. Copy the saved URL exactly. No other call or text.",
            "web_fetch" => "Call web_fetch now with the exact relevant URL. If the page failed, choose another source.",
            "web_api" => "Call web_api now with the public data URL. If unavailable, choose another source.",
            "web_browser" => "Call web_browser now with the public page URL. If unavailable, choose another source.",
            "choose_guide" if self.skill_available && self.skill.is_none() =>
                r#"Follow web-tool-index.md. Call read_tool_guide for the chosen tool or read_skill with a section for optional guidance."#,
            _ => r#"Call read_tool_guide now with {"branch":"web","tool":"web_search"} to find sources, or choose a reading tool if you already have the URL."#,
        };
        let queued = self.queue(stage, WebReminder::MissingSource(format!("No suitable source has been read in this turn. {action} Return a tool call.")));
        // The model already chose research and produced a candidate. Recover
        // a premature draft just like an invalid response at the same step.
        if queued && !self.resumed && matches!(stage, "web_fetch_guide" | "web_fetch") && self.pending_url().is_some() {
            self.recovering_read = true;
        }
        queued
    }

    pub fn accepts_verification_site(&self, url: &reqwest::Url) -> bool {
        !self.verification.as_ref().is_some_and(|check|
            site(url).is_some_and(|host| check.independent_of.contains(&host)))
    }

    pub fn resume(&mut self, saved: &WebResume, cached: bool) {
        self.resumed = true;
        self.query.clone_from(&saved.query);
        self.candidate = Some(saved.source.url.clone());
        if cached {
            self.read.insert(saved.source.url.clone());
        }
    }

    // This snapshot contains observed work only, never private model reasoning.
    pub fn progress(&self) -> Value {
        let stage = self.stage();
        let (next, missing) = match stage {
            "route" => ("choose_tools_or_answer", "task_route"),
            "choose_guide" if self.skill_available && self.skill.is_none() =>
                ("choose_skill_or_tool_guide", "workflow"),
            "choose_guide" => ("read_tool_guide", "tool_guide"),
            "web_fetch_guide" => ("read_tool_guide", "web_fetch_guide"),
            "web_search" => ("web_search", "source"),
            "choose_article" => ("web_fetch", "article_text"),
            "web_cite" => ("check_text_and_cite", "answer"),
            tool => (tool, "page_text"),
        };
        let mut state = json!({
            "stage":stage, "analysis":self.analysis, "webCatalog":self.catalog,
            "guides":self.guides, "searched":self.searched, "resumed":self.resumed,
            "goal": self.request.trim().chars().take(280).collect::<String>(), "query": self.query, "candidateUrl": self.candidate,
            "readUrls": self.read, "missing": missing, "next": next
        });
        if let Some(skill) = &self.skill {
            state["skill"] = json!(skill);
            state["sections"] = json!(self.sections);
        }
        // Copyable Markdown lives with tool data, never in the system prompt.
        if !self.indexes.is_empty() {
            state["indexUrls"] = json!(self.indexes);
        }
        if !self.read.is_empty() && stage != "choose_article" {
            let articles_only = !self.read.is_subset(&self.indexes);
            let links: Vec<_> = self.read.iter()
                .filter(|url| !articles_only || !self.indexes.contains(*url))
                .enumerate().map(|(index, url)| {
                let n = index + 1;
                if url.contains(['(', ')']) {
                    format!("[{n}](<{url}>)")
                } else {
                    format!("[{n}]({url})")
                }
            }).collect();
            state["citationLinks"] = json!(links);
        }
        state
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
        if data["status"] == "error" && data["repeatSkipped"] == true {
            self.can_report_unverified = true;
            let guidance = data["nextAction"].as_str().unwrap_or("Choose a different source.");
            data["nextAction"] = json!(format!("{guidance} If no suitable source can be read, answer with what remains unverified."));
        }
        // A rejected URL never reached the web. Keep incidental invalid calls
        // in unrelated chat tasks from turning the rest of that answer into research.
        if name == "web_search"
            || (name != "web_inspect" && !matches!(data["code"].as_str(), Some("INVALID_INPUT" | "URL_BLOCKED")))
        {
            self.require_source();
        }
        if name == "web_search" {
            self.searched |= data["status"] == "succeeded";
            self.query = data["query"].as_str().map(str::to_owned);
            self.candidate = source(name, &data).map(|page| page.url).filter(|url| {
                reqwest::Url::parse(url).is_ok_and(|url| self.accepts_verification_site(&url))
            });
        } else if matches!(name, "web_fetch" | "web_browser" | "web_api") {
            self.candidate = None;
            if let Some(url) = read_evidence(name, &data) {
                if self.accepts_verification_site(&url) {
                    let index = name == "web_fetch" && (data["pageKind"] == "index"
                        || self.has_workflow() && self.searched
                            && data["articles"].as_array().is_some_and(|links| !links.is_empty())
                            && data["sectionId"].is_null() && data["focusMatched"] != true);
                    if index {
                        self.indexes.insert(url.to_string());
                        data["nextAction"] = json!("For a roundup, choose relevant articles[].url and open the original pages with web_fetch. Batch independent page reads. Check each article’s publishedAt and event date against the request. Cite the exact returned article URL for each item. Headlines and dates on the index do not verify a story.");
                    } else {
                        self.indexes.remove(url.as_str());
                    }
                    self.candidate = Some(url.to_string());
                    self.read.insert(url.to_string());
                } else {
                    data["verification"] = json!("Read a different site to cross-check the earlier source.");
                }
            }
        }
        if self.checking() && read_evidence(name, &data).is_some_and(|url|
            self.read.contains(url.as_str()) && !self.indexes.contains(url.as_str())) {
            data["nextAction"] = if self.has_workflow() && data["publishedAt"].is_string() {
                json!("Check publishedAt and event time against the requested period. If outside it, open another source. Otherwise cite the matching webProgress.citationLinks entry exactly. State any evidence gap.")
            } else {
                json!("Check the original request against the page. If ready, reply briefly in the user's language. Copy the matching Markdown link from webProgress.citationLinks exactly. Otherwise read another relevant source.")
            };
        }
        data["webProgress"] = self.progress();
        result.content = data.to_string();
    }

    pub fn selected_reader(&self) -> Option<&str> {
        self.last_guide.as_deref().filter(|name| matches!(*name, "web_api" | "web_browser"))
    }

    pub fn pending_url(&self) -> Option<&str> {
        self.candidate
            .as_deref()
            .filter(|url| !self.mixed && !self.read.contains(*url))
    }

    // The workflow comes from the catalog even when no optional section is opened.
    fn has_workflow(&self) -> bool {
        self.skill_available || self.skill.is_some()
    }

    pub fn original_request(&self) -> &str {
        &self.request
    }

    pub fn citation_sources(&self, turns: &[ModelTurn]) -> Vec<Value> {
        const MAX_SOURCES: usize = 8;
        const TEXT_BUDGET: usize = 9_000;
        let mut seen = BTreeSet::new();
        let has_articles = !self.read.is_subset(&self.indexes);
        let mut pages = turns.iter().rev().filter_map(|turn| {
            let tool = turn.tool_name.as_deref().filter(|_| turn.role == "tool")?;
            let data: Value = serde_json::from_str(&turn.content).ok()?;
            let url = read_evidence(tool, &data)?.to_string();
            if !self.read.contains(&url) || has_articles && self.indexes.contains(&url)
                || !seen.insert(url.clone()) {
                return None;
            }
            Some((url, data))
        }).take(MAX_SOURCES).collect::<Vec<_>>();
        let limit = (TEXT_BUDGET / pages.len().max(1)).min(3_000);
        pages.reverse();
        pages.into_iter().map(|(url, data)| {
            let excerpt = data["text"].as_str().map(str::to_owned)
                .unwrap_or_else(|| data["data"].to_string());
            let end = excerpt.floor_char_boundary(limit.min(excerpt.len()));
            json!({"url":url, "title":data["title"], "publishedAt":data["publishedAt"],
                "excerpt":&excerpt[..end], "excerptLimited":end < excerpt.len() || data["truncated"] == true})
        }).collect()
    }

    pub fn read_source_count(&self) -> usize {
        self.read.len()
    }

    pub fn checking(&self) -> bool {
        (!self.mixed || self.verifying()) && !self.read.is_empty()
    }

    pub fn retrying_article_citations(&self) -> bool {
        self.correcting && self.has_workflow() && !self.verifying() && !self.mixed
            && !self.indexes.is_empty() && !self.read.is_subset(&self.indexes)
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
            if !self.read.contains(url.as_str())
                || self.indexes.contains(url.as_str()) && !self.read.is_subset(&self.indexes)
            { return false; }
            matched = true;
        }
        matched
    }

    pub fn correct_once(&mut self, turns: &mut [ModelTurn]) -> bool {
        if self.correcting {
            return false;
        }
        if self.reminded.len() >= MAX_REMINDERS { return false; }
        self.correcting = true;
        turns[0].discovered_tools.clear();
        let reminder = "The draft failed the source check. Preserve the requested scope, depth and format. Answer in the user's language from the page text. Start with the exact Markdown link from webProgress.citationLinks for the page you use. Copy links verbatim. If evidence is missing, state the gap. No other URLs or tool calls.";
        self.queue("web_cite", WebReminder::InvalidCitation(reminder.into()))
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
    fn suggested_articles_are_not_marked_as_read_or_chosen_by_the_backend() {
        let mut task = WebTask::new("question");
        task.observe_lookup("read_tool_catalog", &json!({"branch":"web","status":"succeeded","skillCatalog":"<skill_catalog/>"}));
        assert!(task.progress().get("skill").is_none());
        task.observe(&mut outcome("web_search",json!({"status":"succeeded","results":[{"url":URL}]})));
        let mut page = outcome("web_fetch", json!({"url":URL,"status":"succeeded","text":"Recent headlines",
            "articles":[{"url":"https://example.org/story"}]}));
        task.observe(&mut page);
        let result: Value = serde_json::from_str(&page.content).unwrap();
        assert!(result["nextAction"].as_str().unwrap().contains("articles[].url"));
        assert_eq!(result["webProgress"]["readUrls"], json!([URL]));
        assert!(task.pending_url().is_none());
        assert!(!task.cited("[link](https://example.org/story)"));
        assert_eq!(result["webProgress"]["next"],"web_fetch");
        assert!(result["webProgress"].get("citationLinks").is_none());
        assert!(task.review_index_once());
        assert!(!task.review_index_once());
        assert!(task.cited(&format!("[index]({URL})")));
        task.observe(&mut outcome("web_fetch",json!({"status":"succeeded","url":"https://example.org/story","text":"Body"})));
        assert!(!task.choosing_article());
        assert_eq!(task.progress()["citationLinks"],json!(["[1](https://example.org/story)"]));
        assert!(!task.cited(&format!("[index]({URL})")));
        assert!(task.cited("[original article](https://example.org/story)"));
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
        task.begin_verification(tool_catalog::WebVerification::Independent, &session, &mut String::new());
        assert!(task.needs_source());
        assert!(!task.cited(&format!("[Old]({old})")));
        // Recovery must not force a fetch from the site the user wants to cross-check.
        task.observe(&mut outcome("web_search",json!({"status":"succeeded","results":[{"url":old}]})));
        assert!(task.pending_url().is_none());
        task.observe(&mut outcome("web_search",json!({"status":"succeeded","results":[{"url":new}]})));
        assert_eq!(task.pending_url(), Some(new));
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
    fn verification_can_check_an_uncited_claim_when_the_model_selects_it() {
        let mut task = WebTask::new("Could that number be wrong?");
        assert!(!task.needs_source());
        task.begin_verification(tool_catalog::WebVerification::Recheck, &json!({"messages":[
            {"role":"assistant","content":"The value is 42."},{"role":"user","content":"Check it."}
        ]}), &mut String::new());
        assert!(task.verifying() && task.needs_source());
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
        assert!(task.progress().get("citationLinks").is_none());
        task.observe(&mut outcome("web_fetch",json!({"status":"error","code":"PAGE_BLOCKED","httpStatus":403,"url":URL})));
        task.observe(&mut outcome("web_inspect",json!({"status":"succeeded","url":URL,"headings":["Summary"]})));
        task.observe(&mut outcome("web_api",json!({"status":"succeeded","url":URL,"data":[]})));
        assert!(task.needs_source());
        assert_eq!(task.unverified_error().code,"web_research_unverified");
        assert!(task.remind_read_once());
        assert!(!task.remind_read_once());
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
        assert_eq!(task.progress()["missing"], "web_fetch_guide");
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
        assert_eq!(progress["citationLinks"], json!([format!("[1]({URL})")]));
        assert!(task.cited(progress["citationLinks"][0].as_str().unwrap()));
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

    #[test]
    fn reminders_follow_evidence_and_duplicate_guides_cannot_reset_the_limit() {
        let mut task = WebTask::new("Request");
        task.require_source();
        task.observe_lookup("read_tool_catalog",&json!({"branch":"web","status":"succeeded"}));
        assert!(task.remind_read_once());
        let guide = json!({"branch":"web","tool":"web_search","status":"succeeded"});
        task.observe_lookup("read_tool_guide",&guide);
        assert!(task.remind_read_once());
        task.observe_lookup("read_tool_guide",&guide);
        assert!(!task.remind_read_once());
        task.observe(&mut outcome("web_search",json!({"status":"succeeded","results":[{"url":URL}]})));
        assert!(task.remind_read_once());
        assert_eq!(task.retry_snapshot()["stage"], "web_fetch_guide");
        assert!(task.recovering_read);
        task.observe_lookup("read_tool_guide",&json!({"branch":"web","tool":"web_fetch","status":"succeeded"}));
        assert!(task.remind_read_once());
        assert_eq!(task.retry_snapshot()["stage"], "web_fetch");
        assert_eq!(task.progress()["candidateUrl"], URL);
        task.observe(&mut outcome("web_fetch",json!({"url":URL,"status":"succeeded","text":"Evidence"})));
        assert_eq!(task.stage(), "web_cite");
        assert!(task.correct_once(&mut [ModelTurn::default()]));
        assert!(!task.correct_once(&mut [ModelTurn::default()]));
    }
}
