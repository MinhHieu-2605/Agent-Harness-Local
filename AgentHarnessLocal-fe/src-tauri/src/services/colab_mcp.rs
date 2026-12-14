// Quản lý phiên MCP của notebook và chuyển yêu cầu model sang runtime Colab.
use crate::config::{COLAB_MCP_CONNECT_SECS, COLAB_MCP_PACKAGE};
use super::models::{model_timeout, types::ProbeError};
use serde::{Deserialize, Serialize};
use std::{
    future::Future,
    path::{Path, PathBuf},
    process::Stdio,
    sync::{Arc, Mutex},
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tokio::{
    io::{AsyncBufReadExt, AsyncWriteExt, BufReader},
    process::Command,
    sync::{mpsc, oneshot},
    time::timeout,
};

const COLAB_HOME: &str = "https://colab.research.google.com/";
const COLAB_SCRATCH: &str = "https://colab.research.google.com/notebooks/empty.ipynb";
const SAMPLE_NOTEBOOK: &str = include_str!("../../../src/assets/notebooks/apex-colab-qwen3.ipynb");
const COULD_NOT_START: &str = "Could not start Colab MCP.";
const COULD_NOT_OPEN: &str = "Could not open Google Colab in the default browser.";
const CONNECT_TIMED_OUT: &str = "Colab did not connect within 60 seconds.";
pub const MODEL_ID: &str = "apex-colab-gpu-qwen3-1-7b";
pub const MODEL_NAME: &str = "Qwen3 1.7B · Colab GPU";

#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Phase {
    #[default]
    Idle,
    Starting,
    Waiting,
    Connected,
    Disconnected,
    Error,
}

#[derive(Clone, Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    phase: Phase,
    connected_at: Option<u64>,
    notebook: Option<NotebookStatus>,
    model: Option<ModelStatus>,
    error: Option<&'static str>,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
enum NotebookStatus {
    Loading,
    Ready,
    Error,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
enum ModelStatus {
    Checking,
    Ready,
    NeedsModel,
    Timeout,
    Error,
}

struct ModelRequest {
    payload: serde_json::Value,
    timeout_seconds: Option<u32>,
    reply: oneshot::Sender<Result<String, ProbeError>>,
}

#[derive(Default)]
struct Session {
    generation: u64,
    status: Status,
    stop: Option<oneshot::Sender<()>>,
    target: String,
    requests: Option<mpsc::Sender<ModelRequest>>,
}

#[derive(Clone, Default)]
pub struct ColabMcp {
    session: Arc<Mutex<Session>>,
}

#[derive(Deserialize)]
#[serde(tag = "event", rename_all = "camelCase")]
enum BridgeEvent {
    Ready { port: u16, token: String },
    Connected,
    NotebookReady,
    NotebookError,
    ModelResult { status: String, answer: String },
    Disconnected,
}

pub fn notebook_url(notebook_id: Option<&str>) -> Result<String, String> {
    match notebook_id {
        Some(id)
            if !id.is_empty()
                && id.len() <= 200
                && id
                    .bytes()
                    .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_')) =>
        {
            Ok(format!("{COLAB_HOME}drive/{id}"))
        }
        Some(_) => Err("Enter a Google Colab notebook link.".into()),
        None => Ok(COLAB_HOME.into()),
    }
}

fn pairing_url(target: &str, port: u16, token: &str) -> Result<String, &'static str> {
    if port == 0
        || !(16..=128).contains(&token.len())
        || !token
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_'))
    {
        return Err(COULD_NOT_START);
    }
    let page = if target == COLAB_HOME {
        COLAB_SCRATCH
    } else {
        target
    };
    Ok(format!("{page}#mcpProxyToken={token}&mcpProxyPort={port}"))
}

impl ColabMcp {
    #[cfg(test)]
    pub(crate) fn test_connection(responses: Vec<impl Into<String>>) -> (Self, tokio::task::JoinHandle<Vec<serde_json::Value>>) {
        Self::test_connection_results(responses.into_iter().map(|response| Ok(response.into())).collect())
    }

