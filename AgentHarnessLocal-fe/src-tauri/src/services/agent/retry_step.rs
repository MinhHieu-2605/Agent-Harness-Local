// Derive recovery from validated actions in this request. Never parse model prose
// or copy a raw rejected response into instructions.
use super::web_task::WebTask;
use crate::services::agent_types::{ModelTurn, ToolCall};
use serde_json::{json, Value};

pub(super) enum RetryStep {
    FetchGuide,
    Fetch(String),
    Cite,
    Route,
    ChooseGuide,
    UseGuide(String),
    Continue,
    Start,
}

impl RetryStep {
    pub fn current(turns: &[ModelTurn], web: &WebTask) -> Self {
        let offered = &turns[0].discovered_tools;
        if let Some(url) = web.pending_url() {
            if offered.contains("web_fetch") {
                return Self::Fetch(url.to_owned());
            }
            if offered.contains("read_tool_guide") {
                return Self::FetchGuide;
            }
        }
        if web.checking() {
            return Self::Cite;
        }
        // A separate environment lookup does not undo the last completed lookup.
        let last = turns.iter().rev().find(|turn| {
            turn.role == "tool" && turn.tool_name.as_deref() != Some("check_environment")
        });
        let Some(last) = last else { return Self::Start };
        let Some(name @ ("read_prompt_document" | "read_tool_catalog" | "read_tool_guide")) =
            last.tool_name.as_deref()
        else {
            return Self::Continue;
        };
        let Ok(result) = serde_json::from_str::<Value>(&last.content) else {
            return Self::Continue;
        };
        if result["status"] != "succeeded" {
            return Self::Continue;
        }
        match name {
            "read_prompt_document"
                if result["item"] == "analysis" && offered.contains("read_tool_catalog") =>
            {
                Self::Route
            }
            "read_tool_catalog" if offered.contains("read_tool_guide") => Self::ChooseGuide,
            "read_tool_guide" => result["tool"]
                .as_str()
                .filter(|name| offered.contains(*name))
                .map(|name| Self::UseGuide(name.into()))
                .unwrap_or(Self::Continue),
            _ => Self::Continue,
        }
    }

