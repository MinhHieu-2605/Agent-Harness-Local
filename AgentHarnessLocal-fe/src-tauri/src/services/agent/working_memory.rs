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
    ) -> Result<(), &'static str> {
        let mut card: Card = serde_json::from_value(input.clone())
            .map_err(|_| "Send exactly summary, next_action and refs (array of IDs).")?;
        for (value, limit) in [(&mut card.summary, 400), (&mut card.next_action, 220)] {
            *value = value.trim().to_owned();
            if value.is_empty()
                || value.chars().count() > limit
                || value.chars().any(char::is_control)
            {
                return Err("Use short, non-empty single lines for summary and next_action.");
            }
        }
        if card.refs.len() > 6
            || card
                .refs
                .iter()
                .enumerate()
                .any(|(i, id)| card.refs[..i].contains(id) || !known(id))
        {
            return Err("Select up to six distinct IDs present in the supplied references.");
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
}
