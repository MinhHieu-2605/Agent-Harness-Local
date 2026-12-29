// Chỉ nhúng tài liệu đã đăng ký. Không mở đường dẫn do model cung cấp.
mod skill;
use super::models::chat_types::PromptDocument;
use super::permissions::{ssh_command_decision, ApprovalMode, Decision};
use quick_xml::{events::Event, Reader};
use serde_json::{json, Value};
use std::collections::HashSet;

pub(super) const INITIAL_LOOKUPS: [&str; 3] = ["check_environment", "read_prompt_document", super::agent::execution_memory::READ];

pub(super) fn is_lookup(name: &str) -> bool {
    matches!(
        name,
        "check_environment" | "read_prompt_document" | "read_tool_catalog" | "read_tool_guide" | "read_skill" | super::agent::execution_memory::READ | super::agent::execution_memory::WRITE_NOTE
            | super::history_memory::SEARCH | super::history_memory::READ | super::history_memory::SAVE
    )
}

macro_rules! prompt {
    ($path:literal) => {
        fenced_xml(include_str!(concat!(
            "../../../AgentHarnessLocal-library/system-prompts/",
            $path,
            ".md"
        )))
    };
}

fn fenced_xml(markdown: &'static str) -> Option<&'static str> {
    markdown
        .split_once("```xml")
        .and_then(|(_, body)| body.split_once("```"))
        .map(|(body, _)| body.trim())
        .filter(|body| !body.is_empty())
}

// Kiểm tra số phần tử gốc và cấu trúc XML trước khi gửi nội dung đã nhúng.
fn valid_xml(content: &str, fragments: bool) -> bool {
    let mut reader = Reader::from_str(content);
    let mut depth = 0usize;
    let mut roots = 0;
    loop {
        match reader.read_event() {
            Ok(Event::Start(tag)) => {
                if tag.attributes().any(|attribute| attribute.is_err()) {
                    return false;
                }
                roots += usize::from(depth == 0);
                depth += 1;
            }
            Ok(Event::Empty(tag)) => {
                if tag.attributes().any(|attribute| attribute.is_err()) {
                    return false;
                }
                roots += usize::from(depth == 0);
            }
            Ok(Event::End(_)) if depth > 0 => depth -= 1,
            Ok(Event::Text(text)) if depth == 0 => {
                if !text.xml10_content().trim().is_empty() {
                    return false;
                }
            }
            Ok(Event::Eof) => return depth == 0 && roots > 0 && (fragments || roots == 1),
            Ok(Event::DocType(_) | Event::End(_)) | Err(_) => return false,
            Ok(_) => {}
        }
    }
}

struct DocumentCheck {
    item: &'static str,
    path: &'static str,
    content: Option<&'static str>,
}

fn check_document(
    item: &'static str,
    path: &'static str,
    content: Option<&'static str>,
) -> DocumentCheck {
    DocumentCheck {
        item,
        path,
        content: content.filter(|xml| valid_xml(xml, false)),
    }
}

#[cfg(test)]
pub(super) fn root() -> &'static str {
    prompt!("system-root").unwrap()
}

