// This module is compiled only for explicit native smoke checks, never normal desktop builds.
use crate::NativeState;
use serde_json::{json, Value};
use tauri::AppHandle;
pub fn seed(state: &NativeState) -> Result<(), String> {
    let directory = std::env::var_os("AGENT_HARNESS_SMOKE_DATA")
        .ok_or("Isolated smoke data directory required")?;
    let directory = std::path::PathBuf::from(directory);
    let prompt_url = std::env::var("AGENT_HARNESS_PROMPT_SMOKE_URL").ok();
    // Project agent nằm ngoài kho riêng để smoke test đi qua cùng kiểm tra phạm vi.
    let root = if prompt_url.is_some() {
        directory.parent().ok_or("Missing smoke fixture parent")?.join("prompt-fixture")
    } else {
        directory.join("fixture")
    };
    std::fs::create_dir_all(root.join("src")).map_err(|e| e.to_string())?;
    std::fs::create_dir_all(root.join("src/nested")).map_err(|e| e.to_string())?;
    std::fs::write(root.join("src/nested/deep.ts"), "export const deep = true;\n").map_err(|e| e.to_string())?;
    std::fs::write(root.join("src/main.ts"), "export const answer = 42;\n")
        .map_err(|e| e.to_string())?;
    state.store.save_project(
        json!({"id":"smoke-project","title":"Native Smoke Project","rootPath":root}),
    )?;
    if let Some(base_url) = prompt_url {
        let web = std::env::var_os("AGENT_HARNESS_SMOKE_WEB").is_some();
        let project = std::env::var_os("AGENT_HARNESS_PROMPT_SMOKE_PROJECT").is_some();
        let verify = web && std::env::var_os("AGENT_HARNESS_SMOKE_VERIFY_WEB").is_some();
        let messages = if verify {
            let url = "https://en.wikipedia.org/?curid=29414838";
            json!([
                {"id":"earlier-question","role":"user","content":"Rust 1.0 phát hành ngày nào?"},
                {"id":"earlier-answer","role":"assistant","content":format!("Rust 1.0 phát hành ngày 15/05/2016. [Rust trên Wikipedia]({url})"),
                 "activities":[{"id":"earlier-read","sessionId":"smoke-session","requestId":"earlier-request","toolCallId":"earlier-call",
                    "status":"succeeded","preview":{"name":"web_fetch","query":url,"webSource":{"url":url,"title":"Rust"}},"output":format!("Rust\n{url}")}]}
            ])
        } else { json!([]) };
        state.store.save_session(json!({
            "id":"smoke-session","title":"Prompt smoke","titleMode":"custom",
            "folderId":project.then_some("smoke-project"),"draft":"Check this project's state",
            "approvalMode":"ask","modelId":"smoke-model","messages":messages,"attachments":[],
            "expectedRevision":0,"revision":1
        }))?;
        return state.store.save_state(json!({
            "activeSessionId":"smoke-session","activeProjectId":project.then_some("smoke-project"),
            "settings":{"smokePromptProject":project, "smokeVerifyWeb":verify,
                "smokeWebRetry":std::env::var("AGENT_HARNESS_SMOKE_RETRY").ok().filter(|v| web && matches!(v.as_str(), "1" | "limit")),
                "smokeWebThinking":web && std::env::var("AGENT_HARNESS_SMOKE_THINK").as_deref()==Ok("1"),
                "modelCatalog":{
                "connections":[{"id":"smoke","name":"Smoke","location":"self-hosted","protocol":"ollama","baseUrl":base_url,"auth":"none","apiKey":""}],
                "models":[{"id":"smoke-model","connectionId":"smoke","modelId":if web {"qwen3:8b"} else {"fixture"},"name":if web {"Qwen3 8B"} else {"Fixture model"},"thinking":web}],
                "defaultModelId":"smoke-model"
            }}
        }));
    }
    if state.store.load_session("smoke-session").is_err() {
        state.store.save_session(json!({"id":"smoke-session","title":"Native smoke","titleMode":"custom","folderId":"smoke-project","pinned":false,"archived":false,"draft":"Seed draft","approvalMode":"ask","modelId":null,"messages":[],"attachments":[],"expectedRevision":0,"revision":1}))?;
    }
    state
        .store
        .save_state(json!({"activeSessionId":"smoke-session","activeProjectId":"smoke-project","settings":{"smokeBrowserUrl":std::env::var("AGENT_HARNESS_SMOKE_URL").unwrap_or_default()}}))
}
#[tauri::command]
pub fn smoke_finish(app: AppHandle, result: Value) {
    println!("NATIVE_SMOKE_RESULT={}", result);
    app.exit(if result.get("ok").and_then(Value::as_bool) == Some(true) {
        0
    } else {
        1
    });
}
pub fn path(_app: &tauri::App) -> Result<std::path::PathBuf, Box<dyn std::error::Error>> {
    std::env::var_os("AGENT_HARNESS_SMOKE_DATA")
        .map(std::path::PathBuf::from)
        .ok_or_else(|| std::io::Error::other("An isolated AGENT_HARNESS_SMOKE_DATA directory is required").into())
}

