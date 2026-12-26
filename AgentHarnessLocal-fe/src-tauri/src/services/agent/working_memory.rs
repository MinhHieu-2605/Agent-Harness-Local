// Public handoff only. A model may reference facts but cannot create execution records.
use serde::{Deserialize, Serialize};
use serde_json::Value;

pub(super) const WRITE: &str = "update_memory";

#[derive(Clone, Debug, Deserialize, Serialize, Default, PartialEq)]
#[serde(deny_unknown_fields)]
pub(super) struct Card {
    pub summary: String,
    pub next_action: String,
    pub refs: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub plan: Vec<String>,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub expected_output: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub missing: String,
}

#[derive(Clone, Default)]
pub(super) struct WorkingMemory {
    pub step: usize,
    pub card: Card,
}

impl WorkingMemory {
    pub fn replace(
        &mut self,
        input: &Value,
        known: impl Fn(&str) -> bool,
    ) -> Result<(), String> {
        const FIELDS: &[&str] = &["summary", "next_action", "refs", "plan", "expected_output", "missing"];
        if let Some(field) = input.as_object().and_then(|obj| obj.keys().find(|key| !FIELDS.contains(&key.as_str()))) {
            // Keep arbitrary argument keys bounded and printable in the model retry.
            let label = field.chars().take(48).filter(|c| c.is_ascii_alphanumeric() || *c == '_').collect::<String>();
            return Err(format!("Remove unsupported field {label:?}. Call update_memory once with summary, next_action and refs. Optional fields: plan, expected_output, missing."));
        }
        let mut card: Card = serde_json::from_value(input.clone())
            .map_err(|_| "Send summary, next_action and refs. Use a list of strings for plan and text for expected_output and missing.")?;
        for (value, limit) in [(&mut card.summary, 400), (&mut card.next_action, 220)] {
            *value = value.trim().to_owned();
            if value.is_empty()
                || value.chars().count() > limit
                || value.chars().any(char::is_control)
            {
                return Err("Use short, non-empty single lines for summary and next_action.".into());
            }
        }
        if card.refs.len() > 6
            || card
                .refs
                .iter()
                .enumerate()
                .any(|(i, id)| card.refs[..i].contains(id) || !known(id))
        {
            return Err("Select up to six distinct IDs present in the supplied references.".into());
        }
        if input.get("plan").is_none() {
            card.plan.clone_from(&self.card.plan);
        }
        if input.get("expected_output").is_none() {
            card.expected_output.clone_from(&self.card.expected_output);
        }
        if card.plan.len() > 8
            || card.plan.iter().any(|step| {
                step.trim().is_empty()
                    || step.chars().count() > 180
                    || step.chars().any(char::is_control)
            })
            || card.expected_output.chars().count() > 400
            || card.missing.chars().count() > 300
        {
            return Err("Use up to 8 short plan steps, expected_output up to 400 characters and missing up to 300.".into());
        }
        if card.plan.is_empty() != card.expected_output.trim().is_empty()
            || (!self.card.plan.is_empty() && card.plan.is_empty())
        {
            return Err("Keep a nonempty plan and expected_output together.".into());
        }
        self.card = card;
        self.step += 1;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn working_card_rejects_invalid_changes_atomically() {
        let mut task = WorkingMemory::default();
        let valid = json!({"summary":"Đọc bài", "next_action":"Đối chiếu", "refs":["E1"]});
        task.replace(&valid, |id| id == "E1").unwrap();
        for (key, value) in [
            ("refs", json!(["E1", "E1"])),
            ("summary", json!("a".repeat(401))),
            ("refs", json!(["E2"])),
            ("next_action", json!(" ")),
            ("next_action", json!("a\nb")),
            ("readUrls", json!(["https://example.org"])),
            ("role", json!("system")),
        ] {
            let mut bad = valid.clone();
            bad[key] = value;
            assert!(task.replace(&bad, |id| id == "E1").is_err());
            assert_eq!(task.step, 1);
            assert_eq!(json!(task.card), valid);
        }
    }

    #[test]
    fn plan_survives_updates_and_rejects_partial_replacement() {
        let mut task = WorkingMemory::default();
        let mut input = json!({"summary":"scope","next_action":"search","refs":[],
            "plan":["search","read"],"expected_output":"timeline"});
        task.replace(&input, |_| false).unwrap();
        task.replace(
            &json!({"summary":"found","next_action":"read","refs":["S1"]}),
            |id| id == "S1",
        )
        .unwrap();
        assert_eq!(task.card.plan, ["search", "read"]);
        assert_eq!(task.card.expected_output, "timeline");
        input["plan"] = json!([]);
        assert!(task.replace(&input, |_| false).is_err());
        assert_eq!(task.step, 2);
    }
}