const SSH_SCOPE: &str = "The SSH server is independent of the local project. For connection status use ssh_status. For remote files call list_ssh_files with path=. or read_ssh_file with a relative path. These tools use the SSH session assigned to this turn. Public web tools are available separately.";
const SSH_EXEC_SCOPE: &str = " For shell tasks on this server, call run_ssh_command with a command string. Each command runs in a fresh remote shell from the SSH login directory with no interactive input. Use cd in the same command when needed. A local project is unnecessary.";
const SSH_INSPECTION: &str = concat!(
    "To identify deployed web applications, use read-only SSH checks for enabled web or reverse proxy routes and match upstreams to listeners or containers. ",
    "For Nginx, adapt this example to gather both kinds of evidence in one read-only call: ",
    r#"`printf '%s\n' '[routes]'; grep -Eh '^[[:space:]]*(server_name|listen|proxy_pass)[[:space:]]' /etc/nginx/sites-enabled/* | head -n 30; "#,
    r#"printf '%s\n' '[listeners]'; ss -lntp | head -n 30`. "#,
    "Distinguish configured routes from observed running upstreams. Do not reload services to inspect them. ",
    "Only for a broad inventory of running projects, check services, containers, and listening ports in one call. ",
    "For a specific workload use the relevant targeted check instead. Broad Linux inventory example: `",
    r#"printf '%s\n' '[services]'; if [ -x "$(command -v systemctl)" ]; then systemctl list-units --type=service --state=running --no-pager --no-legend | head -n 20; else echo 'systemctl unavailable'; fi; "#,
    r#"printf '%s\n' '[containers]'; if [ -x "$(command -v docker)" ]; then docker ps --format '{{.Names}} {{.Image}} {{.Ports}}' | head -n 20; elif [ -x "$(command -v podman)" ]; then podman ps --format '{{.Names}} {{.Image}} {{.Ports}}' | head -n 20; else echo 'container CLI unavailable'; fi; "#,
    r#"printf '%s\n' '[ports]'; if [ -x "$(command -v ss)" ]; then ss -lntup | head -n 21; else echo 'ss unavailable'; fi`. "#,
    "Keep output brief and avoid full process dumps. Use more targeted checks only when needed. ",
    "Report confirmed projects and any missing evidence. Answer in the latest user request's language, ",
    "regardless of the tool output or prior replies. Vietnamese request: trả lời bằng tiếng Việt."
);

pub(super) struct TurnPrompt {
    environment: Value,
    title: String,
    root: &'static str,
    document_checks: [DocumentCheck; 4],
}

impl TurnPrompt {
    pub(super) fn new(
        approval: ApprovalMode,
        project: bool,
        title: Option<&str>,
        code: bool,
    ) -> Option<Self> {
        let root = prompt!("system-root").filter(|xml| valid_xml(xml, true))?;
        let (project_path, project_xml) = if project {
            ("modes/project/project.md", prompt!("modes/project/project"))
        } else {
            (
                "modes/project/no-project.md",
                prompt!("modes/project/no-project"),
            )
        };
        let (approval, approval_path, approval_xml) = match approval {
            ApprovalMode::Ask => (
                "ask",
                "modes/approval/ask.md",
                prompt!("modes/approval/ask"),
            ),
            ApprovalMode::Assisted => (
                "assisted",
                "modes/approval/assisted.md",
                prompt!("modes/approval/assisted"),
            ),
            ApprovalMode::Full => (
                "full",
                "modes/approval/full.md",
                prompt!("modes/approval/full"),
            ),
        };
        let now = chrono::Local::now();
        let title = title
            .unwrap_or_default()
            .chars()
            .filter(|c| !c.is_control() && !matches!(c, '\u{fffe}' | '\u{ffff}'))
            .collect::<String>()
            .replace('&', "&amp;")
            .replace('<', "&lt;")
            .replace('>', "&gt;");
        Some(Self {
            environment: json!({
                "mode": if code { "code" } else { "standard" },
                "approval_mode": approval, "project_selected": project,
                "project_root": if project { "." } else { "" },
                "current_date": now.format("%Y-%m-%d").to_string(),
                "timezone": format!("UTC{}", now.format("%:z")),
            }),
            title,
            root,
            document_checks: [
                Self::mode_document(code),
                check_document("project", project_path, project_xml),
                check_document("approval", approval_path, approval_xml),
                check_document("analysis", "query-analysis.md", prompt!("query-analysis")),
            ],
        })
    }

    fn mode_document(code: bool) -> DocumentCheck {
        if code {
            check_document("mode", "modes/code-mode.md", prompt!("modes/code-mode"))
        } else {
            check_document(
                "mode",
                "modes/standard-mode.md",
                prompt!("modes/standard-mode"),
            )
        }
    }

    pub(super) fn set_ssh(&mut self, name: &str, connected: bool, code_mode: bool, mode: ApprovalMode) {
        self.environment["execution_target"] = json!("ssh");
        self.environment["ssh_server"] = json!(name);
        let access = code_mode.then(|| ssh_command_decision(mode));
        self.environment["ssh_access"] = json!(match access {
            Some(Decision::Allow) => "command_allowed",
            Some(Decision::ApprovalRequired) => "command_with_approval",
            _ => "read_only",
        });
        if code_mode {
            self.environment["ssh_inspection"] = json!(SSH_INSPECTION);
        }
        self.set_ssh_connected(connected);
    }

