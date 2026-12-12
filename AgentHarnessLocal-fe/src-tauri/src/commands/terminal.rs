use crate::{NativeState,services::terminal::{self,Terminals,TerminalMeta,OutputChunk,ShellInfo}};
use base64::Engine;
use crate::config::{TERMINAL_WINDOW_WIDTH,TERMINAL_WINDOW_HEIGHT,TERMINAL_WINDOW_MIN_WIDTH,TERMINAL_WINDOW_MIN_HEIGHT};
use serde::{Serialize,Deserialize};
use std::sync::{Mutex,atomic::{AtomicBool,Ordering}};
use tauri::{Manager,Emitter,Webview,WebviewUrl,WebviewWindowBuilder};
const HOST:&str="terminal-window";
pub struct TerminalRuntime {pub sessions:Terminals,pub detached:AtomicBool,active:Mutex<Option<String>>,shells:Mutex<Vec<ShellInfo>>}
impl Default for TerminalRuntime {fn default()->Self{Self{sessions:Terminals::default(),detached:false.into(),active:Mutex::new(None),shells:Mutex::new(terminal::shells())}}}
#[derive(Serialize)]
#[serde(rename_all="camelCase")]
pub struct TerminalState {sessions:Vec<TerminalMeta>,shells:Vec<ShellInfo>,active_id:Option<String>,detached:bool,maximized:bool,can_dock:bool}
#[derive(Deserialize)]
#[serde(rename_all="camelCase")]
pub struct CreateRequest {project_id:Option<String>,shell:String}
fn allowed(window:&Webview)->Result<(),String>{if matches!(window.label(),"main"|"terminal-window")&&window.window().label()==window.label(){Ok(())}else{Err("This window cannot access terminal sessions.".into())}}
fn owner(window:&Webview,app:&tauri::AppHandle)->Result<(),String>{allowed(window)?;let detached=app.state::<TerminalRuntime>().detached.load(Ordering::Acquire);if window.label()==if detached{HOST}else{"main"}{Ok(())}else{Err("Use the terminal owner window.".into())}}
fn snapshot(app:&tauri::AppHandle)->TerminalState{
    let runtime=app.state::<TerminalRuntime>();let sessions=runtime.sessions.list();let selected=runtime.active.lock().ok().and_then(|active|active.clone());
    let active_id=selected.filter(|id|sessions.iter().any(|session|&session.id==id)).or_else(||sessions.last().map(|session|session.id.clone()));
    TerminalState{sessions,shells:runtime.shells.lock().map(|shells|shells.clone()).unwrap_or_default(),active_id,detached:runtime.detached.load(Ordering::Acquire),maximized:app.get_window(HOST).is_some_and(|window|window.is_maximized().unwrap_or(false)),can_dock:app.get_window("main").is_some()}
}
#[tauri::command]
pub async fn terminal_state(window:Webview,app:tauri::AppHandle)->Result<TerminalState,String>{allowed(&window)?;Ok(snapshot(&app))}
#[tauri::command]
pub async fn terminal_create(window:Webview,app:tauri::AppHandle,request:CreateRequest)->Result<TerminalState,String>{
    owner(&window,&app)?;
    let cwd=if let Some(id)=&request.project_id{app.state::<NativeState>().store.get_project_root(id)?}else{app.path().home_dir().map_err(|e|e.to_string())?};
    let worker=app.clone();let meta=tauri::async_runtime::spawn_blocking(move||worker.state::<TerminalRuntime>().sessions.create(request.project_id,cwd,&request.shell)).await.map_err(|e|e.to_string())??;
    *app.state::<TerminalRuntime>().active.lock().map_err(|_|"Terminal is busy")?=Some(meta.id);Ok(snapshot(&app))
}
#[tauri::command]
pub async fn terminal_read(window:Webview,app:tauri::AppHandle,id:String,cursor:u64,interactive:Option<bool>)->Result<OutputChunk,String>{allowed(&window)?;app.state::<TerminalRuntime>().sessions.get(&id)?.read_mode(cursor,interactive.unwrap_or(true))}
#[tauri::command]
pub async fn terminal_write(window:Webview,app:tauri::AppHandle,id:String,data:String)->Result<(),String>{
    owner(&window,&app)?;if data.len()>crate::config::TERMINAL_INPUT_BYTES*4/3+4{return Err("Terminal input is too large.".into());}
    let bytes=base64::engine::general_purpose::STANDARD.decode(data).map_err(|_|"Invalid terminal input.")?;let session=app.state::<TerminalRuntime>().sessions.get(&id)?;
    tauri::async_runtime::spawn_blocking(move||session.write(&bytes)).await.map_err(|e|e.to_string())?
}
#[tauri::command]
pub async fn terminal_resize(window:Webview,app:tauri::AppHandle,id:String,cols:u16,rows:u16)->Result<(),String>{owner(&window,&app)?;app.state::<TerminalRuntime>().sessions.get(&id)?.resize(cols,rows)}
#[tauri::command]
pub async fn terminal_close(window:Webview,app:tauri::AppHandle,id:String,force:bool)->Result<TerminalState,String>{
    owner(&window,&app)?;let worker=app.clone();tauri::async_runtime::spawn_blocking(move||worker.state::<TerminalRuntime>().sessions.close(&id,force)).await.map_err(|e|e.to_string())??;Ok(snapshot(&app))
}
#[tauri::command]
pub async fn terminal_action(window:Webview,app:tauri::AppHandle,action:String,id:Option<String>)->Result<TerminalState,String>{
    allowed(&window)?;
    match action.as_str(){
        "focus"=>{if let Some(host)=app.get_window(HOST){let _=host.show();let _=host.unminimize();let _=host.set_focus();}},
        "dock"=>{let main=app.get_window("main").ok_or("The main window is closed.")?;app.state::<TerminalRuntime>().detached.store(false,Ordering::Release);let _=main.show();let _=main.unminimize();let _=main.set_focus();let _=app.emit("terminal-owner-changed",false);if let Some(host)=app.get_window(HOST){let _=host.destroy();}},
        "detach"=>{
            owner(&window,&app)?;if window.label()!="main"{return Err("Terminal is already detached.".into());}
            if app.get_window(HOST).is_none(){WebviewWindowBuilder::new(&app,HOST,WebviewUrl::App("index.html?terminal=1".into())).title("Terminal — Apex Local").inner_size(TERMINAL_WINDOW_WIDTH,TERMINAL_WINDOW_HEIGHT).min_inner_size(TERMINAL_WINDOW_MIN_WIDTH,TERMINAL_WINDOW_MIN_HEIGHT).decorations(false).transparent(true).disable_drag_drop_handler().build().map_err(|e|e.to_string())?;}
            app.state::<TerminalRuntime>().detached.store(true,Ordering::Release);let _=app.emit("terminal-owner-changed",true);
        },
        "select"=>{owner(&window,&app)?;let id=id.ok_or("Select a terminal")?;app.state::<TerminalRuntime>().sessions.get(&id)?;*app.state::<TerminalRuntime>().active.lock().map_err(|_|"Terminal is busy")?=Some(id);},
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
pub async fn terminal_clipboard_read(window:Webview,app:tauri::AppHandle)->Result<String,String>{
    owner(&window,&app)?;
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
pub async fn terminal_clipboard_write(window:Webview,app:tauri::AppHandle,text:String)->Result<(),String>{
    owner(&window,&app)?;
    super::clipboard::write(app,text).await
}