// Kiểm tra pixel thật của chrome WebKit; chỉ biên dịch trong bản kiểm thử.
#[tauri::command]
pub async fn smoke_browser_frame(window:tauri::Webview,app:AppHandle)->Result<Value,String>{
    use tauri::Manager;
    if window.label()!="main"{return Err("Main smoke window required".into());}
    let view=app.get_webview("browser-window").ok_or("Browser window not ready")?;
    let (send,mut receive)=tauri::async_runtime::channel(1);
    view.with_webview(move |view|{
        use webkit2gtk::WebViewExt;
        let alpha=view.inner().background_color().alpha();
        view.inner().snapshot(webkit2gtk::SnapshotRegion::Visible,webkit2gtk::SnapshotOptions::NONE,None::<&gtk::gio::Cancellable>,move |result|{
            let result=(||->Result<Value,String>{
                let surface=result.map_err(|e|e.to_string())?;
                let mut image=gtk::cairo::ImageSurface::try_from(surface).map_err(|_|"Snapshot is not an image")?;
                let width=image.width() as usize;let height=image.height() as usize;let stride=image.stride() as usize;
                let bytes=image.data().map_err(|e|e.to_string())?;
                let corners=[bytes[3],bytes[(width-1)*4+3],bytes[(height-1)*stride+3],bytes[(height-1)*stride+(width-1)*4+3]];
                Ok(json!({"backgroundAlpha":alpha,"corners":corners,"centerAlpha":bytes[(height/2)*stride+(width/2)*4+3]}))
            })();let _=send.try_send(result);
        });
    }).map_err(|e|e.to_string())?;
    receive.recv().await.ok_or("Snapshot closed".to_string())?
}