    pub(super) fn set_ssh_connected(&mut self, connected: bool) {
        self.environment["ssh_status"] = json!(if connected { "connected" } else { "disconnected" });
    }

    fn ssh_scope(&self) -> String {
        match self.environment["ssh_access"].as_str() {
            Some("command_with_approval") => format!("{SSH_SCOPE}{SSH_EXEC_SCOPE} Each command requires user approval in Chat."),
            Some("command_allowed") => format!("{SSH_SCOPE}{SSH_EXEC_SCOPE} The selected approval mode permits commands without per-command confirmation."),
            _ => format!("{SSH_SCOPE} This scope is read only."),
        }
    }

    fn environment_document(&self) -> PromptDocument {
        let mut output = String::from("<runtime_environment>\n");
        for (key, value) in self.environment.as_object().unwrap() {
            let value = value
                .as_str()
                .map(str::to_owned)
                .unwrap_or_else(|| value.to_string());
            let value = value.chars()
                .filter(|c| !c.is_control() && !matches!(c, '\u{fffe}' | '\u{ffff}'))
                .collect::<String>().replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;");
            output.push_str(&format!("  <{key}>{value}</{key}>\n"));
        }
        let scope = if self.environment["execution_target"] == "ssh" { self.ssh_scope() } else {
            "A selected project is required for project files, commands, and code_mode only. Public web tools work in both modes without a project. For public information, open query-analysis.md with read_prompt_document and item=analysis.".into()
        };
        output.push_str(&format!("  <project_name>{}</project_name>\n  <tool_scope>{scope}</tool_scope>\n</runtime_environment>", self.title));
        PromptDocument {
            path: "runtime_environment".into(),
            output,
            id: Some("environment".into()),
            status: None,
            code: None,
            activity_id: None,
        }
    }

    pub(super) fn snapshot(&self) -> Vec<PromptDocument> {
        let root = PromptDocument {
            path: "system-root.md".into(),
            output: self.root.into(),
            id: Some("root".into()),
            status: None,
            code: None,
            activity_id: None,
        };
        vec![root, self.environment_document()]
    }

    pub(super) fn instruction(&self) -> String {
        self.snapshot()
            .into_iter()
            .map(|doc| doc.output)
            .collect::<Vec<_>>()
            .join("\n\n")
    }

    fn valid_document(&self, index: usize) -> bool {
        self.document_checks[index].content.is_some()
    }

    pub(super) fn project_available(&self) -> bool {
        self.environment["project_selected"] == true && self.valid_document(1)
    }

    pub(super) fn code_available(&self) -> bool {
        self.environment["mode"] == "code" && self.valid_document(0) && self.project_available()
    }

    pub(super) fn allows_action(&self, name: &str) -> bool {
        if !self.valid_document(3) {
            return false;
        }
        match name {
            "record_intent" => true,
            "code_mode" => self.code_available() && self.valid_document(2),
            "run_command" => {
                self.valid_document(0) && self.project_available() && self.valid_document(2)
            }
            "write_file" | "edit_file" | "copy_file" | "delete_file" | "create_directory" => {
                self.project_available() && self.valid_document(2)
            }
            _ => super::web_research::is_tool(name) || self.project_available(),
        }
    }

    pub(super) fn fallback(&mut self, activity_id: &str) -> PromptDocument {
        self.environment["mode"] = json!("standard");
        if self.environment["execution_target"] == "ssh" {
            self.environment["ssh_access"] = json!("read_only");
            self.environment.as_object_mut().unwrap().remove("ssh_inspection");
        }
        self.document_checks[0] = Self::mode_document(false);
        let mut doc = self.environment_document();
        doc.id = Some(format!("{activity_id}:environment"));
        doc.activity_id = Some(activity_id.to_owned());
        doc
    }