    pub fn label(&self) -> &'static str {
        match self {
            Self::FetchGuide => "web_fetch_guide",
            Self::Fetch(_) => "web_fetch",
            Self::Cite => "web_cite",
            Self::Route => "route",
            Self::ChooseGuide => "choose_guide",
            Self::UseGuide(_) => "use_guide",
            Self::Continue => "continue",
            Self::Start => "start",
        }
    }

    pub fn reading(&self) -> bool {
        matches!(self, Self::FetchGuide | Self::Fetch(_))
    }

    fn target(&self) -> Option<(&'static str, Value)> {
        match self {
            Self::FetchGuide => Some((
                "read_tool_guide",
                json!({"branch":"web","tool":"web_fetch"}),
            )),
            Self::Fetch(url) => Some(("web_fetch", json!({"url":url}))),
            _ => None,
        }
    }

    pub fn accepts(&self, calls: &[ToolCall]) -> bool {
        match self.target() {
            Some((name, args)) => {
                matches!(calls, [one] if one.name == name && one.arguments == args)
            }
            None => !matches!(self, Self::Cite) || calls.is_empty(),
        }
    }

    // A pending read has exactly one legal action. Keep the full history in the
    // runner, but avoid resending unrelated guides and search snippets to a small
    // model. In particular, keep untrusted URLs out of the system message.
    pub fn request(&self, turns: &[ModelTurn], web: &WebTask, feedback: String) -> Vec<ModelTurn> {
        let mut next = if self.reading() {
            let mut progress = web.progress();
            if matches!(self, Self::FetchGuide) {
                progress["next"] = json!("read_tool_guide");
                progress["missing"] = json!("web_fetch_guide");
            }
            vec![
                turns[0].clone(),
                ModelTurn {
                    role: "user".into(),
                    content: format!("[Web task data]\n{}", json!({"webProgress":progress})),
                    ..Default::default()
                },
            ]
        } else {
            turns.to_vec()
        };
        self.narrow(&mut next);
        next.push(ModelTurn {
            role: "user".into(),
            content: feedback,
            ..Default::default()
        });
        next
    }

    fn narrow(&self, turns: &mut [ModelTurn]) {
        // Restrict only the retry copy. This cannot grant a previously unavailable tool.
        if let Some((name, _)) = self.target() {
            turns[0].discovered_tools.retain(|tool| tool == name);
        } else if matches!(self, Self::Cite) {
            turns[0].discovered_tools.clear();
        }
    }

    pub fn instruction(&self) -> String {
        if let Some((name, args)) = self.target() {
            return format!("A source URL is saved. Do not search again. Call only {name} with these exact arguments: {args}. Wait for its result.");
        }
        match self {
            Self::Cite => "Answer the original question from the supplied page text. Cite [title](URL) with the exact URL from readUrls. If evidence is missing, state what is unverified and link the page checked. No tool calls.",
            Self::Route => "Use the analysis already loaded. For research call read_tool_catalog with branch=web. For a project use branch=code. Do not repeat analysis.",
            Self::ChooseGuide => "Use the catalog already loaded. Call read_tool_guide with its branch and one listed tool. Do not reload the catalog.",
            Self::UseGuide(name) => return format!("Use the loaded {name} guide. Call {name} with its required arguments. Do not repeat the guide."),
            Self::Continue => "Use the last tool result. Correct only the failed step. Do not replay completed actions. Answer if the task is complete.",
            Self::Start => "Respond to the original request. For research or project work open query-analysis.md via read_prompt_document with item=analysis. Otherwise answer directly.",
            _ => unreachable!(),
        }.into()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const URL: &str = "https://example.org/report?q=1&lang=vi";

    fn call(name: &str, arguments: Value) -> ToolCall {
        ToolCall {
            id: "one".into(),
            name: name.into(),
            arguments,
        }
    }

    #[test]
    fn recover_guide_then_only_fetch_the_confirmed_url() {
        let mut web = WebTask::new("Find report");
        let mut result = ModelTurn {
            role: "tool".into(),
            tool_name: Some("web_search".into()),
            content: json!({"status":"succeeded","query":"q","results":[{"url":URL},{"url":"https://example.org/other"}]}).to_string(),
            ..Default::default()
        };
        web.observe(&mut result);
        let mut turns = vec![
            ModelTurn {
                discovered_tools: ["read_tool_guide", "web_search"].map(String::from).into(),
                ..Default::default()
            },
            result,
        ];
        let guide = RetryStep::current(&turns, &web);
        assert_eq!(guide.label(), "web_fetch_guide");
        assert!(guide.accepts(&[call(
            "read_tool_guide",
            json!({"branch":"web","tool":"web_fetch"})
        )]));
        assert!(!guide.accepts(&[call(
            "read_tool_guide",
            json!({"branch":"web","tool":"web_search"})
        )]));
        assert!(!guide.accepts(&[call("web_fetch", json!({"url":URL}))]));
        let retry = guide.request(&turns, &web, guide.instruction());
        let data: Value = serde_json::from_str(retry[1].content.lines().nth(1).unwrap()).unwrap();
        assert_eq!(data["webProgress"]["next"], "read_tool_guide");
        assert_eq!(data["webProgress"]["candidateUrl"], URL);
        assert_eq!(data["webProgress"]["goal"], "Find report");
        assert!(!retry[0].content.contains(URL));
        assert!(!retry[1].content.contains("/other"));
        assert_eq!(retry[0].discovered_tools, ["read_tool_guide".into()].into());
        assert_eq!(turns[0].discovered_tools.len(), 2);
        turns[0].discovered_tools.insert("web_fetch".into());
        let fetch = RetryStep::current(&turns, &web);
        assert_eq!(fetch.label(), "web_fetch");
        let exact = call("web_fetch", json!({"url":URL}));
        assert!(fetch.accepts(std::slice::from_ref(&exact)));
        assert!(!fetch.accepts(&[]));
        assert!(!fetch.accepts(&[exact.clone(), exact]));
        assert!(!fetch.accepts(&[call(
            "web_fetch",
            json!({"url":"https://example.org/other"})
        )]));
        assert!(!fetch.accepts(&[call("web_fetch", json!({"url":URL,"extra":1}))]));
        fetch.narrow(&mut turns);
        assert_eq!(turns[0].discovered_tools, ["web_fetch".into()].into());
        assert!(fetch.instruction().contains(URL));
        web.mark_mixed();
        assert!(!RetryStep::current(&turns, &web).reading());
    }

    #[test]
    fn retry_uses_the_last_successful_lookup_even_after_an_environment_check() {
        let web = WebTask::default();
        let mut turns = vec![ModelTurn {
            discovered_tools: ["read_tool_catalog", "read_tool_guide", "web_search"]
                .map(String::from)
                .into(),
            ..Default::default()
        }];
        let result = |name: &str, data: Value| ModelTurn {
            role: "tool".into(),
            tool_name: Some(name.into()),
            content: data.to_string(),
            ..Default::default()
        };
        turns.push(result(
            "read_prompt_document",
            json!({"status":"succeeded","item":"analysis"}),
        ));
        turns.push(result("check_environment", json!({"status":"succeeded"})));
        assert_eq!(RetryStep::current(&turns, &web).label(), "route");
        turns.push(result(
            "read_tool_catalog",
            json!({"status":"succeeded","branch":"web"}),
        ));
        assert_eq!(RetryStep::current(&turns, &web).label(), "choose_guide");
        turns.push(result(
            "read_tool_guide",
            json!({"status":"succeeded","tool":"web_search"}),
        ));
        assert!(RetryStep::current(&turns, &web)
            .instruction()
            .contains("web_search"));
        turns.push(result(
            "read_tool_guide",
            json!({"status":"error","tool":"unknown"}),
        ));
        assert_eq!(RetryStep::current(&turns, &web).label(), "continue");
    }

    #[test]
    fn failed_search_does_not_authorize_reading_a_url() {
        let mut web = WebTask::new("find");
        web.observe(&mut ModelTurn {
            tool_name: Some("web_search".into()),
            content: json!({"status":"error","results":[{"url":URL}]}).to_string(),
            ..Default::default()
        });
        assert!(web.pending_url().is_none());
    }
}
