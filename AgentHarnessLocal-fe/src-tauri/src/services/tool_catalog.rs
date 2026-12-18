// Chỉ nhúng tài liệu đã đăng ký. Không mở đường dẫn do model cung cấp.
use serde_json::{json, Value};

pub(super) fn is_lookup(name: &str) -> bool {
    matches!(
        name,
        "get_environment" | "read_mode" | "read_tool_catalog" | "read_tool_guide"
    )
}

macro_rules! prompt {
    ($path:literal) => {
        xml(include_str!(concat!(
            "../../../AgentHarnessLocal-library/system-prompts/",
            $path,
            ".md"
        )))
    };
}

fn xml(markdown: &'static str) -> &'static str {
    markdown
        .split_once("```xml")
        .and_then(|(_, body)| body.split_once("```"))
        .expect("embedded prompt must contain an XML block")
        .0
        .trim()
}

pub(super) fn mode(code: bool) -> &'static str {
    if code {
        prompt!("modes/code-mode")
    } else {
        prompt!("modes/standard-mode")
    }
}

pub(super) fn root() -> &'static str {
    prompt!("query-analysis")
}

pub(super) fn definitions() -> Vec<Value> {
    let branch = json!({"type":"string","enum":["code","web"]});
    [
        ("read_mode","Read the mode returned by get_environment.",json!({"mode":{"type":"string","enum":["standard","code"]}})),
        ("read_tool_guide","Read a listed tool's guide before its first use in this turn.",json!({"branch":branch,"tool":{"type":"string"}})),
        ("read_tool_catalog","Choose web for public information or code for project work in either mode.",json!({"branch":branch})),
    ].into_iter().map(|(name,description,properties)| {
        let required: Vec<_> = properties.as_object().unwrap().keys().collect();
        json!({"name":name,"description":description,"strict":false,
            "parameters":{"type":"object","properties":properties,"required":required,"additionalProperties":false}})
    }).collect()
}

fn guide(branch: &str, tool: &str) -> Option<&'static str> {
    Some(match (branch, tool) {
        ("code", "code_mode") => prompt!("tools/code/code-mode"),
        ("code", "copy_file") => prompt!("tools/code/copy-file"),
        ("code", "create_directory") => prompt!("tools/code/create-directory"),
        ("code", "delete_file") => prompt!("tools/code/delete-file"),
        ("code", "edit_file") => prompt!("tools/code/edit-file"),
        ("code", "list_files") => prompt!("tools/code/list-files"),
        ("code", "read_file") => prompt!("tools/code/read-file"),
        ("code", "record_intent") => prompt!("tools/code/record-intent"),
        ("code", "run_command") => prompt!("tools/code/run-command"),
        ("code", "search_files") => prompt!("tools/code/search-files"),
        ("code", "write_file") => prompt!("tools/code/write-file"),
        ("web", "web_api") => prompt!("tools/web/web-api"),
        ("web", "web_browser") => prompt!("tools/web/web-browser"),
        ("web", "web_fetch") => prompt!("tools/web/web-fetch"),
        ("web", "web_inspect") => prompt!("tools/web/web-inspect"),
        ("web", "web_search") => prompt!("tools/web/web-search"),
        _ => return None,
    })
}

pub(super) fn valid(name: &str, args: &Value) -> bool {
    let Some(fields) = args.as_object() else {
        return false;
    };
    match (name, fields.len()) {
        ("get_environment", 0) => true,
        ("read_mode", 1) => matches!(args["mode"].as_str(), Some("standard" | "code")),
        ("read_tool_catalog", 1) => matches!(args["branch"].as_str(), Some("web" | "code")),
        ("read_tool_guide", 2) => args["branch"]
            .as_str()
            .zip(args["tool"].as_str())
            .is_some_and(|(b, t)| guide(b, t).is_some()),
        _ => false,
    }
}

fn available(tool: &str, code: bool) -> bool {
    code || tool != "code_mode"
}

fn index(code: bool, project: bool) -> String {
    let mut contents = prompt!("tools/code-tool-index").to_owned();
    for tool in [
        "code_mode",
        "copy_file",
        "delete_file",
        "run_command",
        "list_files",
        "read_file",
        "search_files",
        "write_file",
        "edit_file",
        "create_directory",
    ] {
        if !project || !available(tool, code) {
            if let Some(start) = contents.find(&format!("<tool name=\"{tool}\"")) {
                let end = contents[start..]
                    .find("</tool>")
                    .expect("embedded tool tag");
                contents.replace_range(start..start + end + 7, "");
            }
        }
    }
    contents
}

// Nhận diện tài liệu theo đường dẫn đã đăng ký.
pub(super) fn document_path(args: &Value) -> String {
    if let Some(mode) = args["mode"].as_str() {
        return format!("modes/{mode}-mode.md");
    }
    let branch = args["branch"].as_str().unwrap_or_default();
    match args["tool"].as_str() {
        Some(tool) => format!("tools/{branch}/{}.md", tool.replace('_', "-")),
        None => format!("tools/{branch}-tool-index.md"),
    }
}

fn failure(code: &str, field: &str, error: &str) -> Value {
    json!({"status":"error","code":code,"fields":[field],"error":error,"instruction":error})
}

fn command(name: &str, arguments: Value) -> Value {
    json!({"name":name,"arguments":arguments})
}