    fn lookup_document(&self, args: &Value) -> Value {
        const OPERATION: &str = "read_prompt_document";
        let Some(doc) = args["item"].as_str()
            .filter(|_| args.as_object().is_some_and(|fields| fields.len() == 1))
            .and_then(|item| self.document_checks.iter().find(|doc| doc.item == item))
        else {
            return failure(OPERATION, "INVALID_ARGUMENT", &["item"], "Use analysis, mode, project, or approval.");
        };
        let Some(content) = doc.content else {
            return failure(OPERATION, "UNKNOWN_DOCUMENT", &["item"], "The selected prompt document is invalid or missing.");
        };
        let mut result = json!({
            "status": "succeeded", "operation": OPERATION, "item": doc.item,
            "document": {"name": doc.path.rsplit('/').next(), "path": doc.path, "content": content},
        });
        if doc.item == "analysis" {
            result["nextAction"] = if self.environment["execution_target"] == "ssh" {
                json!(self.ssh_scope())
            } else {
                json!("Apply the guide to the original request. Call write_execution_note with the expected output and next action. You may include the next call in the same batch after the note. For web research use read_tool_catalog with branch=web. For project tools use branch=code.")
            };
        }
        result
    }

    fn report(&self) -> Value {
        let loaded: Vec<_> = self
            .document_checks
            .iter()
            .map(|doc| {
                let mut entry = json!({"item": doc.item, "file": doc.path, "ok": doc.content.is_some()});
                if doc.content.is_none() {
                    entry["code"] = json!("UNKNOWN_DOCUMENT");
                }
                entry
            })
            .collect();
        let mut report = json!({"status":"succeeded","operation":"check_environment","environment":self.environment,"loaded":loaded});
        if self.environment["execution_target"] == "ssh" {
            report["nextAction"] = json!(self.ssh_scope());
        } else if self.environment["project_selected"] == false && self.valid_document(3) {
            report["nextAction"] = json!(r#"Public web tools are available in both modes without a project. For public information call read_prompt_document with {"item":"analysis"} first, then use the web catalog. Ask to select a project only for project work."#);
        }
        report
    }
}

// Explicit option on a model-selected web catalog. Never infer it from chat text.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum WebVerification {
    Recheck,
    Independent,
}

impl WebVerification {
    pub(crate) fn from_catalog(data: &Value) -> Option<Self> {
        if data["branch"] != "web" { return None; }
        match data["verification"].as_str()? {
            "recheck" => Some(Self::Recheck),
            "independent" => Some(Self::Independent),
            _ => None,
        }
    }
}

pub(super) fn definitions() -> Vec<Value> {
    let branch = json!({"type":"string","enum":["code","web"]});
    [
        ("read_prompt_document","Call with item=analysis first to check a previous answer, confirm a fact, research the web or work on a project. Use other guides only as needed.",json!({"item":{"type":"string","enum":["analysis","mode","project","approval"]}})),
        ("check_environment","Check session mode, project, approval, and document validation.",json!({})),
        (super::agent::execution_memory::READ,"Read earlier tool actions from this turn. Level 1 lists headings, level 2 opens action_id, and level 3 reads the result at log_ref.",json!({
            "level":{"type":"integer","enum":[1,2,3]},
            "before":{"type":"integer","minimum":0},
            "action_id":{"type":"string","maxLength":128},
            "log_ref":{"type":"string","maxLength":128},
            "offset":{"type":"integer","minimum":0}
        })),
        (super::agent::execution_memory::WRITE_NOTE,"Save a short visible work note for this turn before the next action. Record the expected answer, optional progress, and the next tool and purpose. Use tool=answer before composing the final answer.",json!({
            "expected_output":{"type":"string","maxLength":512},
            "progress":{"type":"string","maxLength":512},
            "next_action":{"type":"object","properties":{
                "tool":{"type":"string","maxLength":80},
                "purpose":{"type":"string","maxLength":384},
                "arguments":{"type":"object"}
            },"required":["tool","purpose"],"additionalProperties":false}
        })),
        ("read_skill","Open one web workflow, source guide, domain skill or example. Use the skill and section pair from skillCatalog.",skill::parameters()),
        ("read_tool_guide","Read the chosen tool guide before first use.",json!({"branch":branch,"tool":{"type":"string"}})),
        ("read_tool_catalog","Choose web for public information or code for project work in either mode.",json!({
            "branch":branch,
            "verification":{"type":"string","enum":["recheck","independent"],
                "description":"Omit for new research. Only for a prior answer: recheck its claim, or use independent if the user requests another site."}
        })),
    ].into_iter().map(|(name,description,properties)| {
        let required: Vec<_> = properties.as_object().unwrap().keys()
            .filter(|key| !matches!(key.as_str(), "verification" | "level" | "before" | "action_id" | "log_ref" | "offset" | "progress")).collect();
        json!({"name":name,"description":description,"strict":false,
            "parameters":{"type":"object","properties":properties,"required":required,"additionalProperties":false}})
    }).collect()
}