    #[cfg(test)]
    pub(crate) fn test_connection_results(responses: Vec<Result<String, ProbeError>>) -> (Self, tokio::task::JoinHandle<Vec<serde_json::Value>>) {
        let colab = Self::default();
        let (sender, mut receiver) = mpsc::channel::<ModelRequest>(1);
        {
            let mut session = colab.session.lock().unwrap();
            session.status.phase = Phase::Connected;
            session.requests = Some(sender);
        }
        let state = colab.clone();
        let server = tokio::spawn(async move {
            let mut requests = Vec::new();
            for response in responses {
                let request = receiver.recv().await.expect("missing Colab model round");
                requests.push(request.payload);
                state.session.lock().unwrap().status.model = Some(ModelStatus::Ready);
                let _ = request.reply.send(response);
            }
            requests
        });
        (colab, server)
    }

    pub fn status(&self) -> Status {
        self.session.lock().unwrap().status.clone()
    }

    pub fn connection_generation(&self) -> Result<u64, ProbeError> {
        let current = self.session.lock().unwrap();
        if current.status.phase == Phase::Connected {
            Ok(current.generation)
        } else {
            Err(disconnected())
        }
    }

    pub(crate) fn require_generation(&self, generation: u64) -> Result<(), ProbeError> {
        if self.connection_generation()? == generation {
            Ok(())
        } else {
            Err(disconnected())
        }
    }

    pub async fn model_request(&self, generation: Option<u64>, payload: serde_json::Value, timeout_seconds: Option<u32>) -> Result<String, ProbeError> {
        let (send, receive) = oneshot::channel();
        {
            let mut current = self.session.lock().unwrap();
            if current.status.phase != Phase::Connected || generation.is_some_and(|id| id != current.generation) {
                return Err(disconnected());
            }
            if current.status.model == Some(ModelStatus::Checking) || current.status.notebook == Some(NotebookStatus::Loading) {
                return Err(ProbeError::new("colab_busy", "The Colab model is busy. Try again shortly."));
            }
            current.requests.as_ref().ok_or_else(disconnected)?
                .try_send(ModelRequest { payload, timeout_seconds, reply: send }).map_err(|_| disconnected())?;
            current.status.model = Some(ModelStatus::Checking);
        }
        receive.await.map_err(|_| disconnected())?
    }

    pub fn start<F, R>(
        &self,
        cache: PathBuf,
        notebook_id: Option<&str>,
        force: bool,
        open: F,
    ) -> Result<Status, String>
    where
        F: FnOnce(String) -> R + Send + 'static,
        R: Future<Output = Result<(), &'static str>> + Send + 'static,
    {
        let target = notebook_url(notebook_id)?;
        let (generation, stop, requests, status) = {
            let mut current = self.session.lock().unwrap();
            if !force && current.target == target
                && current.status.notebook != Some(NotebookStatus::Error)
                && matches!(
                    current.status.phase,
                    Phase::Starting | Phase::Waiting | Phase::Connected
                )
            {
                return Ok(current.status.clone());
            }
            if let Some(stop) = current.stop.take() {
                let _ = stop.send(());
            }
            let (send, receive) = oneshot::channel();
            let (request_tx, request_rx) = mpsc::channel(1);
            current.generation += 1;
            current.target = target.clone();
            current.stop = Some(send);
            current.requests = Some(request_tx);
            current.status = Status {
                phase: Phase::Starting,
                ..Status::default()
            };
            (current.generation, receive, request_rx, current.status.clone())
        };
        let state = self.clone();
        tauri::async_runtime::spawn(async move {
            let update = |phase, notebook| state.update(generation, phase, notebook, None);
            let set_model = |status| {
                let mut current = state.session.lock().unwrap();
                if current.generation == generation {
                    current.status.model = Some(status);
                }
            };
            tokio::select! {
                _ = stop => {}
                result = run(&cache, &target, open, update, requests, set_model) => {
                    match result {
                        Ok(()) => state.update(generation, Phase::Disconnected, None, None),
                        Err(error) => state.update(generation, Phase::Error, None, Some(error)),
                    }
                }
            }
        });
        Ok(status)
    }

