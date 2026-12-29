use crate::services::{
    permissions::{Action, Permit},
    terminal::Session,
};
use serde_json::{json, Value};
use std::{
    io,
    process::Stdio,
    sync::atomic::{AtomicBool, Ordering},
    time::Duration,
};
use tokio::io::{AsyncRead, AsyncReadExt};

pub(crate) const TOOL: &str = "run_ssh_command";
pub(super) const RESULT_GUIDE: &str = concat!(
    "\nAnswer the latest request using the SSH output already collected. If it is sufficient, answer now without more tool calls. ",
    "For web applications, give one row per site: exact domain | website protocol and port | full upstream URL. ",
    "In the URL column, quote the complete proxy_pass value verbatim, including scheme, host, port, and any path. ",
    "Use listen and TLS for the website, and proxy_pass for the upstream. A TCP listener alone does not establish HTTP or HTTPS. ",
    "Example: listen 443 ssl and proxy_pass http://127.0.0.1:9001/api/ means Website HTTPS 443 | Upstream `http://127.0.0.1:9001/api/`. ",
    "If evidence is missing, say so. Keep reasoning brief and leave earlier requests outside the latest scope out of the answer."
);
pub(super) const THINKING_OUTPUT_LIMIT: u32 = 1024;

const COMMAND_BYTES: usize = 8192;
const STREAM_BYTES: usize = 16 * 1024;
const TIMEOUT: Duration = Duration::from_secs(60);

pub(crate) fn definition() -> Value {
    json!({
        "name": TOOL,
        "description": "Run one non-interactive shell command on the SSH server assigned to this turn. Follow ssh_access in runtime_environment for command approval. Each command starts from the login directory; include cd in the same command if needed. Returns stdout, stderr and exit code.",
        "strict": true,
        "parameters": {
            "type": "object",
            "properties": {"command": {"type": "string", "minLength": 1, "maxLength": COMMAND_BYTES}},
            "required": ["command"],
            "additionalProperties": false
        }
    })
}

pub(crate) fn command(args: &Value) -> Option<&str> {
    let fields = args.as_object()?;
    let command = fields.get("command")?.as_str()?;
    (fields.len() == 1
        && !command.trim().is_empty()
        && command.len() <= COMMAND_BYTES
        && !command.chars().any(|ch| {
            ch.is_control() && !matches!(ch, '\n' | '\t')
                || matches!(ch, '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}')
        }))
    .then_some(command)
}

pub(super) fn failure(status: &str, code: &str, message: &str) -> Value {
    json!({"status":status,"code":code,"error":message})
}

#[cfg(test)]
tokio::task_local! {
    pub(super) static TEST_EXEC: fn(&str, &str) -> std::process::Command;
}

pub(super) async fn execute(ssh: &Session, permit: Permit, cancelled: &AtomicBool) -> Value {
    let Action::SshCommand { session, command } = permit.action() else {
        return failure(
            "blocked",
            "SSH_PERMISSION",
            "The approval does not authorize an SSH command.",
        );
    };
    if session != &ssh.id || !ssh.authenticated_ssh() {
        return failure(
            "error",
            "SSH_UNAVAILABLE",
            "Reconnect the SSH server assigned to this turn.",
        );
    }
    #[cfg(test)]
    if let Ok(client) = TEST_EXEC.try_with(|exec| exec(session, command)) {
        return capture(client, cancelled).await;
    }
    match ssh.ssh_exec_command(command) {
        Ok(client) => capture(client, cancelled).await,
        Err(problem) => failure("error", "SSH_UNAVAILABLE", &problem),
    }
}

async fn drain(
    mut stream: impl AsyncRead + Unpin,
    output: &mut Vec<u8>,
    truncated: &mut bool,
) -> io::Result<()> {
    let mut buffer = [0; 4096];
    loop {
        let size = stream.read(&mut buffer).await?;
        if size == 0 {
            return Ok(());
        }
        let kept = size.min(STREAM_BYTES - output.len());
        output.extend_from_slice(&buffer[..kept]);
        *truncated |= kept < size;
    }
}

async fn capture(client: std::process::Command, cancelled: &AtomicBool) -> Value {
    if cancelled.load(Ordering::Acquire) {
        return failure("cancelled", "SSH_CANCELLED", "SSH command cancelled.");
    }
    let Ok(mut child) = tokio::process::Command::from(client)
        .kill_on_drop(true)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
    else {
        return failure(
            "error",
            "SSH_START",
            "Could not start the SSH command channel.",
        );
    };
    let stdout = child.stdout.take().expect("piped SSH stdout");
    let stderr = child.stderr.take().expect("piped SSH stderr");
    let (mut out, mut err) = (Vec::new(), Vec::new());
    let (mut out_truncated, mut err_truncated) = (false, false);
    let collect = async {
        let (status, (), ()) = tokio::try_join!(
            child.wait(),
            drain(stdout, &mut out, &mut out_truncated),
            drain(stderr, &mut err, &mut err_truncated)
        )?;
        Ok::<_, io::Error>(status)
    };
    let stop = async {
        while !cancelled.load(Ordering::Acquire) {
            tokio::time::sleep(Duration::from_millis(100)).await;
        }
    };
    let (status, code, message, exit) = tokio::select! {
        _ = stop => ("cancelled", Some("SSH_CANCELLED"), Some("SSH command cancelled."), None),
        result = tokio::time::timeout(TIMEOUT, collect) => match result {
            Err(_) => ("error", Some("SSH_TIMEOUT"), Some("SSH command timed out after 60 seconds."), None),
            Ok(Err(_)) => ("error", Some("SSH_IO"), Some("Could not collect the SSH command output."), None),
            Ok(Ok(exit)) if exit.success() => ("succeeded", None, None, exit.code()),
            Ok(Ok(exit)) => ("error", Some("SSH_EXIT"), Some("SSH returned an unsuccessful exit status."), exit.code()),
        }
    };
    json!({
        "status":status, "code":code, "error":message, "exitCode":exit,
        "stdout":String::from_utf8_lossy(&out), "stderr":String::from_utf8_lossy(&err),
        "stdoutTruncated":out_truncated, "stderrTruncated":err_truncated
    })
}
