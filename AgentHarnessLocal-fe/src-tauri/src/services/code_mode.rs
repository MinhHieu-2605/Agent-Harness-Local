// Code Mode executes model-written Python or Java against a read-only, filtered project copy.
use super::{
    agent_types::{CodeModeStep, CodeModeStepStatus, CodeModeTool, ToolResult},
    code_sandbox::CodeSandbox,
};
use crate::config::{
    CODE_BOX_SYSTEM_PYTHON3, CODE_MODE_JAVA_MEMORY_BYTES, CODE_MODE_LOCAL_JDK, CODE_MODE_MEMORY_BYTES,
    CODE_MODE_OUTPUT_BYTES, CODE_MODE_TEMP_BYTES, CODE_MODE_TIMEOUT_SECS, CODE_MODE_TRACE_BYTES,
    CODE_MODE_TRACE_LIMIT,
};
use std::{
    io::{self, Read},
    os::{fd::OwnedFd, unix::{net::UnixStream, process::{CommandExt, ExitStatusExt}}},
    path::{Path, PathBuf},
    process::{Child, Stdio},
    sync::atomic::{AtomicBool, Ordering},
    thread,
    time::{Duration, Instant},
};

use serde::Deserialize;

#[derive(Clone, Copy, Default, Deserialize)]
#[serde(rename_all = "lowercase")]
pub(super) enum Language {
    #[default]
    Python,
    Java,
}

impl Language {
    pub(super) fn name(self) -> &'static str {
        match self {
            Self::Python => "python",
            Self::Java => "java",
        }
    }

    fn runtime(self) -> Result<PathBuf, String> {
        match self {
            Self::Python => {
                let path = PathBuf::from(CODE_BOX_SYSTEM_PYTHON3);
                path.is_file().then_some(path).ok_or_else(|| "Code Mode requires system Python 3.".into())
            }
            Self::Java => {
                let local = std::env::var_os("HOME")
                    .map(|home| PathBuf::from(home).join(CODE_MODE_LOCAL_JDK));
                let system = Path::new("/usr/bin/javac")
                    .canonicalize().ok()
                    .and_then(|javac| javac.parent()?.parent().map(Path::to_path_buf));
                local.into_iter().chain(system).find(|root| {
                    root.join("bin/java").is_file()
                        && root.join("bin/javac").is_file()
                        && root.join("lib/modules").is_file()
                }).ok_or_else(|| "Java Code Mode requires a JDK (Java 17 or later). Use Python or install a JDK.".into())
            }
        }
    }
}

struct RunningBox(Child);

pub(super) const PREFIX: &str = "/code ";

pub(super) fn allows_tool(name: &str) -> bool {
    matches!(name, "code_mode" | "read_file" | "create_directory" | "write_file" | "edit_file")
}

pub(super) fn request_prompt(message: &str) -> Option<&str> {
    let request = message.trim_start().strip_prefix(PREFIX)?.trim_start();
    (!request.is_empty()).then_some(request)
}

