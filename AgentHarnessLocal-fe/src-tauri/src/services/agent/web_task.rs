// One request's public work summary. Only observed tool results can advance it.
// The question is already in history. Never copy provider reasoning into this state.
use super::web_progress::{source, WebResume};
use crate::services::{agent_types::ModelTurn, tool_catalog};
use pulldown_cmark::{Event, Parser, Tag};
use serde_json::{json, Value};
use std::collections::BTreeSet;

#[derive(Default)]
pub(super) struct WebTask {
    goal: String,
    query: Option<String>,
    candidate: Option<String>,
    read: BTreeSet<String>,
    mixed: bool,
    correcting: bool,
    pub recovering_read: bool,
}

impl WebTask {
    pub fn new(question: &str) -> Self {
        Self {
            goal: question.trim().chars().take(280).collect(),
            ..Self::default()
        }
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
        if !matches!(name, "web_search" | "web_fetch") {
            self.mark_mixed();
            return;
        }
        let Ok(mut data) = serde_json::from_str::<Value>(&result.content) else {
            return;
        };
        if !data.is_object() {
            return;
        }
        let value = source(name, &data);
        if name == "web_search" {
            self.query = data["query"].as_str().map(str::to_owned);
            self.candidate = value.map(|s| s.url);
        } else if let Some(s) = value {
            self.candidate = Some(s.url.clone());
            self.read.insert(s.url);
        } else {
            self.candidate = None;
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
        !self.mixed && !self.read.is_empty()
    }

    pub fn correcting(&self) -> bool {
        self.correcting
    }

    // Match link destinations, not strings inside examples, images or URL prefixes.
    // A matching destination does not prove that a claim follows from the text.
    pub fn cited(&self, answer: &str) -> bool {
        let mut matched = false;
        for event in Parser::new(answer) {
            if let Event::Start(Tag::Link { dest_url, .. }) = event {
                let Ok(url) = reqwest::Url::parse(&dest_url) else {
                    return false;
                };
                if !self.read.contains(url.as_str()) {
                    return false;
                }
                matched = true;
            }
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
