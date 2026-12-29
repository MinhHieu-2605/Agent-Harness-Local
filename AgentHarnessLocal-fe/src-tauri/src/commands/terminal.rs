use crate::{NativeState,services::terminal::{self,Terminals,TerminalMeta,OutputChunk,ShellInfo}};
use base64::Engine;
use crate::config::{TERMINAL_WINDOW_WIDTH,TERMINAL_WINDOW_HEIGHT,TERMINAL_WINDOW_MIN_WIDTH,TERMINAL_WINDOW_MIN_HEIGHT};
use serde::{Serialize,Deserialize};
use std::sync::{Mutex,atomic::{AtomicBool,Ordering}};
use tauri::{Manager,Emitter,Webview,WebviewUrl,WebviewWindowBuilder};
const HOST:&str="terminal-window";
pub struct TerminalRuntime {pub sessions:Terminals,pub detached:AtomicBool,active:Mutex<Option<String>>,ssh_active:Mutex<Option<String>>,pub(super) ssh_profiles_change:Mutex<()>,ssh_file_save:Mutex<()>,shells:Mutex<Vec<ShellInfo>>}
impl Default for TerminalRuntime {fn default()->Self{Self{sessions:Terminals::default(),detached:false.into(),active:Mutex::new(None),ssh_active:Mutex::new(None),ssh_profiles_change:Mutex::new(()),ssh_file_save:Mutex::new(()),shells:Mutex::new(terminal::shells())}}}
#[derive(Serialize)]
#[serde(rename_all="camelCase")]
pub struct TerminalState {sessions:Vec<TerminalMeta>,shells:Vec<ShellInfo>,active_id:Option<String>,detached:bool,maximized:bool,can_dock:bool,ssh_profiles:Vec<crate::storage::ssh::SshProfile>}
#[derive(Deserialize)]
#[serde(rename_all="camelCase")]
pub struct CreateRequest {project_id:Option<String>,shell:String,ssh:Option<terminal::SshConnection>,#[serde(default)] new_tab:bool,#[serde(default)] start_in_background:bool}
fn allowed(window:&Webview)->Result<(),String>{if matches!(window.label(),"main"|"terminal-window")&&window.window().label()==window.label(){Ok(())}else{Err("This window cannot access terminal sessions.".into())}}
fn owner(window:&Webview,app:&tauri::AppHandle)->Result<(),String>{allowed(window)?;let detached=app.state::<TerminalRuntime>().detached.load(Ordering::Acquire);if window.label()==if detached{HOST}else{"main"}{Ok(())}else{Err("Use the terminal owner window.".into())}}
fn main_only(window: &Webview) -> Result<(), String> {
    allowed(window)?;
    if window.label() == "main" { Ok(()) } else { Err("Open SSH in the main window.".into()) }
}

fn session_owner(window: &Webview, app: &tauri::AppHandle, id: &str) -> Result<bool, String> {
    allowed(window)?;
    let ssh = app.state::<TerminalRuntime>().sessions.get(id)?.is_ssh();
    if ssh { main_only(window)?; } else { owner(window, app)?; }
    Ok(ssh)
}

fn snapshot(app:&tauri::AppHandle)->TerminalState { scoped_snapshot(app, false) }

fn scoped_snapshot(app: &tauri::AppHandle, ssh: bool) -> TerminalState {
    let runtime = app.state::<TerminalRuntime>();
    let sessions: Vec<_> = runtime.sessions.list().into_iter()
        .filter(|session| (session.shell == "ssh") == ssh).collect();
    let active = if ssh { &runtime.ssh_active } else { &runtime.active };
    let selected = active.lock().ok().and_then(|active| active.clone());
    let active_id=selected.filter(|id|sessions.iter().any(|session|&session.id==id)).or_else(||sessions.last().map(|session|session.id.clone()));
    TerminalState{sessions,shells:if ssh { Vec::new() } else { runtime.shells.lock().map(|shells|shells.clone()).unwrap_or_default() },active_id,detached:!ssh && runtime.detached.load(Ordering::Acquire),maximized:!ssh && app.get_window(HOST).is_some_and(|window|window.is_maximized().unwrap_or(false)),can_dock:app.get_window("main").is_some(),ssh_profiles:Vec::new()}
}
fn ssh_snapshot(app: &tauri::AppHandle) -> Result<TerminalState, String> {
    let mut snapshot = scoped_snapshot(app, true);
    snapshot.ssh_profiles = app.state::<NativeState>().store.ssh_profiles()?;
    for session in &mut snapshot.sessions {
        if let Some(profile) = snapshot.ssh_profiles.iter().find(|profile| {
            session.ssh.as_ref().is_some_and(|ssh| ssh.connection.same_server(&profile.connection))
        }) {
            session.title = profile.connection.title().to_owned();
        }
    }
    Ok(snapshot)
}

#[tauri::command]
pub async fn terminal_state(window: Webview, app: tauri::AppHandle, ssh: Option<bool>) -> Result<TerminalState, String> {
    let ssh = ssh.unwrap_or(false);
    if ssh { main_only(&window)?; } else { allowed(&window)?; }
    if ssh { ssh_snapshot(&app) } else { Ok(snapshot(&app)) }
}
#[tauri::command]
pub async fn terminal_create(window:Webview,app:tauri::AppHandle,request:CreateRequest)->Result<TerminalState,String>{
    if request.shell == "ssh" {
        main_only(&window)?;
        let connection = request.ssh.ok_or("Enter SSH connection details.")?;
        let home = app.path().home_dir().map_err(|error| error.to_string())?;
        let worker = app.clone();
        let meta = tauri::async_runtime::spawn_blocking(move || {
            let runtime = worker.state::<TerminalRuntime>();
            let _change = runtime.ssh_profiles_change.lock().map_err(|_| "SSH is busy")?;
            let connection = worker.state::<NativeState>().store.remember_ssh(connection)?;
            let meta = runtime.sessions.create_ssh(home, connection, request.new_tab)?;
            if request.start_in_background {
                runtime.sessions.get(&meta.id)?.start()?;
            }
            Ok::<_, String>(meta)
        }).await.map_err(|error| error.to_string())??;
        *app.state::<TerminalRuntime>().ssh_active.lock().map_err(|_| "SSH is busy")? = Some(meta.id);
        return ssh_snapshot(&app);
    }
    owner(&window,&app)?;
    let cwd=if let Some(id)=&request.project_id{app.state::<NativeState>().store.get_project_root(id)?}else{app.path().home_dir().map_err(|e|e.to_string())?};
    let worker=app.clone();let meta=tauri::async_runtime::spawn_blocking(move||worker.state::<TerminalRuntime>().sessions.create(request.project_id,cwd,&request.shell)).await.map_err(|e|e.to_string())??;
    *app.state::<TerminalRuntime>().active.lock().map_err(|_|"Terminal is busy")?=Some(meta.id);Ok(snapshot(&app))
}
#[tauri::command]
pub async fn ssh_list_folder(
    window: Webview, app: tauri::AppHandle, id: String, path: String,
) -> Result<Vec<crate::services::ssh_folders::RemoteEntry>, String> {
    main_only(&window)?;
    let session = app.state::<TerminalRuntime>().sessions.get(&id)?;
    tauri::async_runtime::spawn_blocking(move || session.list_ssh_folder(&path))
        .await.map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn ssh_read_file(
    window: Webview, app: tauri::AppHandle, id: String, path: String,
) -> Result<crate::services::ssh_folders::RemoteFile, String> {
    main_only(&window)?;
    let session = app.state::<TerminalRuntime>().sessions.get(&id)?;
    tauri::async_runtime::spawn_blocking(move || session.read_ssh_file(&path))
        .await.map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn ssh_save_file(
    window: Webview, app: tauri::AppHandle, id: String, path: String, content: String, expected: String,
) -> Result<crate::services::ssh_folders::RemoteFile, String> {
    main_only(&window)?;
    if content.len() > crate::config::SSH_FILE_MAX_BYTES {
        return Err("Remote file exceeds the preview size limit.".into());
    }
    let session = app.state::<TerminalRuntime>().sessions.get(&id)?;
    let runtime = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let state = runtime.state::<TerminalRuntime>();
        let _save = state.ssh_file_save.lock().map_err(|_| "SSH is busy")?;
        session.save_ssh_file(&path, &content, &expected)
    }).await.map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn ssh_respond_password(
    window: Webview, app: tauri::AppHandle, id: String, prompt: u32, password: Option<String>,
) -> Result<(), String> {
    main_only(&window)?;
    let session = app.state::<TerminalRuntime>().sessions.get(&id)?;
    tauri::async_runtime::spawn_blocking(move || session.respond_ssh_password(prompt, password))
        .await.map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn terminal_read(window:Webview,app:tauri::AppHandle,id:String,cursor:u64,interactive:Option<bool>)->Result<OutputChunk,String>{allowed(&window)?;let session=app.state::<TerminalRuntime>().sessions.get(&id)?;if session.is_ssh(){main_only(&window)?;}session.read_mode(cursor,interactive.unwrap_or(true))}
#[tauri::command]
pub async fn terminal_write(window:Webview,app:tauri::AppHandle,id:String,data:String)->Result<(),String>{
    session_owner(&window,&app,&id)?;if data.len()>crate::config::TERMINAL_INPUT_BYTES*4/3+4{return Err("Terminal input is too large.".into());}
    let bytes=base64::engine::general_purpose::STANDARD.decode(data).map_err(|_|"Invalid terminal input.")?;let session=app.state::<TerminalRuntime>().sessions.get(&id)?;
    tauri::async_runtime::spawn_blocking(move||session.write(&bytes)).await.map_err(|e|e.to_string())?
}
#[tauri::command]
pub async fn terminal_resize(window:Webview,app:tauri::AppHandle,id:String,cols:u16,rows:u16)->Result<(),String>{session_owner(&window,&app,&id)?;app.state::<TerminalRuntime>().sessions.get(&id)?.resize(cols,rows)}
#[tauri::command]
pub async fn terminal_close(window:Webview,app:tauri::AppHandle,id:String,force:bool)->Result<TerminalState,String>{
    let ssh = session_owner(&window, &app, &id)?;
    let worker = app.clone();
    tauri::async_runtime::spawn_blocking(move || -> Result<(), String> {
        let runtime = worker.state::<TerminalRuntime>();
        let server = runtime.sessions.get(&id)?.metadata().ssh;
        runtime.sessions.close(&id, force)?;
        if let Some(server) = server {
            let mut active = runtime.ssh_active.lock().map_err(|_| "SSH is busy")?;
            if active.as_deref() == Some(id.as_str()) {
                *active = runtime.sessions.list().into_iter().rev()
                    .find(|session| session.ssh.as_ref().is_some_and(|ssh| ssh.connection.same_server(&server.connection)))
                    .map(|session| session.id);
            }
        }
        Ok(())
    }).await.map_err(|error| error.to_string())??;
    if ssh { ssh_snapshot(&app) } else { Ok(snapshot(&app)) }
}
#[tauri::command]
pub async fn terminal_action(window:Webview,app:tauri::AppHandle,action:String,id:Option<String>,name:Option<String>)->Result<TerminalState,String>{
    allowed(&window)?;
    match action.as_str(){
        "focus"=>{if let Some(host)=app.get_window(HOST){let _=host.show();let _=host.unminimize();let _=host.set_focus();}},
        "dock"=>{let main=app.get_window("main").ok_or("The main window is closed.")?;app.state::<TerminalRuntime>().detached.store(false,Ordering::Release);let _=main.show();let _=main.unminimize();let _=main.set_focus();let _=app.emit("terminal-owner-changed",false);if let Some(host)=app.get_window(HOST){let _=host.destroy();}},
        "detach"=>{
            owner(&window,&app)?;if window.label()!="main"{return Err("Terminal is already detached.".into());}
            if app.get_window(HOST).is_none(){WebviewWindowBuilder::new(&app,HOST,WebviewUrl::App("index.html?terminal=1".into())).title("Terminal — Apex Local").inner_size(TERMINAL_WINDOW_WIDTH,TERMINAL_WINDOW_HEIGHT).min_inner_size(TERMINAL_WINDOW_MIN_WIDTH,TERMINAL_WINDOW_MIN_HEIGHT).decorations(false).transparent(true).disable_drag_drop_handler().build().map_err(|e|e.to_string())?;}
            app.state::<TerminalRuntime>().detached.store(true,Ordering::Release);let _=app.emit("terminal-owner-changed",true);
        },
        "ssh-rename" => {
            main_only(&window)?;
            let id = id.ok_or("Select an SSH server.")?;
            let name = name.ok_or("Enter a valid display name.")?;
            app.state::<NativeState>().store.rename_ssh_profile(&id, &name)?;
            return ssh_snapshot(&app);
        },
        "ssh-delete" => {
            main_only(&window)?;
            let id = id.ok_or("Select an SSH server.")?;
            let worker = app.clone();
            tauri::async_runtime::spawn_blocking(move || -> Result<(), String> {
                let runtime = worker.state::<TerminalRuntime>();
                let _change = runtime.ssh_profiles_change.lock().map_err(|_| "SSH is busy")?;
                let state = worker.state::<NativeState>();
                let profile = state.store.ssh_profiles()?.into_iter().find(|profile| profile.id == id)
                    .ok_or("Select an SSH server.")?;
                state.store.delete_ssh_profile(&id)?;
                for session in runtime.sessions.list() {
                    if session.ssh.is_some_and(|ssh| ssh.connection.same_server(&profile.connection)) {
                        runtime.sessions.close(&session.id, true)?;
                    }
                }
                Ok(())
            }).await.map_err(|error| error.to_string())??;
            return ssh_snapshot(&app);
        },
        "ssh-disconnect" => {
            main_only(&window)?;
            let id = id.ok_or("Select an SSH server.")?;
            let worker = app.clone();
            tauri::async_runtime::spawn_blocking(move || -> Result<(), String> {
                let runtime = worker.state::<TerminalRuntime>();
                let _change = runtime.ssh_profiles_change.lock().map_err(|_| "SSH is busy")?;
                let connection = runtime.sessions.get(&id)?.metadata().ssh
                    .ok_or("Select an SSH server.")?.connection;
                for sibling in runtime.sessions.list() {
                    if sibling.exit_code.is_none()
                        && sibling.ssh.is_some_and(|ssh| ssh.connection.same_server(&connection)) {
                        let session = runtime.sessions.get(&sibling.id)?;
                        if let Some(ssh) = &session.ssh {
                            ssh.disconnected.store(true, Ordering::Release);
                            session.terminate();
                        }
                    }
                }
                Ok(())
            }).await.map_err(|error| error.to_string())??;
            return ssh_snapshot(&app);
        },
        "select" => {
            let id = id.ok_or("Select a terminal")?;
            let ssh = session_owner(&window, &app, &id)?;
            let runtime = app.state::<TerminalRuntime>();
            let active = if ssh { &runtime.ssh_active } else { &runtime.active };
            *active.lock().map_err(|_| "Terminal is busy")? = Some(id);
            return if ssh { ssh_snapshot(&app) } else { Ok(snapshot(&app)) };
        },
        "refresh-shells"=>{*app.state::<TerminalRuntime>().shells.lock().map_err(|_|"Terminal is busy")?=terminal::shells();},
        "minimize"|"maximize"=>{owner(&window,&app)?;if window.label()!=HOST{return Err("Use the standalone terminal window.".into());}let host=window.window();if action=="minimize"{host.minimize()}else if host.is_maximized().unwrap_or(false){host.unmaximize()}else{host.maximize()}.map_err(|e|e.to_string())?;},
        _=>return Err("Invalid terminal action.".into())
    }Ok(snapshot(&app))
}
#[tauri::command]
pub async fn terminal_preferences(window:Webview,app:tauri::AppHandle)->Result<serde_json::Value,String>{
    allowed(&window)?;let mut settings=app.state::<NativeState>().store.ui_settings()?;if let Some(settings)=settings.as_object_mut(){settings.remove("browserBookmarks");}
    Ok(serde_json::json!({"folders":[],"sessions":[],"activeSessionId":null,"activeProjectId":null,"settings":settings}))
}
pub fn host_closed(app:&tauri::AppHandle){
    if app.state::<TerminalRuntime>().detached.swap(false,Ordering::AcqRel){if let Some(main)=app.get_window("main"){let _=main.show();let _=main.set_focus();}let _=app.emit("terminal-owner-changed",false);}
}

// === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Clipboard GTK chạy trên main thread, không phụ thuộc quyền WebKit ===
// Đọc CLIPBOARD bất đồng bộ để Wayland/X11 trả dữ liệu mà không chặn vòng lặp GTK.
#[tauri::command]
pub async fn terminal_clipboard_read(window:Webview,app:tauri::AppHandle,ssh:Option<bool>)->Result<String,String>{
    if ssh.unwrap_or(false) { main_only(&window)?; } else { owner(&window,&app)?; }
    #[cfg(target_os="linux")]
    {
        let (sender,receiver)=std::sync::mpsc::channel();
        app.run_on_main_thread(move||{
            gtk::Clipboard::get(&gtk::gdk::SELECTION_CLIPBOARD).request_text(move|_,text|{
                let _=sender.send(text.unwrap_or_default().to_owned());
            });
        }).map_err(|error|error.to_string())?;
        tauri::async_runtime::spawn_blocking(move||receiver.recv_timeout(std::time::Duration::from_secs(5)).map_err(|_|"Clipboard reading timed out.".to_string())).await.map_err(|error|error.to_string())?
    }
    #[cfg(not(target_os="linux"))]
    Err("Native terminal clipboard is supported on Linux.".into())
}
// Ghi nội dung được chọn, chỉ từ cửa sổ đang sở hữu Terminal.
#[tauri::command]
pub async fn terminal_clipboard_write(window:Webview,app:tauri::AppHandle,text:String,ssh:Option<bool>)->Result<(),String>{
    if ssh.unwrap_or(false) { main_only(&window)?; } else { owner(&window,&app)?; }
    super::clipboard::write(app,text).await
}