impl Drop for RunningBox {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

fn drain(pipe: &mut impl Read, output: &mut Vec<u8>) -> Result<(), String> {
    let mut buffer = [0; 1024];
    loop {
        match pipe.read(&mut buffer) {
            Ok(0) => return Ok(()),
            Ok(count) if output.len() + count <= CODE_MODE_OUTPUT_BYTES => {
                output.extend_from_slice(&buffer[..count])
            }
            Ok(_) => {
                return Err("Code Mode output is too large. Print only the needed results.".into())
            }
            Err(error) if error.kind() == io::ErrorKind::WouldBlock => return Ok(()),
            Err(error) if error.kind() == io::ErrorKind::Interrupted => continue,
            Err(error) => return Err(error.to_string()),
        }
    }
}

// The sidecar carries SDK metadata, separately from stdout.
fn drain_trace(
    trace: &mut impl Read,
    pending: &mut Vec<u8>,
    on_step: &mut impl FnMut(CodeModeStep),
) {
    let mut buffer = [0; 4096];
    while let Ok(count) = trace.read(&mut buffer) {
        if count == 0 {
            break;
        }
        pending.extend_from_slice(&buffer[..count]);
        if let Some(end) = pending.iter().rposition(|byte| *byte == b'\n') {
            for line in pending[..end]
                .split(|byte| *byte == b'\n')
                .filter(|line| line.len() <= 2048)
            {
                if let Ok(step) = serde_json::from_slice::<CodeModeStep>(line) {
                    let short = |value: &Option<String>| {
                        value.as_ref().is_none_or(|text| {
                            text.len() <= 768 && !text.chars().any(char::is_control)
                        })
                    };
                    if (1..=CODE_MODE_TRACE_LIMIT).contains(&step.sequence)
                        && !matches!(step.tool, CodeModeTool::WriteFile | CodeModeTool::ReplaceText)
                        && step.status != CodeModeStepStatus::Staged
                        && short(&step.path)
                        && short(&step.query)
                    {
                        on_step(step);
                    }
                }
            }
            pending.drain(..=end);
        }
    }
}

pub(super) fn run(
    project: &Path,
    private: &[PathBuf],
    language: Language,
    code: &str,
    cancel: &AtomicBool,
    mut on_step: impl FnMut(CodeModeStep),
    mut on_partial_output: impl FnMut(&str),
) -> Result<ToolResult, String> {
    let bwrap = Path::new("/usr/bin/bwrap");
    if !bwrap.is_file() {
        return Err("Code Mode requires Bubblewrap.".into());
    }
    let runtime = language.runtime()?;
    let sandbox = CodeSandbox::prepare_agent_box(Some(project), private)?;
    if cancel.load(Ordering::Acquire) {
        return Err("Agent stopped".into());
    }
    let (mut command, trace) = sandbox.orchestration_command(bwrap, &runtime, language, code)?;
    // Use one stream for both descriptors, preserving the process's write order.
    let (mut log, writer) = UnixStream::pair().map_err(|error| error.to_string())?;
    let stderr = writer.try_clone().map_err(|error| error.to_string())?;
    log.set_nonblocking(true).map_err(|error| error.to_string())?;
    command
        .stdin(Stdio::null())
        .stdout(Stdio::from(OwnedFd::from(writer)))
        .stderr(Stdio::from(OwnedFd::from(stderr)));
    let memory_bytes = match language {
        Language::Python => CODE_MODE_MEMORY_BYTES,
        Language::Java => CODE_MODE_JAVA_MEMORY_BYTES,
    };
    // Async-signal-safe calls only between fork and exec.
    unsafe {
        command.pre_exec(move || {
            for (resource, maximum) in [
                (libc::RLIMIT_AS, memory_bytes),
                (libc::RLIMIT_FSIZE, CODE_MODE_TEMP_BYTES),
                (libc::RLIMIT_CPU, CODE_MODE_TIMEOUT_SECS),
            ] {
                let limit = libc::rlimit {
                    rlim_cur: maximum,
                    rlim_max: maximum,
                };
                if libc::setrlimit(resource, &limit) != 0 {
                    return Err(io::Error::last_os_error());
                }
            }
            Ok(())
        });
    }
    let mut child = RunningBox(command.spawn().map_err(|error| error.to_string())?);
    drop(command);
    let mut output = Vec::new();
    let mut trace = trace.take(CODE_MODE_TRACE_BYTES);
    let mut pending_trace = Vec::new();
    let started = Instant::now();
    let status = (|| -> Result<_, String> {
        loop {
            drain_trace(&mut trace, &mut pending_trace, &mut on_step);
            drain(&mut log, &mut output)?;
            if let Some(status) = child.0.try_wait().map_err(|error| error.to_string())? {
                drain_trace(&mut trace, &mut pending_trace, &mut on_step);
                drain(&mut log, &mut output)?;
                return Ok(status);
            }
            if cancel.load(Ordering::Acquire) {
                return Err("Agent stopped".into());
            }
            if started.elapsed() >= Duration::from_secs(CODE_MODE_TIMEOUT_SECS) {
                return Err("Code Mode timed out. Narrow the lookup and retry.".into());
            }
            thread::sleep(Duration::from_millis(5));
        }
    })();
    let output = String::from_utf8_lossy(&output).into_owned();
    match status {
        Ok(status) => Ok(ToolResult {
            output,
            exit_code: Some(status.code().unwrap_or_else(|| 128 + status.signal().unwrap_or(1))),
        }),
        Err(error) => {
            if !output.is_empty() {
                on_partial_output(&output);
            }
            Err(error)
        }
    }
}