fn guide(branch: &str, tool: &str) -> Option<&'static str> {
    match (branch, tool) {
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
        _ => None,
    }
}

fn valid(name: &str, args: &Value) -> bool {
    let count = args.as_object().map(|fields| fields.len());
    let branch = matches!(args["branch"].as_str(), Some("web" | "code"));
    match (name, count) {
        ("check_environment", Some(0)) => true,
        ("read_tool_catalog", Some(1)) => branch,
        ("read_tool_catalog", Some(2)) => WebVerification::from_catalog(args).is_some(),
        ("read_tool_guide", Some(2)) => {
            branch && args["tool"].as_str().is_some_and(|name| !name.is_empty())
        }
        _ => false,
    }
}

fn index(branch: &str, allowed: impl Fn(&str) -> bool) -> Option<String> {
    let raw = if branch == "web" {
        prompt!("tools/web-tool-index")
    } else {
        prompt!("tools/code-tool-index")
    };
    let mut contents = raw.filter(|xml| valid_xml(xml, false))?.to_owned();
    let mut cursor = 0;
    while let Some(start) = contents[cursor..]
        .find("<tool name=\"")
        .map(|start| start + cursor)
    {
        let end = contents[start..].find("</tool>")? + start + "</tool>".len();
        let name = contents[start + "<tool name=\"".len()..end]
            .split_once('"')?
            .0;
        if allowed(name) {
            cursor = end;
        } else {
            contents.replace_range(start..end, "");
            cursor = start;
        }
    }
    Some(contents)
}

fn failure(operation: &str, code: &str, fields: &[&str], correction: &str) -> Value {
    json!({"status":"error","operation":operation,"code":code,"invalid_fields":fields,"correction":correction})
}

pub(super) fn document_lookup(name: &str, args: &Value, allowed: impl Fn(&str) -> bool) -> Value {
    if !valid(name, args) {
        let fields: &[&str] = match name {
            "read_tool_catalog" if args.get("verification").is_some() => {
                return failure(name, "INVALID_ARGUMENT", &["branch", "verification"],
                    "Use verification=recheck or independent only with branch=web. Otherwise omit verification.");
            }
            "read_tool_catalog" => &["branch"],
            "read_tool_guide" => &["branch", "tool"],
            _ => &[],
        };
        return failure(
            name,
            "INVALID_ARGUMENT",
            fields,
            "Use only the arguments declared for this operation.",
        );
    }
    let branch = args["branch"].as_str().unwrap();
    let mut result = json!({"status":"succeeded","operation":name,"branch":branch});
    let (path, contents) = if name == "read_tool_catalog" {
        if branch == "web" {
            let Some(guide) = prompt!("tools/web-research").filter(|xml| valid_xml(xml, false)) else {
                return failure(name, "INTERNAL", &[], "The web research guide could not be loaded.");
            };
            result["researchGuide"] = json!({
                "name": "web-research.md", "path": "tools/web-research.md", "content": guide
            });
            if let Some(index) = skill::index() {
                result["skillCatalog"] = json!(index);
            }
        }
        if let Some(mode) = args.get("verification") {
            result["verification"] = mode.clone();
        }
        (
            format!("tools/{branch}-tool-index.md"),
            index(branch, &allowed),
        )
    } else {
        let tool = args["tool"].as_str().unwrap();
        let Some(content) = guide(branch, tool).filter(|xml| valid_xml(xml, false)) else {
            return failure(
                name,
                "UNKNOWN_DOCUMENT",
                &["tool"],
                "Use a tool listed in the selected catalog.",
            );
        };
        if !allowed(tool) {
            return failure(
                name,
                "NOT_AVAILABLE",
                &["tool"],
                "Choose a tool available in the current session.",
            );
        }
        result["tool"] = json!(tool);
        (
            format!("tools/{branch}/{}.md", tool.replace('_', "-")),
            Some(content.to_owned()),
        )
    };
    let Some(contents) = contents else {
        return failure(
            name,
            "INTERNAL",
            &[],
            "Tell the user the catalog could not be loaded.",
        );
    };
    result["document"] = json!({"name":path.rsplit('/').next(),"path":path,"content":contents});
    result
}

