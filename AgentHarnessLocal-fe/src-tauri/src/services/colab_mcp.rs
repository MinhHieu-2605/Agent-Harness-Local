// Quản lý phiên MCP của notebook và chuyển yêu cầu model sang runtime Colab.
use crate::config::{COLAB_MCP_CONNECT_SECS, COLAB_MCP_PACKAGE};
use super::models::{model_timeout, types::ProbeError};
use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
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
#[derive(Clone, Copy)]
pub struct ColabModel<'a> {
    pub id: &'a str,
    pub name: &'a str,
    pub repo: &'a str,
}

pub const MODELS: [ColabModel<'static>; 4] = [
    ColabModel { id: MODEL_ID, name: "Qwen3 1.7B · Colab GPU", repo: "Qwen/Qwen3-1.7B" },
    ColabModel { id: "apex-colab-gpu-qwen3-0-6b", name: "Qwen3 0.6B · Colab GPU", repo: "Qwen/Qwen3-0.6B" },
    ColabModel { id: "apex-colab-gpu-qwen3-4b", name: "Qwen3 4B · Colab GPU", repo: "Qwen/Qwen3-4B" },
    ColabModel { id: "apex-colab-gpu-qwen3-8b", name: "Qwen3 8B · Colab GPU", repo: "Qwen/Qwen3-8B" },
];

pub fn find_model(id: &str) -> Option<ColabModel<'static>> {
    MODELS.into_iter().find(|model| model.id == id)
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelConfig {
    pub id: String,
    pub name: String,
    pub repo: String,
    pub format: String,
    pub context: u32,
    pub output: u32,
    pub thinking: bool,
    pub tools: bool,
}

impl From<ColabModel<'_>> for ModelConfig {
    fn from(m: ColabModel<'_>) -> Self {
        Self { id: m.id.into(), name: m.name.into(), repo: m.repo.into(), format: "fp16".into(),
            context: 16384, output: 4096, thinking: true, tools: true }
    }
}

impl ModelConfig {
    pub fn view(&self) -> ColabModel<'_> {
        ColabModel { id: &self.id, name: &self.name, repo: &self.repo }
    }

    fn apply(&self, payload: &mut serde_json::Value) {
        let output = if payload["outputTokens"] == crate::config::MODEL_CHAT_TOKENS {
            self.output
        } else {
            self.output.min(payload["outputTokens"].as_u64().unwrap_or(1) as u32)
        };
        payload["inputTokens"] = (self.context - output).into();
        payload["outputTokens"] = output.into();
        if !self.thinking { payload["thinking"] = false.into(); }
        if !self.tools { payload.as_object_mut().unwrap().remove("tools"); }
    }
}

pub fn valid_repo(repo: &str) -> bool {
    repo.len() <= 193 && repo.split('/').count() == 2 && repo.split('/').all(|part|
        !part.is_empty() && part.len() <= 96 && !part.starts_with(['.', '-']) &&
        !part.ends_with(['.', '-']) && !part.contains("..") && !part.contains("--") &&
        part.bytes().all(|c| c.is_ascii_alphanumeric() || matches!(c, b'_' | b'-' | b'.')))
}

