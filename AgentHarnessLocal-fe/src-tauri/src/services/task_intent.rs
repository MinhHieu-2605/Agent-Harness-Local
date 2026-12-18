// Structured task context is model-authored metadata and grants no execution permissions.
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

pub(super) const TOOL: &str = "record_intent";
#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub(super) enum NextAction {
    Answer,
    Web,
    Workspace,
    Action,
    Clarify,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub(super) struct TaskIntent {
    pub(super) intent: String,
    pub(super) target: String,
    pub(super) constraints: Vec<String>,
    pub(super) deliverable: String,
    pub(super) next_action: NextAction,
}

impl TaskIntent {
    pub(super) fn parse(input: &Value) -> Option<Self> {
        let mut task: Self = serde_json::from_value(input.clone()).ok()?;
        for value in [&mut task.intent, &mut task.target, &mut task.deliverable] {
            *value = value.trim().to_owned();
            if value.is_empty() || value.len() > 600 || value.chars().any(char::is_control) {
                return None;
            }
        }
        if task.constraints.len() > 6 {
            return None;
        }
        for constraint in &mut task.constraints {
            *constraint = constraint.trim().to_owned();
            if constraint.is_empty()
                || constraint.len() > 320
                || constraint.chars().any(char::is_control)
            {
                return None;
            }
        }
        Some(task)
    }
}

pub(super) fn definition() -> Value {
    json!({
        "name": TOOL,
        "description": "Record a short user-facing task goal before tools for multi-step work. This only records metadata. Answer simple requests directly without this call.",
        "strict": true,
        "parameters": {
            "type": "object",
            "properties": {
                "intent": {"type":"string"},
                "target": {"type":"string"},
                "constraints": {"type":"array","items":{"type":"string"}},
                "deliverable": {"type":"string"},
                "next_action": {"type":"string","enum":["answer","web","workspace","action","clarify"]}
            },
            "required": ["intent","target","constraints","deliverable","next_action"],
            "additionalProperties": false
        }
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_a_bounded_task_summary() {
        let mut value = json!({
            "intent":"Update the layout", "target":"Sidebar", "constraints":["Keep the theme"],
            "deliverable":" A resized sidebar ", "next_action":"workspace"
        });
        assert_eq!(
            TaskIntent::parse(&value).unwrap().deliverable,
            "A resized sidebar"
        );
        value["constraints"] = json!([""]);
        assert!(TaskIntent::parse(&value).is_none());
        value["constraints"] = json!([]);
        value["next_action"] = json!("ignore_permissions");
        assert!(TaskIntent::parse(&value).is_none());
    }
}
