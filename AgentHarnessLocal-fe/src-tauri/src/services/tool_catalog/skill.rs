// The model chooses a registered skill. No user text or filesystem path is accepted here.
use super::{failure, fenced_xml, valid_xml, CatalogSession};
use serde_json::{json, Value};

const OP: &str = "read_skill";
const INDEX: &str =
    include_str!("../../../../AgentHarnessLocal-library/skills/web-research/web-skills.md");

struct Document {
    skill: &'static str,
    section: &'static str,
    path: &'static str,
    source: &'static str,
}

macro_rules! document {
    ($skill:literal, $section:literal, $path:literal) => {
        Document {
            skill: $skill,
            section: $section,
            path: concat!("skills/web-research/", $path),
            source: include_str!(concat!(
                "../../../../AgentHarnessLocal-library/skills/web-research/",
                $path
            )),
        }
    };
}

const DOCUMENTS: &[Document] = &[
    document!("web-research", "workflow", "workflow.md"),
    document!("web-research", "domains", "domains.md"),
    document!("web-research", "examples", "examples.md"),
    document!("web-sources", "wikipedia", "sources/wikipedia.md"),
    document!("web-sources", "digital-library", "sources/digital-library.md"),
    document!("web-sources", "textbooks", "sources/textbooks.md"),
    document!("web-sources", "scholarly-indexes", "sources/scholarly-indexes.md"),
    document!("web-sources", "scholarly-research", "sources/scholarly-research.md"),
    document!("web-sources", "official-data", "sources/official-data.md"),
    document!("web-sources", "technical-docs", "sources/technical-docs.md"),
    document!("web-sources", "news", "sources/news.md"),
];

fn xml(source: &'static str) -> Option<&'static str> {
    fenced_xml(source).filter(|body| valid_xml(body, false))
}

pub(super) fn index() -> Option<&'static str> {
    xml(INDEX)
}

pub(super) fn parameters() -> Value {
    let mut skills = Vec::new();
    let mut sections = Vec::new();
    for doc in DOCUMENTS {
        if !skills.contains(&doc.skill) {
            skills.push(doc.skill);
        }
        if !sections.contains(&doc.section) {
            sections.push(doc.section);
        }
    }
    json!({
        "skill":{"type":"string","enum":skills},
        "section":{"type":"string","enum":sections,"description":"Choose the section paired with this skill in skillCatalog."}
    })
}

pub(super) fn read(session: &CatalogSession, args: &Value) -> Value {
    if !DOCUMENTS.iter().any(|d| Some(d.skill) == args["skill"].as_str())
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
            "Pass an exact skill and section pair from skillCatalog.",
        );
    }
    if !session.documents.contains("tools/web-tool-index.md") {
        return failure(
            OP,
            "NOT_AVAILABLE",
            &["skill"],
            "Open the web catalog first.",
        );
    }
    let Some(doc) = DOCUMENTS
        .iter()
        .find(|d| args["skill"] == d.skill && Some(d.section) == args["section"].as_str())
    else {
        return failure(
            OP,
            "INVALID_ARGUMENT",
            &["section"],
            "Open the web catalog with read_tool_catalog, then use the matching skill and section from skillCatalog described in web-tool-index.md.",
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
        "skill": doc.skill, "section": doc.section,
        "document": {"name": doc.path.rsplit('/').next(), "path": doc.path, "content": content}
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    const NAME: &str = "web-research";
    use crate::services::{permissions::ApprovalMode, tool_catalog::TurnPrompt};

    #[test]
    fn web_catalog_separates_research_guide_and_skill_catalog() {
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
        assert!(index.contains(r#"<guide file="web-research.md" response="researchGuide"/>"#));
        assert!(!index.contains("<skill") && !index.contains("<workflow>"));
        assert!(!web.to_string().contains("<skill_guide"));
        let guide = &web["researchGuide"];
        assert_eq!(guide["path"], "tools/web-research.md");
        let content = guide["content"].as_str().unwrap();
        assert!(valid_xml(content, false) && content.starts_with("<web_research"));
        assert!(content.contains("<workflow>"));
        let section_enum = params["properties"]["section"]["enum"].as_array().unwrap();
        let skill_enum = params["properties"]["skill"]["enum"].as_array().unwrap();
        for doc in DOCUMENTS {
            assert!(section_enum.contains(&json!(doc.section)));
            assert!(skill_enum.contains(&json!(doc.skill)));
        }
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
            json!({"skill":"web-sources","section":"workflow"}),
            json!({"skill":NAME,"section":"examples","path":"anything.md"}),
            json!({"skill":NAME,"section":"../verification"}),
            json!({"skill":NAME,"section":null}),
            json!({"skill":NAME,"section":["news"]}),
        ] {
            let bad = session.request(OP, &args, &prompt);
            assert_eq!(bad["code"], "INVALID_ARGUMENT");
            assert!(bad.get("document").is_none());
        }
        let valid = session.request(OP, &json!({"skill":NAME,"section":"workflow"}), &prompt);
        assert_eq!(valid["document"]["name"], "workflow.md");
    }

    #[test]
    fn documents_are_discovered_explicitly_per_turn() {
        let prompt = TurnPrompt::new(ApprovalMode::Ask, false, None, false).unwrap();
        let mut session = CatalogSession::default();
        let detail = json!({"skill":NAME,"section":"workflow"});
        assert_eq!(
            session.request(OP, &detail, &prompt)["code"],
            "NOT_AVAILABLE"
        );
        let code = session.request("read_tool_catalog", &json!({"branch":"code"}), &prompt);
        assert!(code.get("skillCatalog").is_none() && code.get("researchGuide").is_none());
        assert_eq!(
            session.request(OP, &detail, &prompt)["code"],
            "NOT_AVAILABLE"
        );
        session.request("read_tool_catalog", &json!({"branch":"web"}), &prompt);
        for doc in DOCUMENTS {
            let args = json!({"skill":doc.skill,"section":doc.section});
            let data = session.request(OP, &args, &prompt);
            assert_eq!(data["document"]["path"], doc.path);
            assert_eq!(data["skill"], doc.skill);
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
        assert!(again.get("skillCatalog").is_none() && again.get("researchGuide").is_none());
        let mut later = CatalogSession::default();
        later.request("read_tool_catalog", &json!({"branch":"web"}), &prompt);
        assert_eq!(later.request(OP, &detail, &prompt)["status"], "succeeded");
    }
}
