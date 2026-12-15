// Native plans retain exact payloads; UI approval grants only the matching capability.
mod copy;
mod files;
#[cfg(test)]
mod tests;
use super::{
    agent_types::{CodeModeStep, ToolCall, ToolPreview, ToolResult},
    code_mode::{self, Language},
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
pub(in crate::services) const FILE_ALREADY_CURRENT: &str = "File content already matches.";
pub(in crate::services) const FILE_EDIT_VERIFIED: &str = "File edited and verified.";

#[derive(Debug)]
pub enum PrepareError {
    Blocked(String),
    Failed(String),
    EditTargetNotFound { suggested_offset: Option<usize> },
    EditTargetAmbiguous,
}

impl PrepareError {
    pub fn message(&self) -> &str {
        match self {
            Self::Blocked(message) | Self::Failed(message) => message,
            Self::EditTargetNotFound { .. } => "old_string does not match any text in the file.",
            Self::EditTargetAmbiguous => "old_string matches more than once in the file.",
        }
    }
}

impl From<String> for PrepareError {
    fn from(message: String) -> Self {
        Self::Failed(message)
    }
}

impl From<&str> for PrepareError {
    fn from(message: &str) -> Self {
        Self::Failed(message.into())
    }
}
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
struct ReadArgs {
    path: String,
    offset: Option<usize>,
    limit: Option<usize>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct EditArgs {
    path: String,
    old_string: String,
    new_string: String,
    #[serde(default)]
    replace_all: bool,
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
    Read { offset: usize, limit: Option<usize> },
    Search(String),
    Write(String),
    CodeMode { language: Language, code: String },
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
    pub fn matches_current_read(&self, observed: Option<&str>) -> bool {
        observed.is_some()
            && self.baseline.as_ref().and_then(|base| base.hash.as_deref()) == observed
    }
    pub fn unchanged_write(&self) -> Option<Result<(), String>> {
        if !matches!(self.payload, Payload::Write(_)) || self.preview.diff.is_some() {
            return None;
        }
        Some(self.target.as_ref().unwrap().revalidate(self.baseline.as_ref().unwrap()))
    }
}
pub(in crate::services) fn digest(bytes: &[u8]) -> String {
    format!("{:x}", Sha256::digest(bytes))
}
fn code_mode_digest(language: Language, code: &str) -> String {
    let mut hash = Sha256::new();
    hash.update(language.name());
    hash.update([0]);
    hash.update(code);
    format!("{:x}", hash.finalize())
}
fn auxiliary(
    store: &Store,
    gate: &PermissionGate,
    owner: &str,
    session: &str,
    action: Action,
) -> Result<Permit, PrepareError> {
    let preview = gate.prepare(store, owner, session, action)?;
    if preview.decision != Decision::Allow {
        return Err(PrepareError::Blocked(preview.reason));
    }
    gate.consume(
        store,
        owner,
        &preview.request_id.ok_or("Missing read capability")?,
    ).map_err(Into::into)
}
pub fn prepare(
    store: &Store,
    gate: &PermissionGate,
    owner: &str,
    session_id: &str,
    call: &ToolCall,
) -> Result<ToolPlan, PrepareError> {
    if call.name == "copy_file" {
        return copy::prepare(store, gate, session_id, call).map_err(Into::into);
    }
    let parse = |err: serde_json::Error| format!("Invalid tool arguments: {err}");
    let mut preview = ToolPreview {
        name: call.name.clone(),
        ..Default::default()
    };
    if call.name == "code_mode" {
        #[derive(Deserialize)]
        #[serde(deny_unknown_fields)]
        struct CodeArgs {
            #[serde(default)]
            language: Language,
            code: String,
        }
        let args: CodeArgs = serde_json::from_value(call.arguments.clone()).map_err(parse)?;
        if args.code.trim().is_empty() || args.code.len() > CODE_MODE_SOURCE_BYTES || args.code.contains('\0') {
            return Err("Code Mode requires non-empty source within the size limit".into());
        }
        let (root, private) = gate.context(store, session_id)?;
        if root.is_none() {
            return Err("Choose a project before using Code Mode.".into());
        }
        preview.command = Some(args.code.clone());
        preview.shell = Some(args.language.name().into());
        preview.working_directory = Some("/workspace".into());
        return Ok(ToolPlan {
            action: Action::CodeMode { code_sha256: code_mode_digest(args.language, &args.code) },
            preview, root, private, session: session_id.into(), target: None, baseline: None,
            payload: Payload::CodeMode { language: args.language, code: args.code },
        });
    }
    let (action, payload, path) = match call.name.as_str() {
        "list_files" | "delete_file" => {
            let a: PathArgs = serde_json::from_value(call.arguments.clone()).map_err(parse)?;
            let action = match call.name.as_str() {
                "list_files" => Action::List {
                    path: a.path.clone(),
                },
                _ => Action::Delete {
                    path: a.path.clone(),
                },
            };
            let payload = match call.name.as_str() {
                "list_files" => Payload::List,
                _ => Payload::Delete,
            };
            (action, payload, Some(a.path))
        }
        "read_file" => {
            let a: ReadArgs = serde_json::from_value(call.arguments.clone()).map_err(parse)?;
            let offset = a.offset.unwrap_or(1);
            if offset == 0 || a.limit == Some(0) {
                return Err("Read offset and limit must be positive integers".into());
            }
            (
                Action::Read { path: a.path.clone() },
                Payload::Read { offset, limit: a.limit },
                Some(a.path),
            )
        }
        "edit_file" => {
            let args: EditArgs = serde_json::from_value(call.arguments.clone()).map_err(parse)?;
            let permit = auxiliary(store, gate, owner, session_id, Action::Read { path: args.path.clone() })?;
            return prepare_edit(args, preview, permit);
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
        (Payload::Delete | Payload::Read { .. }, Some(p)) => Action::Read { path: p.clone() },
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
) -> Result<ToolPlan, PrepareError> {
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
            if base.hash.is_none() {
                preview.diff = Some(diff(&path, &old, content));
            } else if &old != content {
                preview.diff = Some(edit_diff(&path, &old, content));
            }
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
fn prepare_edit(args: EditArgs, mut preview: ToolPreview, permit: Permit) -> Result<ToolPlan, PrepareError> {
    if args.old_string.is_empty() {
        return Err("old_string must be non-empty".into());
    }
    if args.old_string.contains('\0') || args.new_string.contains('\0')
        || args.new_string.len() > AGENT_TOOL_CONTENT_BYTES
    {
        return Err("Edit content exceeds limit or contains NUL".into());
    }
    let root = permit.project_root().ok_or("No project scope")?;
    let private = permit.protected_roots();
    let target = Target::open(root, &args.path, private, false)?;
    let (baseline, old) = target.baseline(false)?;
    let crlf_count = old.matches("\r\n").count();
    let uses_crlf = crlf_count > 0 && crlf_count == old.matches('\n').count();
    let normalize = |text: String| {
        if uses_crlf {
            text.replace("\r\n", "\n").replace('\n', "\r\n")
        } else {
            text
        }
    };
    let from = normalize(args.old_string);
    let to = normalize(args.new_string);
    let count = old.matches(&from).count();
    let content = if count == 0 {
        if Path::new(&args.path).extension().is_none_or(|ext| !ext.eq_ignore_ascii_case("json"))
            || !json_edit_is_already_applied(&old, &from, &to)
        {
            return Err(PrepareError::EditTargetNotFound {
                suggested_offset: nearby_edit_offset(&old, &from),
            });
        }
        old
    } else if from == to {
        old
    } else {
        if count > 1 && !args.replace_all {
            return Err(PrepareError::EditTargetAmbiguous);
        }
        let unchanged_bytes = old.len() - count * from.len();
        if unchanged_bytes.saturating_add(count.saturating_mul(to.len())) > AGENT_TOOL_CONTENT_BYTES {
            return Err("Edited file exceeds the content limit".into());
        }
        let content = old.replace(&from, &to);
        preview.diff = Some(edit_diff(&args.path, &old, &content));
        content
    };
    preview.path = Some(args.path.clone());
    Ok(ToolPlan {
        action: Action::Write { path: args.path, content_sha256: digest(content.as_bytes()) },
        preview,
        root: Some(root.to_path_buf()),
        private: private.to_vec(),
        session: permit.session_id().into(),
        target: Some(target),
        baseline: Some(baseline),
        payload: Payload::Write(content),
    })
}

// A unique unchanged line is a hint for the next read, never a replacement match.
fn nearby_edit_offset(content: &str, from: &str) -> Option<usize> {
    from.lines().take(16).map(str::trim).filter(|line| line.len() >= 8).find_map(|anchor| {
        let mut matches = content.lines().enumerate().filter(|(_, line)| line.trim() == anchor);
        let (index, _) = matches.next()?;
        matches.next().is_none().then(|| (index + 1).saturating_sub(3).max(1))
    })
}

fn json_edit_is_already_applied(content: &str, from: &str, to: &str) -> bool {
    use serde_json::{Map, Value};

    let Ok(current) = serde_json::from_str::<Value>(content) else {
        return false;
    };
    if serde_json::from_str::<Value>(to).is_ok_and(|desired| desired == current) {
        return true;
    }
    // Only compare explicit top-level members whose names agree on both sides.
    let (Some(current), Ok(previous), Ok(desired)) = (
        current.as_object(),
        serde_json::from_str::<Map<String, Value>>(&format!("{{{from}}}")),
        serde_json::from_str::<Map<String, Value>>(&format!("{{{to}}}")),
    ) else {
        return false;
    };
    !desired.is_empty()
        && previous.len() == desired.len()
        && desired.iter().all(|(key, value)| previous.contains_key(key) && current.get(key) == Some(value))
}
fn diff(path: &str, old: &str, new: &str) -> String {
    diff_at(path, old, new, 0)
}
fn edit_diff(path: &str, old: &str, new: &str) -> String {
    let old_lines: Vec<_> = old.split_inclusive('\n').collect();
    let new_lines: Vec<_> = new.split_inclusive('\n').collect();
    let first = old_lines.iter().zip(&new_lines).take_while(|(a, b)| a == b).count();
    let tail = old_lines[first..].iter().rev().zip(new_lines[first..].iter().rev())
        .take_while(|(a, b)| a == b).count();
    diff_at(path,
        &old_lines[first..old_lines.len() - tail].concat(),
        &new_lines[first..new_lines.len() - tail].concat(),
        first,
    )
}
fn diff_at(path: &str, old: &str, new: &str, first: usize) -> String {
    // Split on LF without discarding terminators: str::lines() erases both
    // final-newline differences and the CR in CRLF source files.
    let old_count = old.split_inclusive('\n').count();
    let new_count = new.split_inclusive('\n').count();
    let mut out = format!(
        "--- a/{path}\n+++ b/{path}\n@@ -{},{} +{},{} @@\n",
        first + usize::from(old_count > 0),
        old_count,
        first + usize::from(new_count > 0),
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
    execute_with_undo(plan, permit, cancel, on_output, |_| {}, |_| {}, |_| {}, |_| {})
}

fn bounded_output(output: String, notice: &str) -> String {
    if output.len() <= AGENT_LOOKUP_OUTPUT_BYTES {
        return output;
    }
    let mut bounded = files::truncate(&output, AGENT_LOOKUP_OUTPUT_BYTES - notice.len());
    bounded.push_str(notice);
    bounded
}

fn lookup_output(output: String) -> String {
    bounded_output(output, "\n[Output shortened. Search within a more specific directory or use a narrower query.]")
}

fn read_output(source: &str, offset: usize, limit: Option<usize>) -> String {
    use std::fmt::Write as _;

    let total = source.lines().count();
    if total == 0 {
        return "The file is empty.".into();
    }
    if offset > total {
        return format!("The file has {total} lines. Offset {offset} is past the end.");
    }
    let end = total.min((offset - 1).saturating_add(limit.unwrap_or(total)));
    let mut output = String::new();
    for (index, line) in source.lines().enumerate().take(end).skip(offset - 1) {
        let _ = writeln!(output, "{}\t{}", index + 1, line);
        if output.len() > AGENT_LOOKUP_OUTPUT_BYTES {
            break;
        }
    }
    if offset != 1 || end != total {
        let _ = write!(output, "[Partial view: lines {offset}–{end} of {total}.]");
    }
    bounded_output(output, "\n[Output shortened. Use offset and limit for a smaller line range.]")
}

pub(in crate::services) fn execute_with_undo(
    plan: ToolPlan,
    permit: Permit,
    cancel: Arc<AtomicBool>,
    mut on_output: impl FnMut(&str) + Send,
    on_delete: impl FnOnce(DeletedFile),
    on_read: impl FnOnce(&str),
    on_list: impl FnOnce(Vec<String>),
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
        Payload::CodeMode { language, code } => {
            if !matches!(&plan.action, Action::CodeMode { code_sha256 } if *code_sha256 == code_mode_digest(language, &code)) {
                return Err("Code Mode capability mismatch".into());
            }
            let root = plan.root.ok_or("No project scope")?;
            code_mode::run(&root, &plan.private, language, &code, &cancel, on_step, &mut on_output)?
        }

        Payload::Read { offset, limit } => {
            let source = plan.target.as_ref().unwrap().read()?;
            on_read(&source);
            ToolResult {
                output: read_output(&source, offset, limit),
                exit_code: None,
            }
        }
        Payload::List => {
            let (output, directories) = plan.target.as_ref().unwrap().listing(&plan.private, &cancel)?;
            on_list(directories);
            ToolResult {output:lookup_output(output),exit_code:None}
        }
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
            let output = if plan.preview.diff.is_none() {
                FILE_ALREADY_CURRENT
            } else {
                let target = plan.target.as_ref().unwrap();
                target.write(&content, plan.baseline.as_ref().unwrap())?;
                if plan.preview.name == "edit_file" {
                    if !target.baseline(false).is_ok_and(|(_, actual)| actual == content) {
                        return Err("The edit was written but could not be verified. Read the current file before retrying.".into());
                    }
                    FILE_EDIT_VERIFIED
                } else {
                    "File written."
                }
            };
            ToolResult { output: output.into(), exit_code: None }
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
            let mut decoder = LogDecoder::default();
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
                let finished = chunk.exit_code.is_some() && exited && chunk.end >= chunk.tail;
                let decoded = decoder.feed(&bytes, finished);
                let text = files::truncate(&decoded, remaining);
                if !text.is_empty() {
                    on_output(&text);
                    output.push_str(&text);
                }
                if let Some(code) = chunk.exit_code {
                    if finished {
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
struct LogDecoder {
    pending: Vec<u8>,
}
impl LogDecoder {
    fn feed(&mut self, bytes: &[u8], finished: bool) -> String {
        self.pending.extend_from_slice(bytes);
        let mut end = self.pending.len();
        if !finished {
            let mut offset = 0;
            while let Err(error) = std::str::from_utf8(&self.pending[offset..]) {
                offset += error.valid_up_to();
                let Some(invalid_len) = error.error_len() else {
                    end = offset;
                    break;
                };
                offset += invalid_len;
            }
        }
        let text = String::from_utf8_lossy(&self.pending[..end]).into_owned();
        self.pending.drain(..end);
        text
    }
}