    fn update(
        &self,
        generation: u64,
        phase: Phase,
        notebook: Option<NotebookStatus>,
        error: Option<&'static str>,
    ) {
        let mut current = self.session.lock().unwrap();
        if current.generation != generation {
            return;
        }
        if phase == Phase::Connected && current.status.phase != Phase::Connected {
            current.status.connected_at = Some(
                SystemTime::now()
                    .duration_since(UNIX_EPOCH)
                    .unwrap_or_default()
                    .as_millis() as u64,
            );
        }
        current.status.phase = phase;
        if phase != Phase::Connected {
            current.status.model = None;
        }
        current.status.notebook = notebook;
        current.status.error = error;
    }

    pub(crate) fn has_live_connection(&self) -> bool {
        matches!(self.status().phase, Phase::Starting | Phase::Waiting | Phase::Connected)
    }

    #[cfg(feature = "native-smoke")]
    pub(crate) fn smoke_set_connected(&self) {
        self.update(0, Phase::Connected, Some(NotebookStatus::Ready), None);
    }

    pub fn shutdown(&self) {
        let mut current = self.session.lock().unwrap();
        current.generation += 1;
        if let Some(stop) = current.stop.take() {
            let _ = stop.send(());
        }
        current.status = Status::default();
    }
}

fn bridge_command(cache: &Path, seed_sample: bool) -> Command {
    let bundled = cache.join("bin/uv");
    let program = if bundled.is_file() {
        bundled
    } else {
        PathBuf::from("uv")
    };
    let mut command = Command::new(program);
    command
        .args([
            "run",
            "--no-project",
            // The pinned colab-mcp release declares Requires-Python >=3.13.
            "--python",
            ">=3.13",
            "--with",
            COLAB_MCP_PACKAGE,
            "python",
            "-u",
            "-c",
            include_str!("colab_bridge.py"),
        ]);
    if seed_sample {
        command.arg(SAMPLE_NOTEBOOK);
    }
    command
        .current_dir(cache)
        .env("UV_CACHE_DIR", cache.join("uv-cache"))
        .env("GIT_TERMINAL_PROMPT", "0")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .kill_on_drop(true);
    #[cfg(unix)]
    command.process_group(0);
    command
}

async fn run<F, R>(
    cache: &Path,
    target: &str,
    open: F,
    update: impl Fn(Phase, Option<NotebookStatus>),
    mut requests: mpsc::Receiver<ModelRequest>,
    set_model: impl Fn(ModelStatus),
) -> Result<(), &'static str>
where
    F: FnOnce(String) -> R,
    R: Future<Output = Result<(), &'static str>>,
{
    std::fs::create_dir_all(cache).map_err(|_| COULD_NOT_START)?;
    let seed_sample = target == COLAB_HOME;
    let mut command = bridge_command(cache, seed_sample);
    let mut child = command.spawn().map_err(|error| {
        if error.kind() == std::io::ErrorKind::NotFound {
            "Colab MCP needs the uv runtime on this device."
        } else {
            COULD_NOT_START
        }
    })?;
    #[cfg(unix)]
    let _group = WorkerGroup(child.id());
    let stdout = child.stdout.take().ok_or(COULD_NOT_START)?;
    let mut stdin = child.stdin.take().ok_or(COULD_NOT_START)?;
    let mut lines = BufReader::new(stdout).lines();
    timeout(Duration::from_secs(COLAB_MCP_CONNECT_SECS), async {
        let ready = lines.next_line().await
            .map_err(|_| COULD_NOT_START)?
            .ok_or(COULD_NOT_START)?;
        let BridgeEvent::Ready { port, token } =
            serde_json::from_str(&ready).map_err(|_| COULD_NOT_START)?
        else {
            return Err(COULD_NOT_START);
        };
        open(pairing_url(target, port, &token)?)
            .await
            .map_err(|_| COULD_NOT_OPEN)?;
        update(Phase::Waiting, None);
        let event = lines.next_line().await.map_err(|_| "The Colab MCP connection ended.")?;
        if matches!(
            event.and_then(|line| serde_json::from_str(&line).ok()),
            Some(BridgeEvent::Connected)
        ) {
            Ok(())
        } else {
            Err("The Colab MCP connection ended.")
        }
    })
    .await
    .map_err(|_| CONNECT_TIMED_OUT)??;
    update(Phase::Connected, seed_sample.then_some(NotebookStatus::Loading));
    let mut pending = None;
    loop {
        let line = tokio::select! {
            line = lines.next_line() => match line {
                Ok(Some(line)) => line,
                _ => break,
            },
            Some(request) = requests.recv(), if pending.is_none() => {
                let mut data = serde_json::to_vec(&serde_json::json!({
                    "request": &request.payload,
                    "timeoutSeconds": request.timeout_seconds,
                })).map_err(|_| COULD_NOT_START)?;
                data.push(b'\n');
                stdin.write_all(&data).await.map_err(|_| "The Colab MCP connection ended.")?;
                pending = Some(request);
                continue;
            }
        };
        match serde_json::from_str(&line) {
            Ok(BridgeEvent::NotebookReady) if seed_sample => {
                update(Phase::Connected, Some(NotebookStatus::Ready));
            }
            Ok(BridgeEvent::NotebookError) if seed_sample => {
                update(Phase::Connected, Some(NotebookStatus::Error));
            }
            Ok(BridgeEvent::Disconnected) => break,
            Ok(BridgeEvent::ModelResult { status, answer }) if pending.is_some() => {
                let request = pending.take().unwrap();
                let (model, result) = match status.as_str() {
                    "ready" => (ModelStatus::Ready, Ok(answer)),
                    "contextLimit" => (ModelStatus::Ready, Err(ProbeError::new("context_limit", "This conversation is too large. Start a new chat or remove attachments."))),
                    "modelTimeout" => (ModelStatus::Timeout, Err(model_timeout::exceeded())),
                    "needsModel" => (ModelStatus::NeedsModel, Err(ProbeError::new("colab_needs_model", "Run the model loading cell on a Colab GPU first."))),
                    _ => (ModelStatus::Error, Err(ProbeError::new("colab_model_error", "Could not run the model in the Colab notebook."))),
                };
                set_model(model);
                let _ = request.reply.send(result);
            }
            _ => {}
        }
    }
    Ok(())
}