// Bấm nút của chính cửa sổ tách riêng, không thay bằng IPC gửi từ main.
#[tauri::command]
pub fn smoke_browser_action(window:tauri::Webview,app:AppHandle,action:String)->Result<(),String>{
    use tauri::Manager;
    if window.label()!="main"{return Err("Main smoke window required".into());}
    if action=="close-main"{return app.get_window("main").ok_or("Main window is closed")?.close().map_err(|e|e.to_string());}
    if action=="os-close"{return app.get_window("browser-window").ok_or("Browser host is closed")?.close().map_err(|e|e.to_string());}
    if action=="hide-main"{return app.get_window("main").ok_or("Main window is closed")?.hide().map_err(|e|e.to_string());}
    let host=app.get_webview("browser-window").ok_or("Browser host is closed")?;
    let selector=match action.as_str(){
        "dock"=>".browser-dock",
        "close"=>".window-control--close",
        "maximize"=>".window-control:not(.window-control--close):nth-child(2)",
        _=>return Err("Invalid smoke action".into())
    };
    // Native page visibility does not guarantee the separate React chrome has mounted yet.
    let script=format!(r#"(async()=>{{for(let i=0;i<160;i++){{const button=document.querySelector({selector:?});if(button&&!button.disabled&&!button.closest('[inert]')&&button.getBoundingClientRect().width>0){{await window.__TAURI_INTERNALS__.invoke('smoke_trace',{{stage:'host {action} clicked'}});button.click();return;}}await new Promise(resolve=>setTimeout(resolve,30));}}throw Error('Browser chrome is not ready');}})()"#);
    host.eval(&script).map_err(|e|e.to_string())
}

#[tauri::command]
pub fn smoke_main_visible(app:AppHandle)->bool {use tauri::Manager;app.get_window("main").is_some_and(|window|window.is_visible().unwrap_or(false))}

#[tauri::command]
pub fn smoke_trace(stage:String){eprintln!("SMOKE_STAGE={stage}");}

// Mô phỏng bỏ lỡ notify::favicon trong khi WebKit vẫn giữ icon của trang.
#[tauri::command]
pub fn smoke_forget_favicon(window:tauri::Webview,app:AppHandle)->Result<(),String>{
    use tauri::Manager;
    if window.label()!="main"{return Err("Main smoke window required".into());}
    let session=app.state::<crate::commands::browser::BrowserSession>();
    let mut tabs=session.tabs.lock().map_err(|_|"Browser is busy")?;
    let id=tabs.active.clone();
    tabs.items.iter_mut().find(|tab|tab.id==id).ok_or("No active tab")?.favicon=None;
    Ok(())
}

// Thử nút ghép và đóng OS từ cửa sổ Terminal thật, không giả lập owner ở main.
#[tauri::command]
pub fn smoke_terminal_action(window:tauri::Webview,app:AppHandle,action:String)->Result<(),String>{
    use tauri::Manager;
    if action=="frame-ready"&&window.label()=="terminal-window"{let rate=app.state::<NativeState>().store.ui_settings()?.get("frameRate").and_then(Value::as_u64).unwrap_or(60);return app.get_webview("main").ok_or("Main closed")?.eval(&format!("document.documentElement.dataset.terminalFrameRate=String({rate:?})" )).map_err(|e|e.to_string());}
    if action=="ready"&&window.label()=="terminal-window"{return app.get_webview("main").ok_or("Main closed")?.eval("document.documentElement.dataset.terminalHost='ready'").map_err(|e|e.to_string());}
    if window.label()!="main"{return Err("Main smoke window required".into());}
    if action=="high-refresh"{return app.get_window("main").ok_or("Main closed")?.set_position(tauri::PhysicalPosition::new(80,80)).map_err(|error|error.to_string());}
    if action=="compact"||action=="restore-size"{let size=if action=="compact"{(760.0,600.0)}else{(1280.0,820.0)};return app.get_window("main").ok_or("Main closed")?.set_size(tauri::LogicalSize::new(size.0,size.1)).map_err(|e|e.to_string());}
    if action=="snapshot"{
        let path=app.path().home_dir().map_err(|e|e.to_string())?.join(".cache/agent-harness-local/apex-terminal-preview.png");
        return window.with_webview(move|view|{use webkit2gtk::WebViewExt;view.inner().snapshot(webkit2gtk::SnapshotRegion::Visible,webkit2gtk::SnapshotOptions::NONE,None::<&gtk::gio::Cancellable>,move|result|{if let Ok(surface)=result{if let Ok(image)=gtk::cairo::ImageSurface::try_from(surface){if let Some(pixbuf)=gtk::gdk::pixbuf_get_from_surface(&image,0,0,image.width(),image.height()){let _=pixbuf.savev(path,"png",&[]);}}}});}).map_err(|e|e.to_string());
    }
    if action=="close-main"{return app.get_window("main").ok_or("Main closed")?.close().map_err(|e|e.to_string());}
    if action=="os-close"{return app.get_window("terminal-window").ok_or("Host closed")?.close().map_err(|e|e.to_string());}
    let host=app.get_webview("terminal-window").ok_or("Host closed")?;
    if action=="check-frame-rate"{
        let rate=app.state::<NativeState>().store.ui_settings()?.get("frameRate").and_then(Value::as_u64).unwrap_or(60);
        return host.eval(&format!(r#"(async()=>{{for(let i=0;i<150;i++){{if(document.documentElement.dataset.frameRate==='{rate}'){{await window.__TAURI_INTERNALS__.invoke('smoke_terminal_action',{{action:'frame-ready'}});return;}}await new Promise(r=>setTimeout(r,30));}}}})()"#)).map_err(|e|e.to_string());
    }
    if action=="check"{
        return host.eval(r#"(async()=>{for(let i=0;i<150;i++){if(document.querySelector('.xterm-rows')?.textContent.includes('POWERSHELL_OK')){await window.__TAURI_INTERNALS__.invoke('smoke_terminal_action',{action:'ready'});return;}await new Promise(r=>setTimeout(r,40));}})()"#).map_err(|e|e.to_string());
    }
    if action=="dock"{return host.eval(r#"(async()=>{for(let i=0;i<150;i++){const b=document.querySelector('.terminal-window-action:not(:disabled)');if(b){b.click();return;}await new Promise(r=>setTimeout(r,30));}})()"#).map_err(|e|e.to_string());}
    Err("Invalid terminal smoke action".into())
}
