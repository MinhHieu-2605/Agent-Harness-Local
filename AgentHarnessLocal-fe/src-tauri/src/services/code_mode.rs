// Code Mode executes model-written Python against a read-only, filtered project copy.
use super::{
    agent_types::{CodeModeStep, CodeModeStepStatus, CodeModeTool},
    code_sandbox::CodeSandbox,
};
use crate::config::{
    CODE_BOX_SYSTEM_PYTHON3, CODE_MODE_MEMORY_BYTES,
    CODE_MODE_OUTPUT_BYTES, CODE_MODE_TEMP_BYTES, CODE_MODE_TIMEOUT_SECS, CODE_MODE_TRACE_BYTES,
    CODE_MODE_TRACE_LIMIT,
};
use std::{
    io::{self, Read},
    os::{fd::AsRawFd, unix::process::CommandExt},
    path::{Path, PathBuf},
    process::{Child, Stdio},
    sync::atomic::{AtomicBool, Ordering},
    thread,
    time::{Duration, Instant},
};

struct RunningBox(Child);

pub(super) const PREFIX: &str = "/code ";

pub(super) fn allows_tool(name: &str) -> bool {
    matches!(name, "code_mode" | "create_directory" | "write_file")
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

fn nonblocking(pipe: &impl AsRawFd) -> io::Result<()> {
    let fd = pipe.as_raw_fd();
    let flags = unsafe { libc::fcntl(fd, libc::F_GETFL) };
    if flags == -1 || unsafe { libc::fcntl(fd, libc::F_SETFL, flags | libc::O_NONBLOCK) } == -1 {
        return Err(io::Error::last_os_error());
    }
    Ok(())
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
    code: &str,
    cancel: &AtomicBool,
    mut on_step: impl FnMut(CodeModeStep),
) -> Result<String, String> {
    let bwrap = Path::new("/usr/bin/bwrap");
    let python = Path::new(CODE_BOX_SYSTEM_PYTHON3);
    if !bwrap.is_file() || !python.is_file() {
        return Err("Code Mode requires Bubblewrap and system Python 3.".into());
    }
    let sandbox = CodeSandbox::prepare_agent_box(Some(project), private)?;
    if cancel.load(Ordering::Acquire) {
        return Err("Agent stopped".into());
    }
    let (mut command, trace) = sandbox.orchestration_command(bwrap, python, code)?;
    command
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    // Async-signal-safe calls only between fork and exec.
    unsafe {
        command.pre_exec(|| {
            for (resource, maximum) in [
                (libc::RLIMIT_AS, CODE_MODE_MEMORY_BYTES),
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
    let mut stdout = child
        .0
        .stdout
        .take()
        .ok_or("Code Mode stdout unavailable")?;
    let mut stderr = child
        .0
        .stderr
        .take()
        .ok_or("Code Mode stderr unavailable")?;
    nonblocking(&stdout).map_err(|error| error.to_string())?;
    nonblocking(&stderr).map_err(|error| error.to_string())?;
    let mut output = Vec::new();
    let mut diagnostics = Vec::new();
    let mut trace = trace.take(CODE_MODE_TRACE_BYTES);
    let mut pending_trace = Vec::new();
    let started = Instant::now();
    loop {
        drain_trace(&mut trace, &mut pending_trace, &mut on_step);
        if cancel.load(Ordering::Acquire) {
            return Err("Agent stopped".into());
        }
        if started.elapsed() >= Duration::from_secs(CODE_MODE_TIMEOUT_SECS) {
            return Err("Code Mode timed out. Narrow the lookup and retry.".into());
        }
        drain(&mut stdout, &mut output)?;
        drain(&mut stderr, &mut diagnostics)?;
        if let Some(status) = child.0.try_wait().map_err(|error| error.to_string())? {
            drain_trace(&mut trace, &mut pending_trace, &mut on_step);
            drain(&mut stdout, &mut output)?;
            drain(&mut stderr, &mut diagnostics)?;
            if status.success() {
                return String::from_utf8(output).map_err(|_| "Code Mode output must be UTF-8.".into());
            }
            let diagnostics = String::from_utf8_lossy(&diagnostics);
            return Err(format!(
                "Code Mode failed ({status}). {}",
                diagnostics.trim()
            ));
        }
        thread::sleep(Duration::from_millis(5));
    }
}
