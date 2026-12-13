// Native plans retain exact payloads; UI approval grants only the matching capability.
mod copy;
mod files;
#[cfg(test)]
mod tests;
use super::{
    agent_types::{CodeModeStep, ToolCall, ToolPreview, ToolResult},
    permissions::{Action, Decision, PermissionGate, Permit},
    terminal::Terminals,
};
use crate::{config::*, storage::Store};
use base64::Engine;
use files::{Baseline, Target};
use serde::Deserialize;
use sha2::{Digest, Sha256};
use std::{
    fs,
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    },
    time::Duration,
};
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct PathArgs {
    path: String,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct WriteArgs {
    path: String,
    content: String,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct SearchArgs {
    path: String,
    query: String,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RunArgs {
    command: String,
    shell: String,
}
enum Payload {
    List,
    Read,
    Search(String),
    Write(String),
    CodeMode(String),
    Copy(copy::CopyPlan),
    Delete,
    CreateDirectory,
    Run { command: String, shell: String },
}
pub struct ToolPlan {
    action: Action,
    preview: ToolPreview,
    root: Option<PathBuf>,
    private: Vec<PathBuf>,
    session: String,
    target: Option<Target>,
    baseline: Option<Baseline>,
    payload: Payload,
}
impl ToolPlan {
    pub fn action(&self) -> &Action {
        &self.action
    }
    pub fn preview(&self) -> ToolPreview {
        self.preview.clone()
    }
}
pub(super) fn digest(bytes: &[u8]) -> String {
    format!("{:x}", Sha256::digest(bytes))
}
fn auxiliary(
    store: &Store,
    gate: &PermissionGate,
    owner: &str,
    session: &str,
    action: Action,
) -> Result<Permit, String> {
    let preview = gate.prepare(store, owner, session, action)?;
    if preview.decision != Decision::Allow {
        return Err(preview.reason);
    }
    gate.consume(
        store,
        owner,
        &preview.request_id.ok_or("Missing read capability")?,
    )
}
pub fn prepare(
    store: &Store,
    gate: &PermissionGate,
    owner: &str,
    session_id: &str,
    call: &ToolCall,
) -> Result<ToolPlan, String> {
    if call.name == "copy_file" {
        return copy::prepare(store, gate, session_id, call);
    }
    let parse = |err: serde_json::Error| format!("Invalid tool arguments: {err}");
    let mut preview = ToolPreview {
        name: call.name.clone(),
        ..Default::default()
    };
    if call.name == "code_mode" {
        #[derive(Deserialize)]
        #[serde(deny_unknown_fields)]
        struct CodeArgs { code: String }
        let args: CodeArgs = serde_json::from_value(call.arguments.clone()).map_err(parse)?;
        if args.code.trim().is_empty() || args.code.len() > CODE_MODE_SOURCE_BYTES || args.code.contains('\0') {
            return Err("Code Mode requires non-empty Python source within the size limit".into());
        }
        let (root, private) = gate.context(store, session_id)?;
        if root.is_none() {
            return Err("Choose a project before using Code Mode.".into());
        }
        preview.command = Some(args.code.clone());
        preview.shell = Some("python".into());
        preview.working_directory = Some("/workspace".into());
        return Ok(ToolPlan {
            action: Action::CodeMode { code_sha256: digest(args.code.as_bytes()) },
            preview, root, private, session: session_id.into(), target: None, baseline: None,
            payload: Payload::CodeMode(args.code),
        });
    }
    let (action, payload, path) = match call.name.as_str() {
        "list_files" | "read_file" | "delete_file" => {
            let a: PathArgs = serde_json::from_value(call.arguments.clone()).map_err(parse)?;
            let action = match call.name.as_str() {
                "list_files" => Action::List {
                    path: a.path.clone(),
                },
                "read_file" => Action::Read {
                    path: a.path.clone(),
                },
                _ => Action::Delete {
                    path: a.path.clone(),
                },
            };
            let payload = match call.name.as_str() {
                "list_files" => Payload::List,
                "read_file" => Payload::Read,
                _ => Payload::Delete,
            };
            (action, payload, Some(a.path))
        }
        "create_directory" => {
            let args: PathArgs = serde_json::from_value(call.arguments.clone()).map_err(parse)?;
            let action = Action::CreateDirectory {
                path: args.path.clone(),
            };
            (action, Payload::CreateDirectory, Some(args.path))
        }
        "search_files" => {
            let a: SearchArgs = serde_json::from_value(call.arguments.clone()).map_err(parse)?;
            if a.query.is_empty() || a.query.len() > AGENT_TOOL_CONTENT_BYTES {
                return Err("Invalid search query".into());
            }
            let mut display = files::truncate(&a.query, 256);
            if display.len() < a.query.len() { display.push('…'); }
            preview.query = Some(display);
            (
                Action::Search {
                    path: a.path.clone(),
                },
                Payload::Search(a.query),
                Some(a.path),
            )
        }
        "write_file" => {
            let a: WriteArgs = serde_json::from_value(call.arguments.clone()).map_err(parse)?;
            if a.content.len() > AGENT_TOOL_CONTENT_BYTES || a.content.contains('\0') {
                return Err("File content exceeds limit or contains NUL".into());
            }
            (
                Action::Write {
                    path: a.path.clone(),
                    content_sha256: digest(a.content.as_bytes()),
                },
                Payload::Write(a.content),
                Some(a.path),
            )
        }
        "run_command" => {
            let a: RunArgs = serde_json::from_value(call.arguments.clone()).map_err(parse)?;
            if !matches!(a.shell.as_str(), "bash" | "powershell")
                || a.command.trim().is_empty()
                || a.command.len() > AGENT_TOOL_CONTENT_BYTES
                || a.command.contains('\0')
            {
                return Err("Invalid sandbox command or shell".into());
            }
            preview.command = Some(a.command.clone());
            preview.shell = Some(a.shell.clone());
            preview.working_directory = Some("/workspace".into());
            (
                Action::RunSandbox {
                    language: a.shell.clone(),
                    code_sha256: digest(a.command.as_bytes()),
                },
                Payload::Run {
                    command: a.command,
                    shell: a.shell,
                },
                None,
            )
        }
        _ => return Err("Unknown agent tool".into()),
    };
    if matches!(payload, Payload::Run { .. }) {
        let (root, private) = gate.context(store, session_id)?;
        let target = root
            .as_ref()
            .map(|root| Target::open(root, ".", &private, true))
            .transpose()?;
        let baseline = target
            .as_ref()
            .map(|target| target.baseline(false).map(|(base, _)| base))
            .transpose()?;
        return Ok(ToolPlan {
            action,
            payload,
            preview,
            root,
            private,
            session: session_id.into(),
            target,
            baseline,
        });
    }
    // Read the saved scope through a capability. For missing targets only the
    // existing parent is read; the final write is separately gated by the caller.
    let aux_action = match (&payload, &path) {
        (Payload::Run { .. }, _) => Action::List { path: ".".into() },
        (Payload::Write(_), Some(p)) => {
            match auxiliary(
                store,
                gate,
                owner,
                session_id,
                Action::Read { path: p.clone() },
            ) {
                Ok(permit) => {
                    return prepare_target(action, payload, preview, permit, Some(p.clone()))
                }
                Err(_) => Action::List {
                    path: Path::new(p)
                        .parent()
                        .filter(|x| !x.as_os_str().is_empty())
                        .unwrap_or(Path::new("."))
                        .to_string_lossy()
                        .into(),
                },
            }
        }
        (Payload::CreateDirectory, Some(path)) => Action::List {
            path: Path::new(path)
                .parent()
                .filter(|parent| !parent.as_os_str().is_empty())
                .unwrap_or(Path::new("."))
                .to_string_lossy()
                .into(),
        },
        (Payload::Delete | Payload::Read, Some(p)) => Action::Read { path: p.clone() },
        (_, Some(p)) => Action::List { path: p.clone() },
        _ => unreachable!(),
    };
    let permit = auxiliary(store, gate, owner, session_id, aux_action)?;
    prepare_target(action, payload, preview, permit, path)
}
fn prepare_target(
    action: Action,
    payload: Payload,
    mut preview: ToolPreview,
    permit: Permit,
    path: Option<String>,
) -> Result<ToolPlan, String> {
    let root = permit.project_root().map(Path::to_path_buf);
    let private = permit.protected_roots().to_vec();
    let session = permit.session_id().to_owned();
    let (target, baseline) = if let Some(path) = path {
        let target = Target::open(
            root.as_deref().ok_or("No project scope")?,
            &path,
            &private,
            matches!(payload, Payload::List | Payload::Search(_)),
        )?;
        if matches!(payload, Payload::Write(_))
            && matches!(permit.action(), Action::List { .. })
            && fs::symlink_metadata(target.pinned_path()).is_ok()
        {
            return Err("Target appeared while preparing new file; retry preview".into());
        }
        if matches!(payload, Payload::CreateDirectory) {
            target.require_missing()?;
        }
        let (base, old) = target.baseline(matches!(
            payload,
            Payload::Write(_) | Payload::CreateDirectory
        ))?;
        preview.path = Some(path.clone());
        if let Payload::Write(content) = &payload {
            preview.diff = Some(diff(&path, &old, content));
        } else if matches!(payload, Payload::Delete) {
            preview.diff = Some(diff(&path, &old, ""));
        }
        (Some(target), Some(base))
    } else {
        (None, None)
    };
    Ok(ToolPlan {
        action,
        preview,
        root,
        private,
        session,
        target,
        baseline,
        payload,
    })
}
fn diff(path: &str, old: &str, new: &str) -> String {
    // Split on LF without discarding terminators: str::lines() erases both
    // final-newline differences and the CR in CRLF source files.
    let old_count = old.split_inclusive('\n').count();
    let new_count = new.split_inclusive('\n').count();
    let mut out = format!(
        "--- a/{path}\n+++ b/{path}\n@@ -{},{} +{},{} @@\n",
        usize::from(old_count > 0),
        old_count,
        usize::from(new_count > 0),
        new_count
    );
    for (prefix, text) in [('-', old), ('+', new)] {
        for line in text.split_inclusive('\n') {
            out.push(prefix);
            out.push_str(line);
            if !line.ends_with('\n') {
                out.push_str("\n\\ No newline at end of file\n");
            }
        }
    }
    out
}

pub(crate) struct DeletedFile {
    target: Target,
    content: String,
    mode: u32,
}

impl DeletedFile {
    pub(crate) fn restore(&self) -> Result<(), String> {
        self.target.restore(&self.content, self.mode)
    }
}

#[cfg(test)]
fn execute(
    plan: ToolPlan,
    permit: Permit,
    cancel: Arc<AtomicBool>,
    on_output: impl FnMut(&str) + Send,
) -> Result<ToolResult, String> {
    execute_with_undo(plan, permit, cancel, on_output, |_| {}, |_| {}, |_| {})
}

fn lookup_output(output: String) -> String {
    const NOTICE: &str =
        "\n[Output shortened. Search within a more specific directory or use a narrower query.]";
    if output.len() <= AGENT_LOOKUP_OUTPUT_BYTES {
        return output;
    }
    let mut bounded = files::truncate(&output, AGENT_LOOKUP_OUTPUT_BYTES - NOTICE.len());
    bounded.push_str(NOTICE);
    bounded
}

pub(in crate::services) fn execute_with_undo(
    plan: ToolPlan,
    permit: Permit,
    cancel: Arc<AtomicBool>,
    mut on_output: impl FnMut(&str) + Send,
    on_delete: impl FnOnce(DeletedFile),
    on_read: impl FnOnce(&str),
    on_step: impl FnMut(CodeModeStep),
) -> Result<ToolResult, String> {
    if permit.action() != &plan.action
        || permit.project_root() != plan.root.as_deref()
        || permit.session_id() != plan.session
        || permit.protected_roots() != plan.private
    {
        return Err("Execution capability does not match the immutable plan".into());
    }
    if cancel.load(Ordering::Acquire) {
        return Err("Agent stopped".into());
    }
    if let Some(target) = &plan.target {
        if !matches!(&plan.payload, Payload::Copy(_)) {
            target.revalidate(plan.baseline.as_ref().unwrap())?;
        }
    }
    let result = match plan.payload {
        Payload::CodeMode(code) => {
            if !matches!(&plan.action, Action::CodeMode { code_sha256 } if *code_sha256 == digest(code.as_bytes())) {
                return Err("Code Mode capability mismatch".into());
            }
            let root = plan.root.ok_or("No project scope")?;
            ToolResult {
                output: super::code_mode::run(&root, &plan.private, &code, &cancel, on_step)?,
                exit_code: None,
            }
        }

        Payload::Read => {
            let source = plan.target.as_ref().unwrap().read()?;
            on_read(&source);
            ToolResult {
                output: lookup_output(source),
                exit_code: None,
            }
        }
        Payload::List => ToolResult {
            output: lookup_output(
                plan.target
                    .as_ref()
                    .unwrap()
                    .listing(&plan.private, &cancel)?,
            ),
            exit_code: None,
        },
        Payload::Search(query) => ToolResult {
            output: lookup_output(plan.target.as_ref().unwrap().search(
                &query,
                &plan.private,
                &cancel,
            )?),
            exit_code: None,
        },
        Payload::Write(content) => {
            if let Action::Write { content_sha256, .. } = &plan.action {
                if digest(content.as_bytes()) != *content_sha256 {
                    return Err("Content digest mismatch".into());
                }
            }
            plan.target
                .as_ref()
                .unwrap()
                .write(&content, plan.baseline.as_ref().unwrap())?;
            ToolResult {
                output: "File written.".into(),
                exit_code: None,
            }
        }
        Payload::Copy(copy) => {
            let Action::Copy { destination, .. } = &plan.action else {
                return Err("Copy capability mismatch".into());
            };
            copy.execute(plan.target.as_ref().unwrap(), plan.baseline.as_ref().unwrap(), destination, &cancel)?
        }
        Payload::CreateDirectory => {
            plan.target.as_ref().unwrap().create_directory()?;
            ToolResult {
                output: "Folder created.".into(),
                exit_code: None,
            }
        }
        Payload::Delete => {
            let target = plan.target.unwrap();
            let (baseline, content) = target.baseline(false)?;
            if plan.baseline.as_ref() != Some(&baseline) {
                return Err("File changed after preview; request approval again".into());
            }
            target.delete(&baseline)?;
            on_delete(DeletedFile {
                target,
                content,
                mode: baseline.mode,
            });
            ToolResult {
                output: "File deleted.".into(),
                exit_code: None,
            }
        }
        Payload::Run { command, shell } => {
            if !matches!(&plan.action,Action::RunSandbox{language,code_sha256} if *language==shell&&*code_sha256==digest(command.as_bytes()))
            {
                return Err("Command digest mismatch".into());
            }
            let terminals = Terminals::default();
            let meta =
                terminals.run_agent_code(plan.root.as_deref(), &plan.private, &shell, &command)?;
            struct Close<'a>(&'a Terminals, String);
            impl Drop for Close<'_> {
                fn drop(&mut self) {
                    let _ = self.0.close(&self.1, true);
                }
            }
            let _close = Close(&terminals, meta.id.clone());
            let session = terminals.get(&meta.id)?;
            if cancel.load(Ordering::Acquire) {
                return Err("Agent stopped".into());
            }
            session.resize(100, 30)?;
            let mut cursor = 0;
            let mut output = String::new();
            let mut exited = false;
            let mut sanitizer = PlainOutput::default();
            loop {
                if cancel.load(Ordering::Acquire) {
                    return Err("Agent stopped".into());
                }
                let chunk = session.read_mode(cursor, false)?;
                cursor = chunk.end;
                let remaining = AGENT_TOOL_OUTPUT_BYTES.saturating_sub(output.len());
                let bytes = base64::engine::general_purpose::STANDARD
                    .decode(&chunk.data)
                    .map_err(|e| e.to_string())?;
                let decoded = String::from_utf8_lossy(&bytes);
                let clean = sanitizer.feed(&decoded);
                let text = files::truncate(&clean, remaining);
                if !text.is_empty() {
                    on_output(&text);
                    output.push_str(&text);
                }
                if let Some(code) = chunk.exit_code {
                    if exited && chunk.end >= chunk.tail {
                        return Ok(ToolResult {
                            output,
                            exit_code: Some(code),
                        });
                    }
                    exited = chunk.end >= chunk.tail;
                }
                std::thread::sleep(Duration::from_millis(AGENT_TOOL_POLL_MS));
            }
        }
    };
    if !result.output.is_empty() {
        on_output(&result.output);
    }
    Ok(result)
}

#[derive(Default)]
struct PlainOutput {
    state: u8,
}
impl PlainOutput {
    fn feed(&mut self, text: &str) -> String {
        let mut out = String::new();
        for c in text.chars() {
            match self.state {
                1 => {
                    self.state = match c {
                        '[' => 2,
                        ']' => 3,
                        _ => 0,
                    };
                }
                2 => {
                    if ('@'..='~').contains(&c) {
                        self.state = 0;
                    }
                }
                3 => {
                    if c == '\x07' {
                        self.state = 0;
                    } else if c == '\x1b' {
                        self.state = 4;
                    }
                }
                4 => {
                    self.state = if c == '\\' { 0 } else { 3 };
                }
                _ => {
                    if c == '\x1b' {
                        self.state = 1;
                    } else if c == '\n' || c == '\t' || !c.is_control() {
                        out.push(c);
                    }
                }
            }
        }
        out
    }
}
