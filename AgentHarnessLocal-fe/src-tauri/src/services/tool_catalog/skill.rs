// The model chooses a registered skill. No user text or filesystem path is accepted here.
use super::{failure, fenced_xml, valid_xml, CatalogSession};
use serde_json::{json, Value};

const NAME: &str = "web-research";
const OP: &str = "read_skill";
const INDEX: &str =
    include_str!("../../../../AgentHarnessLocal-library/system-prompts/web/skills/web-skills.md");

struct Document {
    section: &'static str,
    path: &'static str,
    source: &'static str,
}

macro_rules! document {
    ($section:literal $(, $folder:literal)?) => {
        Document {
            section: $section,
            path: concat!("web/skills/", $($folder,)? $section, ".md"),
            source: include_str!(concat!(
                "../../../../AgentHarnessLocal-library/system-prompts/web/skills/",
                $($folder,)? $section, ".md"
            )),
        }
    };
}

const SECTIONS: &[Document] = &[
    document!("search-strategy"),
    document!("source-selection"),
    document!("content-extraction"),
    document!("verification"),
    document!("citation"),
    document!("error-recovery"),
    document!("news", "examples/"),
];

fn xml(source: &'static str) -> Option<&'static str> {
    fenced_xml(source).filter(|body| valid_xml(body, false))
}

pub(super) fn index() -> Option<&'static str> {
    xml(INDEX)
}

pub(super) fn parameters() -> Value {
    let sections: Vec<_> = SECTIONS.iter().map(|d| d.section).collect();
    json!({
        "skill":{"type":"string","enum":[NAME]},
        "section":{"type":"string","enum":sections,"description":"Choose one section from the web workflow."}
    })
}

pub(super) fn read(session: &CatalogSession, args: &Value) -> Value {
    if args["skill"] != NAME
        || !args.as_object().is_some_and(|fields| {
            fields
                .keys()
                .all(|k| matches!(k.as_str(), "skill" | "section"))
        })
    {
        return failure(
            OP,
            "INVALID_ARGUMENT",
            &["skill"],
            "Pass the skill listed in skillCatalog and one section from web-tool-index.md.",
        );
    }
    if !session.documents.contains("web/web-tool-index.md") {
        return failure(
            OP,
            "NOT_AVAILABLE",
            &["skill"],
            "Open the web catalog first.",
        );
    }
    let Some(doc) = SECTIONS
        .iter()
        .find(|d| Some(d.section) == args["section"].as_str())
    else {
        return failure(
            OP,
            "INVALID_ARGUMENT",
            &["section"],
            "Choose one section from web-tool-index.md and retry read_skill with both skill and section.",
        );
    };
    let Some(content) = xml(doc.source) else {
        return failure(
            OP,
            "UNKNOWN_DOCUMENT",
            &["skill"],
            "This document is unavailable. Use the web tool guides.",
        );
    };
    json!({
        "operation": OP, "status": "succeeded", "branch": "web",
        "skill": NAME, "section": doc.section,
        "document": {"name": doc.path.rsplit('/').next(), "path": doc.path, "content": content}
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::services::{permissions::ApprovalMode, tool_catalog::TurnPrompt};

    #[test]
    fn web_index_declares_skill_and_schema_requires_one_section() {
        let definition = super::super::definitions()
            .into_iter()
            .find(|d| d["name"] == OP)
            .unwrap();
        let params = &definition["parameters"];
        let required = params["required"].as_array().unwrap();
        assert_eq!(required.len(), 2);
        assert!(required.contains(&json!("skill")) && required.contains(&json!("section")));
        let prompt = TurnPrompt::new(ApprovalMode::Ask, false, None, false).unwrap();
        let mut session = CatalogSession::default();
        let web = session.request("read_tool_catalog", &json!({"branch":"web"}), &prompt);
        assert!(valid_xml(web["skillCatalog"].as_str().unwrap(), false));
        let index = web["document"]["content"].as_str().unwrap();
        assert!(index.contains(r#"<skill name="web-research" layer="2">"#));
        assert!(index.contains("<workflow>"));
        assert!(!web.to_string().contains("<skill_guide"));
        let sections: Vec<_> = SECTIONS.iter().map(|d| d.section).collect();
        assert!(index.contains(&format!(r#"<references sections="{}""#, sections.join(" "))));
        assert_eq!(params["properties"]["section"]["enum"], json!(sections));
        let missing = session.request(OP, &json!({"skill":NAME}), &prompt);
        assert_eq!(missing["code"], "INVALID_ARGUMENT");
        assert_eq!(missing["invalid_fields"], json!(["section"]));
        assert!(missing["correction"]
            .as_str()
            .unwrap()
            .contains("web-tool-index.md"));
        assert!(missing.get("document").is_none());
        for args in [
            json!({}),
            json!({"skill":"other","section":"news"}),
            json!({"skill":NAME,"section":"news","path":"anything.md"}),
            json!({"skill":NAME,"section":"../verification"}),
            json!({"skill":NAME,"section":null}),
            json!({"skill":NAME,"section":["news"]}),
        ] {
            let bad = session.request(OP, &args, &prompt);
            assert_eq!(bad["code"], "INVALID_ARGUMENT");
            assert!(bad.get("document").is_none());
        }
        let valid = session.request(OP, &json!({"skill":NAME,"section":"verification"}), &prompt);
        assert_eq!(valid["document"]["name"], "verification.md");
    }

    #[test]
    fn documents_are_discovered_explicitly_per_turn() {
        let prompt = TurnPrompt::new(ApprovalMode::Ask, false, None, false).unwrap();
        let mut session = CatalogSession::default();
        let detail = json!({"skill":NAME,"section":"verification"});
        assert_eq!(
            session.request(OP, &detail, &prompt)["code"],
            "NOT_AVAILABLE"
        );
        let code = session.request("read_tool_catalog", &json!({"branch":"code"}), &prompt);
        assert!(code.get("skillCatalog").is_none());
        assert_eq!(
            session.request(OP, &detail, &prompt)["code"],
            "NOT_AVAILABLE"
        );
        session.request("read_tool_catalog", &json!({"branch":"web"}), &prompt);
        for doc in SECTIONS {
            let args = json!({"skill":NAME,"section":doc.section});
            let data = session.request(OP, &args, &prompt);
            let folder = if doc.section == "news" { "examples/" } else { "" };
            assert_eq!(data["document"]["path"], format!("web/skills/{folder}{}.md", doc.section));
            assert_eq!(data["section"], doc.section);
            assert!(valid_xml(
                data["document"]["content"].as_str().unwrap(),
                false
            ));
            let second = session.request(OP, &args, &prompt);
            assert_eq!(second["status"], "already_read");
            assert!(second.get("document").is_none());
        }
        let again = session.request("read_tool_catalog", &json!({"branch":"web"}), &prompt);
        assert!(again.get("skillCatalog").is_none());
        let mut later = CatalogSession::default();
        later.request("read_tool_catalog", &json!({"branch":"web"}), &prompt);
        assert_eq!(later.request(OP, &detail, &prompt)["status"], "succeeded");
    }
}