fn disconnected() -> ProbeError {
    ProbeError::new("colab_disconnected", "Connect a Colab notebook in Settings → Models.")
}

#[cfg(unix)]
struct WorkerGroup(Option<u32>);
#[cfg(unix)]
impl Drop for WorkerGroup {
    fn drop(&mut self) {
        if let Some(pid) = self.0 {
            unsafe { libc::kill(-(pid as libc::pid_t), libc::SIGTERM) };
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bridge_requests_a_python_version_supported_by_colab_mcp() {
        let command = bridge_command(Path::new("test-cache"), false);
        let args: Vec<_> = command.as_std().get_args().collect();
        assert!(args.windows(2).any(|pair| pair == ["--python", ">=3.13"]));
    }

    #[test]
    fn pairing_uses_the_saved_notebook_or_official_scratch_url() {
        let token = "test_pairing_token_42";
        let home = notebook_url(None).unwrap();
        assert!(pairing_url(&home, 4001, token)
            .unwrap()
            .starts_with(COLAB_SCRATCH));
        let notebook = notebook_url(Some("1Notebook_ID-42")).unwrap();
        assert_eq!(
            pairing_url(&notebook, 4001, token).unwrap(),
            format!("{COLAB_HOME}drive/1Notebook_ID-42#mcpProxyToken={token}&mcpProxyPort=4001")
        );
        assert!(notebook_url(Some("https://example.test")).is_err());
        assert!(pairing_url(&home, 0, token).is_err());
        assert!(pairing_url(&home, 4001, "token&another=value").is_err());
    }

    #[test]
    fn connection_time_requires_a_handshake_from_the_active_launch() {
        let mcp = ColabMcp::default();
        mcp.update(0, Phase::Waiting, None, None);
        assert!(mcp.status().connected_at.is_none());
        mcp.update(1, Phase::Connected, None, None);
        assert!(mcp.status().connected_at.is_none());
        mcp.update(0, Phase::Connected, Some(NotebookStatus::Loading), None);
        let time = mcp.status().connected_at.unwrap();
        mcp.update(0, Phase::Connected, Some(NotebookStatus::Ready), None);
        assert_eq!(mcp.status().notebook, Some(NotebookStatus::Ready));
        assert_eq!(mcp.status().connected_at, Some(time));
        mcp.update(0, Phase::Disconnected, None, None);
        assert_eq!(mcp.status().connected_at, Some(time));
    }
}