// Chỉ cho phép cấu hình dữ liệu. Mã Python luôn lấy từ notebook đóng gói.
pub fn notebook_selection(models: &[ModelConfig]) -> Result<serde_json::Value, ProbeError> {
    let invalid = || ProbeError::new("colab_selection", "Invalid Colab model settings.");
    if models.len() > 64 { return Err(invalid()); }
    let mut repos = Vec::new();
    let mut formats = HashMap::new();
    for (i, m) in models.iter().enumerate() {
        let known = find_model(&m.id).is_some_and(|preset| preset.repo == m.repo);
        let custom = m.id.strip_prefix("apex-colab-user-").is_some_and(|id|
            !id.is_empty() && id.len() <= 64 && id.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-'));
        if !(known || custom) || !valid_repo(&m.repo) || m.name.trim().is_empty() || m.name.len() > 512 ||
            !matches!(m.format.as_str(), "auto" | "fp16" | "bf16" | "8bit" | "4bit") ||
            !(512..=2097152).contains(&m.context) || m.output == 0 || m.output >= m.context ||
            m.output > 65536 || models[..i].iter().any(|other| other.id == m.id || other.repo.eq_ignore_ascii_case(&m.repo)) {
            return Err(invalid());
        }
        repos.push(&m.repo);
        formats.insert(&m.repo, &m.format);
    }
    Ok(serde_json::json!({"loadModels":repos, "formats":formats}))
}

pub fn load_selection(models: &[ModelConfig]) -> Result<serde_json::Value, ProbeError> {
    let invalid = || ProbeError::new("colab_selection", "Invalid Colab model settings.");
    if models.is_empty() { return Err(invalid()); }
    let mut request = notebook_selection(models)?;
    let notebook: serde_json::Value = serde_json::from_str(SAMPLE_NOTEBOOK).map_err(|_| invalid())?;
    let cells = notebook["cells"].as_array().ok_or_else(invalid)?;
    let mut scripts = Vec::new();
    for name in ["model-loader", "free-memory", "load-model", "install"] {
        let cell = cells.iter().find(|cell| cell["id"] == name).ok_or_else(invalid)?;
        let source = cell["source"].as_array().ok_or_else(invalid)?;
        scripts.push(source.iter().filter_map(|line| line.as_str()).collect::<String>());
    }
    request["loadCells"] = scripts.into();
    Ok(request)
}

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
    loaded_models: Option<Vec<String>>,
    applied_models: Vec<ModelConfig>,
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

type ModelResponse = (String, Option<serde_json::Value>);

// Compare the final request after applying the selected model's configuration.
// Only an allowlist of counters and booleans goes into the public activity log.
fn delivery_trace(payload: &serde_json::Value, receipt: &serde_json::Value) -> Option<serde_json::Value> {
    use serde_json::json;
    use sha2::{Digest, Sha256};
    if payload["traceDelivery"] != true { return None; }
    let mut ordered = payload.clone();
    ordered.sort_all_objects();
    let digest = format!("{:x}", Sha256::digest(serde_json::to_vec(&ordered).ok()?));
    let tools: Vec<_> = payload["tools"].as_array().into_iter().flatten()
        .filter_map(|tool| tool["function"]["name"].as_str()).collect();
    let received = receipt["digest"].is_string();
    let matched = receipt["digest"] == digest;
    let template = receipt["systemInTemplate"] == true
        && receipt["toolNamesInTemplate"].as_u64() == Some(tools.len() as u64);
    let generated = receipt["outputTokens"].as_u64().is_some_and(|count| count > 0);
    Some(json!({
        "status": if !received { "unconfirmed" } else if matched && template && generated && receipt["modelMatches"] == true { "matched" } else { "mismatch" },
        "sent": {"model": payload["model"], "messages": payload["messages"].as_array().map(Vec::len),
            "systemBytes": payload["messages"][0]["content"].as_str().map(str::len), "tools": tools},
        "received": {"receipt": received, "requestMatches": received.then_some(matched),
            "modelMatches": receipt["modelMatches"].as_bool()},
        "template": {"systemPresent": receipt["systemInTemplate"].as_bool(),
            "toolNamesPresent": receipt["toolNamesInTemplate"].as_u64()},
        "generation": {"inputTokens": receipt["inputTokens"].as_u64(), "outputTokens": receipt["outputTokens"].as_u64()}
    }))
}

struct ModelRequest {
    payload: serde_json::Value,
    timeout_seconds: Option<u32>,
    reply: oneshot::Sender<Result<ModelResponse, ProbeError>>,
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
    ModelResult { id: u64, status: String, answer: String, #[serde(default)] receipt: serde_json::Value },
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
                let _ = request.reply.send(response.map(|text| (text, None)));
            }
            requests
        });
        (colab, server)
    }

    pub async fn load(&self, models: Vec<ModelConfig>) -> Result<(), ProbeError> {
        let generation = self.connection_generation()?;
        let payload = load_selection(&models)?;
        self.model_request(Some(generation), payload, None).await?;
        let mut current = self.session.lock().unwrap();
        if current.generation != generation { return Err(disconnected()); }
        current.status.applied_models = models;
        Ok(())
    }

    pub fn resolve(&self, id: &str) -> Option<ModelConfig> {
        let current = self.session.lock().unwrap();
        current.status.applied_models.iter().find(|m| m.id == id).cloned()
            .or_else(|| find_model(id).map(ModelConfig::from))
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
        self.request_with_trace(generation, payload, timeout_seconds).await.map(|(answer, _)| answer)
    }

    pub(crate) async fn request_with_trace(&self, generation: Option<u64>, mut payload: serde_json::Value, timeout_seconds: Option<u32>) -> Result<ModelResponse, ProbeError> {
        let (send, receive) = oneshot::channel();
        {
            let mut current = self.session.lock().unwrap();
            if current.status.phase != Phase::Connected || generation.is_some_and(|id| id != current.generation) {
                return Err(disconnected());
            }
            if current.status.notebook == Some(NotebookStatus::Loading) {
                return Err(ProbeError::new("colab_busy", "The Colab model is busy. Try again shortly."));
            }
            let checking = payload.is_null() || payload.get("loadModels").is_some();
            if checking && current.status.model == Some(ModelStatus::Checking) {
                return Err(ProbeError::new("colab_busy", "The Colab model is busy. Try again shortly."));
            }
            if let Some(config) = current.status.applied_models.iter().find(|m| payload["model"] == m.repo) {
                config.apply(&mut payload);
            }
            current.requests.as_ref().ok_or_else(disconnected)?
                .try_send(ModelRequest { payload, timeout_seconds, reply: send })
                .map_err(|err| match err {
                    mpsc::error::TrySendError::Closed(_) => disconnected(),
                    mpsc::error::TrySendError::Full(_) => ProbeError::new("colab_busy", "Colab queue is full."),
                })?;
            if checking {
                current.status.model = Some(ModelStatus::Checking);
            }
        }
        receive.await.map_err(|_| disconnected())?
    }

    pub fn start<F, R>(
        &self,
        cache: PathBuf,
        notebook_id: Option<&str>,
        force: bool,
        selection: Option<serde_json::Value>,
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
            let (request_tx, request_rx) = mpsc::channel(8);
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
            let set_model = |status, models| {
                let mut current = state.session.lock().unwrap();
                if current.generation == generation {
                    current.status.model = Some(status);
                    current.status.loaded_models = models;
                }
            };
            tokio::select! {
                _ = stop => {}
                result = run(&cache, &target, selection, open, update, requests, set_model) => {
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
            current.status.loaded_models = None;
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
    selection: Option<serde_json::Value>,
    open: F,
    update: impl Fn(Phase, Option<NotebookStatus>),
    requests: mpsc::Receiver<ModelRequest>,
    set_model: impl Fn(ModelStatus, Option<Vec<String>>),
) -> Result<(), &'static str>
where
    F: FnOnce(String) -> R,
    R: Future<Output = Result<(), &'static str>>,
{
    std::fs::create_dir_all(cache).map_err(|_| COULD_NOT_START)?;
    let seed_sample = target == COLAB_HOME;
    let mut command = bridge_command(cache, seed_sample);
    if let Some(selection) = selection {
        command.env("APEX_NOTEBOOK_SELECTION", selection.to_string());
    }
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
    let stdin = child.stdin.take().ok_or(COULD_NOT_START)?;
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
    route_requests(lines, stdin, requests, seed_sample, update, set_model).await
}

async fn route_requests(
    mut lines: tokio::io::Lines<impl tokio::io::AsyncBufRead + Unpin>,
    mut stdin: impl tokio::io::AsyncWrite + Unpin,
    mut requests: mpsc::Receiver<ModelRequest>,
    seed_sample: bool,
    update: impl Fn(Phase, Option<NotebookStatus>),
    set_model: impl Fn(ModelStatus, Option<Vec<String>>),
) -> Result<(), &'static str> {
    // Mỗi phản hồi chỉ được chuyển về đúng phiên đã gửi yêu cầu.
    let mut pending = HashMap::<u64, ModelRequest>::new();
    let mut next_id = 0_u64;
    let mut cancellation = tokio::time::interval(Duration::from_millis(250));
    loop {
        let line = tokio::select! {
            line = lines.next_line() => match line {
                Ok(Some(line)) => line,
                _ => break,
            },
            _ = cancellation.tick(), if !pending.is_empty() => {
                let cancelled: Vec<_> = pending.iter()
                    .filter_map(|(&id, request)| request.reply.is_closed().then_some(id)).collect();
                for id in cancelled {
                    pending.remove(&id);
                    let line = format!("{{\"cancel\":{id}}}\n");
                    stdin.write_all(line.as_bytes()).await.map_err(|_| "The Colab MCP connection ended.")?;
                }
                continue;
            }
            Some(request) = requests.recv(), if pending.len() < 4 => {
                if request.reply.is_closed() {
                    continue;
                }
                next_id += 1;
                let mut data = serde_json::to_vec(&serde_json::json!({
                    "id": next_id,
                    "request": &request.payload,
                    "timeoutSeconds": request.timeout_seconds,
                })).map_err(|_| COULD_NOT_START)?;
                data.push(b'\n');
                stdin.write_all(&data).await.map_err(|_| "The Colab MCP connection ended.")?;
                pending.insert(next_id, request);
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
            Ok(BridgeEvent::ModelResult { id, status, answer, receipt }) => {
                let Some(request) = pending.remove(&id) else { continue };
                let checking = request.payload.is_null() || request.payload.get("loadModels").is_some();
                let loaded = if status == "needsModel" {
                    Some(Vec::new())
                } else if checking {
                    serde_json::from_str::<Vec<String>>(&answer).ok()
                } else {
                    None
                };
                let (model, result) = match status.as_str() {
                    "ready" => (ModelStatus::Ready, Ok((answer, delivery_trace(&request.payload, &receipt)))),
                    "contextLimit" => (ModelStatus::Ready, Err(ProbeError::new("context_limit", "This conversation is too large. Start a new chat or remove attachments."))),
                    "syncError" => (ModelStatus::Error, Err(ProbeError::new("colab_sync", "Could not update the model selection cell."))),
                    "busy" => (ModelStatus::Ready, Err(ProbeError::new("colab_busy", "Stop active Colab chats before changing models."))),
                    "setup" => (ModelStatus::Error, Err(ProbeError::new("colab_setup", "Select a GPU and run cells 1 and 2 in Colab first."))),
                    "modelTimeout" => (ModelStatus::Timeout, Err(model_timeout::exceeded())),
                    "outOfMemory" => (ModelStatus::Error, Err(ProbeError::new("colab_memory", "Not enough Colab GPU memory. Load fewer or smaller models."))),
                    "needsModel" => (ModelStatus::NeedsModel, Err(ProbeError::new("colab_needs_model", "Run the model loading cell on a Colab GPU first."))),
                    _ => (ModelStatus::Error, Err(ProbeError::new("colab_model_error", "Could not run the model in the Colab notebook."))),
                };
                if checking {
                    set_model(model, loaded);
                }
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
    fn delivery_requires_the_same_request_template_and_generation() {
        use serde_json::json;
        let mut payload = json!({"traceDelivery": true, "model": "Qwen/Qwen3-1.7B", "messages": [{"role": "system", "content": "Mở tài liệu · test"}, {"role": "user", "content": "private text"}], "tools": [{"type": "function", "function": {"name": "web_search"}}]});
        // Fixed receipt from the Python serializer, including non-ASCII text.
        let mut receipt = json!({"digest":"29c663e789dcce5fd79a5b7f65078ed3cafe001725fb3a50c900c1601a877dfa",
            "modelMatches":true, "systemInTemplate":true, "toolNamesInTemplate":1,
            "inputTokens":42, "outputTokens":17, "ignored":"private text"});
        let trace = delivery_trace(&payload, &receipt).unwrap();
        assert_eq!(trace["status"], "matched");
        assert!(!trace.to_string().contains("private text"));
        assert!(!trace.to_string().contains("digest"));
        assert_eq!(delivery_trace(&payload, &json!(null)).unwrap()["status"], "unconfirmed");
        for (key, wrong) in [("modelMatches",json!(false)), ("toolNamesInTemplate",json!(0)),
            ("systemInTemplate",json!(false)), ("outputTokens",json!(0))] {
            let original = receipt[key].take();
            receipt[key] = wrong;
            assert_eq!(delivery_trace(&payload, &receipt).unwrap()["status"], "mismatch");
            receipt[key] = original;
        }
        payload["messages"][0]["content"] = json!("different");
        assert_eq!(delivery_trace(&payload, &receipt).unwrap()["status"], "mismatch");
    }

    #[test]
    fn selection_uses_bundled_loader_and_known_models() {
        assert!(load_selection(&[]).is_err());
        assert!(load_selection(&[ModelConfig { repo: "../bad".into(), ..MODELS[0].into() }]).is_err());
        let selection = load_selection(&[MODELS[0].into(), MODELS[1].into()]).unwrap();
        assert_eq!(selection["loadModels"], serde_json::json!([MODELS[0].repo, MODELS[1].repo]));
        assert_eq!(selection["loadCells"].as_array().unwrap().len(), 4);
        assert!(selection["loadCells"][0].as_str().unwrap().contains("def load_pair"));
    }

    #[tokio::test]
    async fn custom_models_keep_loader_and_inference_settings() {
        let custom = ModelConfig {
            id: "apex-colab-user-test".into(), repo: "Example/Chat_2-7B".into(), name: "Example".into(),
            format: "4bit".into(), context: 8192, output: 1024, tools: false, thinking: false,
        };
        assert!(load_selection(&[custom.clone(),custom.clone()]).is_err());
        for invalid in ["../bad","org/../../file","org/repo;cmd","org/repo/sub","https://host/x"] {
            assert!(!valid_repo(invalid));
        }
        let (colab, server) = ColabMcp::test_connection(vec!["ready", "answer"]);
        colab.load(vec![custom.clone()]).await.unwrap();
        let loaded = colab.resolve(&custom.id).unwrap();
        assert_eq!(loaded.view().repo, custom.repo);
        colab.model_request(Some(0), serde_json::json!({
            "model":custom.repo, "tools":[{}], "thinking":true,
            "inputTokens":12288, "outputTokens":crate::config::MODEL_CHAT_TOKENS
        }), None).await.unwrap();
        let requests = server.await.unwrap();
        assert_eq!(requests[0]["formats"]["Example/Chat_2-7B"], "4bit");
        assert_eq!(requests[1]["inputTokens"], 7168);
        assert_eq!(requests[1]["outputTokens"], 1024);
        assert_eq!(requests[1]["thinking"], false);
        assert!(requests[1].get("tools").is_none());
    }

    #[tokio::test]
    async fn concurrent_turns_keep_their_model_and_accept_reversed_results() {
        let colab = ColabMcp::default();
        let (tx, rx) = mpsc::channel(4);
        {
            let mut session = colab.session.lock().unwrap();
            session.requests = Some(tx);
            session.status.phase = Phase::Connected;
        }
        let (app, bridge) = tokio::io::duplex(4096);
        let (reader, writer) = tokio::io::split(app);
        let router = tokio::spawn(route_requests(
            BufReader::new(reader).lines(), writer, rx, false, |_, _| {}, |_, _| {},
        ));
        let (reader, mut writer) = tokio::io::split(bridge);
        let mut lines = BufReader::new(reader).lines();
        let simulate = async {
            let mut events = Vec::new();
            for _ in 0..2 {
                let line = lines.next_line().await.unwrap().unwrap();
                let call: serde_json::Value = serde_json::from_str(&line).unwrap();
                events.push(serde_json::json!({
                    "event":"modelResult", "id":call["id"], "status":"ready",
                    "answer":call["request"]["model"]
                }));
            }
            for event in events.iter().rev() {
                writer.write_all(format!("{event}\n").as_bytes()).await.unwrap();
            }
            writer.shutdown().await.unwrap();
        };
        let request = |model: ColabModel| colab.model_request(
            Some(0), serde_json::json!({"model":model.repo}), None,
        );
        let (a, b, _) = timeout(Duration::from_secs(3), async {
            tokio::join!(request(MODELS[0]), request(MODELS[1]), simulate)
        }).await.unwrap();
        assert_eq!(a.unwrap(), MODELS[0].repo);
        assert_eq!(b.unwrap(), MODELS[1].repo);
        router.await.unwrap().unwrap();
    }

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