pub(super) fn lookup(name: &str, args: &Value, code: bool, project: bool) -> Value {
    if !valid(name, args) || name == "get_environment" {
        return failure(
            "INVALID_TOOL_ARGUMENTS",
            "arguments",
            "Check the current document request.",
        );
    }
    let active = if code { "code" } else { "standard" };
    let branch = args["branch"].as_str().unwrap_or_default();
    let (content, mut result) = match name {
        "read_mode" => {
            if args["mode"] != active {
                return failure("MODE_MISMATCH", "mode", "Read the active mode only.");
            }
            (
                mode(code).to_owned(),
                json!({"mode":active,"next_action":{"name":"read_tool_catalog","description":"Read the catalog relevant to the task."}}),
            )
        }
        "read_tool_catalog" => {
            let contents = if branch == "web" {
                prompt!("tools/web-tool-index").to_owned()
            } else {
                index(code, project)
            };
            (
                contents,
                json!({"branch":branch,"next_action":{"name":"read_tool_guide"}}),
            )
        }
        _ => {
            let tool = args["tool"].as_str().unwrap();
            if !project && branch == "code" && tool != super::task_intent::TOOL {
                return failure(
                    "PROJECT_REQUIRED",
                    "tool",
                    "This tool requires a selected project.",
                );
            }
            if !available(tool, code) {
                return failure(
                    "TOOL_UNAVAILABLE",
                    "tool",
                    "Choose an available tool in the current mode.",
                );
            }
            (
                guide(branch, tool).unwrap().to_owned(),
                json!({"branch":branch,"tool":tool}),
            )
        }
    };
    let path = document_path(args);
    result["status"] = json!("success");
    result["document"] = json!({"name":path.rsplit('/').next(),"path":path,"content":content});
    result
}

// Trạng thái tra cứu chỉ tồn tại trong một lượt. Không lấy quyền từ tham số của model.
#[derive(Clone, Debug, Default)]
pub(crate) struct CatalogSession {
    documents: std::collections::HashSet<String>,
}

impl CatalogSession {
    pub(crate) fn request(
        &mut self,
        name: &str,
        args: &Value,
        code: bool,
        policy: &super::permissions::AgentPolicyKey,
    ) -> Value {
        if !valid(name, args) {
            return failure(
                "INVALID_TOOL_ARGUMENTS",
                "arguments",
                "Check the request schema.",
            );
        }
        let project = policy.project_id.is_some();
        if name == "get_environment" {
            let active = if code { "code" } else { "standard" };
            return json!({"status":"success","local_time":chrono::Local::now().to_rfc3339(),"environment":{"mode":active,"approval_mode":policy.mode,"project_selected":project},
                "next_action":{"name":"read_mode","description":"Read the current mode instructions.",
                "command":command("read_mode",json!({"mode":active}))}});
        }
        let result = lookup(name, args, code, project);
        if result["status"] == "success" {
            let path = document_path(args);
            if !self.documents.insert(path.clone()) {
                return json!({"status":"already_read","path":path,"repeatSkipped":true});
            }
        }
        result
    }

    pub(crate) fn reset_mode(&mut self) {
        self.documents.retain(|path| {
            path.starts_with("tools/web/")
                || (path.starts_with("tools/code/") && path != "tools/code/code-mode.md")
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn registered_operations_match_the_integration_contract() {
        let contract = prompt!("routing-contract");
        let names: Vec<_> = contract
            .split("<operation name=\"")
            .skip(1)
            .map(|entry| entry.split('"').next().unwrap())
            .collect();
        let schemas = definitions();
        assert_eq!(names.len(), schemas.len());
        for name in names {
            assert!(is_lookup(name) && schemas.iter().any(|schema| schema["name"] == name));
        }
        assert!(!root().contains("<routing_contract>"));
    }

    #[test]
    fn catalog_resolves_registered_guides_in_each_mode() {
        for code in [false, true] {
            for branch in ["code", "web"] {
                let response = lookup("read_tool_catalog", &json!({"branch":branch}), code, true);
                let index = response["document"]["content"].as_str().unwrap();
                for tag in index.split("<tool name=\"").skip(1) {
                    let name = tag.split('"').next().unwrap();
                    let detail = lookup(
                        "read_tool_guide",
                        &json!({"branch":branch,"tool":name}),
                        code,
                        true,
                    );
                    assert!(detail["document"]["content"]
                        .as_str()
                        .unwrap()
                        .contains(&format!("<tool_guide name=\"{name}\"")));
                }
                if branch == "code" {
                    assert_eq!(index.contains("name=\"code_mode\""), code);
                    for tool in ["list_files", "search_files", "copy_file", "delete_file", "run_command"] {
                        assert!(index.contains(&format!("name=\"{tool}\"")));
                    }
                }
            }
        }
    }

    #[test]
    fn catalog_rejects_unknown_paths_wrong_branches_and_mode_changes() {
        for (name, args) in [
            (
                "read_tool_guide",
                json!({"branch":"code","tool":"../query-analysis"}),
            ),
            (
                "read_tool_guide",
                json!({"branch":"web","tool":"read_file"}),
            ),
            ("read_mode", json!({"mode":"standard","path":"."})),
            ("get_environment", json!({"approval_mode":"full"})),
            ("read_tool_catalog", json!({"branch":"invalid"})),
            ("read_tool_catalog", json!({"branch":"web","level":2})),
            (
                "read_tool_catalog",
                json!({"branch":"web","purpose":"verify"}),
            ),
            ("tool_catalog", json!({"action":"get_environment"})),
        ] {
            assert!(!valid(name, &args));
        }
        assert_eq!(
            lookup("read_mode", &json!({"mode":"code"}), false, true)["status"],
            "error"
        );
        assert_eq!(
            lookup(
                "read_tool_guide",
                &json!({"branch":"code","tool":"code_mode"}),
                false,
                true
            )["status"],
            "error"
        );
    }
}
