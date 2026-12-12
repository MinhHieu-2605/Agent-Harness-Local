// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Tiến trình riêng cho kết quả ngay dưới code, không điều khiển Terminal chính ===
use crate::{
    services::terminal::{OutputChunk, TerminalMeta, Terminals},
    NativeState,
};
use serde::Deserialize;
use std::{collections::HashMap, sync::Mutex};
use tauri::{AppHandle, Manager, Webview};
#[derive(Default)]
pub struct CodeRuns {
    sessions: Terminals,
    owners: Mutex<HashMap<String, String>>,
    epochs: Mutex<HashMap<String, u64>>,
}
impl CodeRuns {
    fn epoch(&self, owner: &str) -> u64 {
        self.epochs
            .lock()
            .ok()
            .and_then(|map| map.get(owner).copied())
            .unwrap_or(0)
    }
    fn check(&self, owner: &str, id: &str) -> Result<(), String> {
        if self
            .owners
            .lock()
            .map_err(|_| "Code runs are busy")?
            .get(id)
            .is_some_and(|value| value == owner)
        {
            Ok(())
        } else {
            Err("Code run is closed.".into())
        }
    }
    pub fn shutdown(&self) {
        self.sessions.shutdown();
    }
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct RunRequest {
    session_id: String,
    code: String,
    language: String,
}
#[tauri::command]
pub(super) async fn code_run_start(
    window: Webview,
    app: AppHandle,
    request: RunRequest,
) -> Result<TerminalMeta, String> {
    super::allowed(&window)?;
    if request.code.len() > crate::config::TERMINAL_CODE_BYTES {
        return Err("Code exceeds the run limit.".into());
    }
    let owner = window.label().to_string();
    let epoch = app.state::<CodeRuns>().epoch(&owner);
    let worker = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let state = worker.state::<NativeState>();
        let value = state.store.load_session(&request.session_id)?;
        let project_id = value
            .get("folderId")
            .and_then(serde_json::Value::as_str)
            .map(String::from);
        let cwd = if let Some(id) = &project_id {
            state.store.get_project_root(id)?
        } else {
            worker.path().home_dir().map_err(|e| e.to_string())?
        };
        let runs = worker.state::<CodeRuns>();
        let meta = runs
            .sessions
            .run_code(project_id, cwd, &request.language, &request.code)?;
        let epochs = runs.epochs.lock().map_err(|_| "Code runs are busy")?;
        if epochs.get(&owner).copied().unwrap_or(0) != epoch {
            let _ = runs.sessions.close(&meta.id, true);
            return Err("Code run was cancelled.".into());
        }
        if let Ok(mut owners) = runs.owners.lock() {
            owners.insert(meta.id.clone(), owner);
        } else {
            let _ = runs.sessions.close(&meta.id, true);
            return Err("Code runs are busy".into());
        }
        Ok(meta)
    })
    .await
    .map_err(|e| e.to_string())?
}
#[tauri::command]
pub(super) fn code_run_read(
    window: Webview,
    app: AppHandle,
    id: String,
    cursor: u64,
) -> Result<OutputChunk, String> {
    super::allowed(&window)?;
    let runs = app.state::<CodeRuns>();
    runs.check(window.label(), &id)?;
    runs.sessions.get(&id)?.read_mode(cursor, false)
}
#[tauri::command]
pub(super) fn code_run_resize(
    window: Webview,
    app: AppHandle,
    id: String,
    cols: u16,
    rows: u16,
) -> Result<(), String> {
    super::allowed(&window)?;
    let runs = app.state::<CodeRuns>();
    runs.check(window.label(), &id)?;
    runs.sessions.get(&id)?.resize(cols, rows)
}
#[tauri::command]
pub(super) async fn code_run_stop(
    window: Webview,
    app: AppHandle,
    id: String,
) -> Result<(), String> {
    super::allowed(&window)?;
    let runs = app.state::<CodeRuns>();
    runs.check(window.label(), &id)?;
    let session = runs.sessions.get(&id)?;
    tauri::async_runtime::spawn_blocking(move || {
        session.terminate();
    })
    .await
    .map_err(|e| e.to_string())
}
#[tauri::command]
pub(super) async fn code_run_close(
    window: Webview,
    app: AppHandle,
    id: String,
) -> Result<(), String> {
    super::allowed(&window)?;
    let runs = app.state::<CodeRuns>();
    if runs.check(window.label(), &id).is_err() {
        return Ok(());
    }
    let worker = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let runs = worker.state::<CodeRuns>();
        runs.sessions.close(&id, true)?;
        runs.owners
            .lock()
            .map_err(|_| "Code runs are busy")?
            .remove(&id);
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}
pub fn owner_closed(app: &AppHandle, owner: &str) {
    if let Some(runs) = app.try_state::<CodeRuns>() {
        if let Ok(mut epochs) = runs.epochs.lock() {
            *epochs.entry(owner.into()).or_default() += 1;
            if let Ok(mut owners) = runs.owners.lock() {
                let ids: Vec<_> = owners
                    .iter()
                    .filter(|(_, value)| value.as_str() == owner)
                    .map(|(id, _)| id.clone())
                    .collect();
                for id in ids {
                    let _ = runs.sessions.close(&id, true);
                    owners.remove(&id);
                }
            }
        }
    }
}
#[tauri::command]
pub(super) fn code_run_status(
    window: Webview,
    app: AppHandle,
    id: String,
) -> Result<TerminalMeta, String> {
    super::allowed(&window)?;
    let runs = app.state::<CodeRuns>();
    runs.check(window.label(), &id)?;
    Ok(runs.sessions.get(&id)?.metadata())
}
#[tauri::command]
pub(super) async fn code_run_write(
    window: Webview,
    app: AppHandle,
    id: String,
    data: Vec<u8>,
) -> Result<(), String> {
    super::allowed(&window)?;
    let runs = app.state::<CodeRuns>();
    runs.check(window.label(), &id)?;
    let session = runs.sessions.get(&id)?;
    tauri::async_runtime::spawn_blocking(move || session.write(&data))
        .await
        .map_err(|e| e.to_string())?
}