// Trạng thái tra cứu chỉ tồn tại trong một lượt.
#[derive(Default)]
pub(super) struct CatalogSession {
    documents: HashSet<String>,
}

impl CatalogSession {
    pub(super) fn request(&mut self, name: &str, args: &Value, prompt: &TurnPrompt) -> Value {
        if name == "check_environment" {
            return if valid(name, args) {
                prompt.report()
            } else {
                failure(
                    name,
                    "INVALID_ARGUMENT",
                    &[],
                    "Pass an empty arguments object.",
                )
            };
        }
        let mut result = if name == "read_prompt_document" {
            prompt.lookup_document(args)
        } else if name == "read_skill" {
            skill::read(self, args)
        } else {
            document_lookup(name, args, |tool| prompt.allows_action(tool))
        };
        if let Some(path) = result["document"]["path"].as_str() {
            if !self.documents.insert(path.to_owned()) {
                result.as_object_mut().unwrap().remove("document");
                result.as_object_mut().unwrap().remove("skillCatalog");
                result.as_object_mut().unwrap().remove("researchGuide");
                result["status"] = json!("already_read");
            }
        }
        result
    }

    pub(super) fn reset_mode(&mut self) {
        self.documents.remove("modes/code-mode.md");
        self.documents.remove("tools/code-tool-index.md");
        self.documents.remove("tools/code/code-mode.md");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn registered_operations_match_the_integration_contract() {
        let contract = prompt!("routing-contract").unwrap();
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
        assert!(!prompt!("system-root")
            .unwrap()
            .contains("<routing_contract>"));
    }

    #[test]
    fn verification_option_is_validated_only_on_the_web_catalog() {
        let name = "read_tool_catalog";
        let schema = definitions().into_iter().find(|entry| entry["name"] == name).unwrap();
        assert_eq!(schema["parameters"]["required"], json!(["branch"]));
        assert!(valid(name, &json!({"branch":"web"})));
        assert!(valid(name, &json!({"branch":"code"})));
        for mode in ["recheck", "independent"] {
            let reply = document_lookup(name, &json!({"branch":"web","verification":mode}), |_| true);
            assert_eq!(reply["status"], "succeeded");
            assert_eq!(reply["verification"], mode);
        }
        for args in [
            json!({"branch":"web","verification":"arbitrary"}),
            json!({"branch":"code","verification":"recheck"}),
            json!({"branch":"web","verification":true}),
            json!({"branch":"web","verification":"independent","extra":true}),
            json!({"branch":"web","other":"recheck"}),
        ] {
            assert_eq!(document_lookup(name, &args, |_| true)["code"], "INVALID_ARGUMENT");
        }
    }

    #[test]
    fn validates_four_documents_for_each_session_configuration() {
        for code in [false, true] {
            for project in [false, true] {
                for (mode, approval) in [
                    (ApprovalMode::Ask, "ask"),
                    (ApprovalMode::Assisted, "assisted"),
                    (ApprovalMode::Full, "full"),
                ] {
                    let prompt =
                        TurnPrompt::new(mode, project, Some("Project & tools"), code).unwrap();
                    let mode = if code { "code" } else { "standard" };
                    let project_name = if project { "project" } else { "no-project" };
                    let report = prompt.report();
                    let loaded = report["loaded"].as_array().unwrap();
                    assert_eq!(loaded.len(), 4);
                    assert!(loaded.iter().all(|entry| entry["ok"] == true));
                    assert_eq!(loaded[0]["file"], format!("modes/{mode}-mode.md"));
                    assert_eq!(
                        loaded[1]["file"],
                        format!("modes/project/{project_name}.md")
                    );
                    assert_eq!(loaded[2]["file"], format!("modes/approval/{approval}.md"));
                    assert_eq!(loaded[3]["file"], "query-analysis.md");
                    assert_eq!(report["environment"]["project_selected"], project);
                    let mut session = CatalogSession::default();
                    for entry in loaded {
                        let args = json!({"item": entry["item"]});
                        let received = session.request("read_prompt_document", &args, &prompt);
                        assert_eq!(received["status"], "succeeded");
                        assert_eq!(received["document"]["path"], entry["file"]);
                        assert!(received["document"]["content"].as_str().is_some());
                        let reused = session.request("read_prompt_document", &args, &prompt);
                        assert_eq!(reused["status"], "already_read");
                        assert!(reused.get("document").is_none());
                    }
                    let unregistered = session.request(
                        "read_prompt_document",
                        &json!({"item":"../routing-contract.md"}),
                        &prompt,
                    );
                    assert_eq!(unregistered["code"], "INVALID_ARGUMENT");
                }
            }
        }
    }

    #[test]
    fn reports_missing_documents_and_limits_actions_by_failed_group() {
        let mut prompt = TurnPrompt::new(ApprovalMode::Ask, true, None, true).unwrap();
        prompt.document_checks[2] =
            check_document("approval", "modes/approval/ask.md", Some("<broken>"));
        assert_eq!(prompt.report()["status"], "succeeded");
        assert_eq!(prompt.report()["loaded"][2]["code"], "UNKNOWN_DOCUMENT");
        assert!(prompt.allows_action("read_file"));
        assert!(!prompt.allows_action("write_file"));
        assert!(!prompt.allows_action("code_mode"));
        prompt.document_checks[3] = check_document("analysis", "query-analysis.md", None);
        assert!(!prompt.allows_action("read_file"));
        assert!(!prompt.allows_action("web_search"));
        let mut session = CatalogSession::default();
        let missing = session.request("read_prompt_document", &json!({"item":"analysis"}), &prompt);
        assert_eq!(missing["code"], "UNKNOWN_DOCUMENT");
        assert!(missing.get("document").is_none());
    }

    #[test]
    fn catalog_resolves_registered_guides_in_each_mode() {
        for code in [false, true] {
            for branch in ["code", "web"] {
                let response =
                    document_lookup("read_tool_catalog", &json!({"branch":branch}), |tool| {
                        code || tool != "code_mode"
                    });
                assert_eq!(response["document"]["path"], format!("tools/{branch}-tool-index.md"));
                let index = response["document"]["content"].as_str().unwrap();
                for tag in index.split("<tool name=\"").skip(1) {
                    let name = tag.split('"').next().unwrap();
                    let detail = document_lookup(
                        "read_tool_guide",
                        &json!({"branch":branch,"tool":name}),
                        |tool| code || tool != "code_mode",
                    );
                    let file = tag.split_once("file=\"./").unwrap().1.split('"').next().unwrap();
                    assert_eq!(detail["document"]["path"], format!("tools/{file}"));
                    assert!(detail["document"]["content"]
                        .as_str()
                        .unwrap()
                        .contains(&format!("<tool_guide name=\"{name}\"")));
                }
                if branch == "code" {
                    assert_eq!(index.contains("name=\"code_mode\""), code);
                    for tool in [
                        "list_files",
                        "search_files",
                        "copy_file",
                        "delete_file",
                        "run_command",
                    ] {
                        assert!(index.contains(&format!("name=\"{tool}\"")));
                    }
                }
            }
        }
    }

    #[test]
    fn catalog_rejects_unknown_paths_wrong_branches_and_mode_changes() {
        for (branch, tool, expected) in [
            ("code", "../query-analysis", "UNKNOWN_DOCUMENT"),
            ("web", "read_file", "UNKNOWN_DOCUMENT"),
            ("code", "code_mode", "NOT_AVAILABLE"),
        ] {
            let result = document_lookup(
                "read_tool_guide",
                &json!({"branch":branch,"tool":tool}),
                |name| name != "code_mode",
            );
            assert_eq!(result["code"], expected);
            assert!(result.get("document").is_none());
        }
        assert!(!valid(
            "check_environment",
            &json!({"approval_mode":"full"})
        ));
        assert!(!valid("read_tool_catalog", &json!({"branch":"invalid"})));
    }
}
