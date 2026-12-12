// Native browser preview: only the trusted main UI may position or navigate the remote webview.
use super::allowed_ui;
use serde::{Deserialize, Serialize};
use std::sync::atomic::Ordering;
pub use super::browser_tabs::BrowserSession;
use super::browser_tabs::{BrowserTab,BrowserBookmark,Tabs};
use tauri::{Manager, LogicalPosition, LogicalSize, Webview, WebviewUrl, WebviewWindowBuilder, Emitter};

const HOST: &str = "browser-window";
fn default_zoom()->f64{1.0}
#[derive(Clone, Deserialize)]
pub struct Bounds { #[serde(default="default_zoom")] zoom:f64, x: f64, y: f64, width: f64, height: f64 }
#[derive(Deserialize)]
pub struct Position { x: f64, y: f64 }
#[derive(Deserialize)]
#[serde(rename_all="camelCase")]
pub struct BrowserRequest { action: String, url: Option<String>, bounds: Option<Bounds>, position: Option<Position>, title:Option<String>, tab_id: Option<String> }
#[derive(Serialize)]
#[serde(rename_all="camelCase")]
pub struct BrowserSnapshot { viewport_scale:f64, bookmarks:Vec<BrowserBookmark>, tabs:Vec<BrowserTab>, active_tab_id:String, url: String, title: String, loading: bool, can_go_back: bool, can_go_forward: bool, progress: f64, detached: bool, has_page: bool, can_dock: bool, maximized: bool, visible: bool, viewport_width: i32, viewport_height: i32, error: Option<String> }

// Không giữ mutex khi gọi GTK: favicon callbacks có thể chạy ngay trong reparent/close.
fn tab_ids(app:&tauri::AppHandle)->Result<Vec<String>,String>{Ok(app.state::<BrowserSession>().tabs.lock().map_err(|_|"Browser is busy")?.items.iter().map(|tab|tab.id.clone()).collect())}
fn web_url(value: &str) -> Result<tauri::Url,String> {
    let url=tauri::Url::parse(value).map_err(|_|"Enter a valid website URL.")?;
    if !matches!(url.scheme(),"http"|"https") || url.host_str().is_none() || !url.username().is_empty() || url.password().is_some() || matches!(url.host_str(),Some("tauri.localhost"|"ipc.localhost")) {
        return Err("Only HTTP and HTTPS websites can be opened.".into());
    }
    Ok(url)
}
fn validate_bounds(bounds: &Bounds, width: f64, height: f64) -> Result<(),String> {
    if [bounds.x,bounds.y,bounds.width,bounds.height,bounds.zoom].iter().any(|value|!value.is_finite()) || bounds.zoom<crate::config::BROWSER_MIN_ZOOM || bounds.zoom>crate::config::BROWSER_MAX_ZOOM || bounds.x<0.0 || bounds.y<0.0 || bounds.width<1.0 || bounds.height<1.0 || bounds.width>8192.0 || bounds.height>8192.0 || bounds.x+bounds.width>width+2.0 || bounds.y+bounds.height>height+2.0 {
        return Err("The browser viewport must remain inside the app window.".into());
    }
    Ok(())
}

#[tauri::command]
pub async fn browser_control(window: Webview, app: tauri::AppHandle, request: BrowserRequest) -> Result<Option<BrowserSnapshot>,String> {
    allowed_ui(&window)?;
    if !matches!(window.label(),"main"|"browser-window") {return Err("Open the browser from its own window.".into());}
    let actor=window.label().to_string();
    if request.action=="focus" {if let Some(host)=app.get_window(HOST){let _=host.unminimize();host.set_focus().map_err(|e|e.to_string())?;}return Ok(None);}
    if request.action=="detach" {
        if app.state::<BrowserSession>().docking.load(Ordering::SeqCst){return Err("Browser is returning to the app.".into());}
        if actor!="main" {return Err("The browser is already detached.".into());}
        if app.get_window(HOST).is_none() {
            let size=request.bounds.as_ref().map(|b|(b.width+16.0,b.height+56.0)).unwrap_or((1000.0,760.0));
            let mut builder=WebviewWindowBuilder::new(&app,HOST,WebviewUrl::App("index.html?browser=1".into())).title("Apex Local — Browser").inner_size(size.0.clamp(340.0,1600.0),size.1.clamp(260.0,1000.0)).min_inner_size(340.0,260.0).decorations(false).transparent(true);
            if let Some(position)=request.position {if position.x.is_finite()&&position.y.is_finite()&&position.x.abs()<65536.0&&position.y.abs()<65536.0{builder=builder.position(position.x,position.y);}}
            let host=builder.build().map_err(|e|e.to_string())?;
            for id in tab_ids(&app)? {if let Some(view)=app.get_webview(&id){view.hide().map_err(|e|e.to_string())?;view.reparent(&host.as_ref().window()).map_err(|e|e.to_string())?;}}
            app.state::<BrowserSession>().detached.store(true,Ordering::SeqCst);
            let _=app.emit("browser-owner-changed",true);
        }
        if let Some(host)=app.get_window(HOST){let _=host.set_focus();}
    }
    if request.action=="dock" {
        let main=app.get_window("main").ok_or("The main window is closed.")?;
        for id in tab_ids(&app)? {if let Some(view)=app.get_webview(&id){view.hide().map_err(|e|e.to_string())?;view.reparent(&main).map_err(|e|e.to_string())?;}}
        app.state::<BrowserSession>().detached.store(false,Ordering::SeqCst);
        app.state::<BrowserSession>().docking.store(true,Ordering::SeqCst);
        let _=main.show();let _=main.unminimize();let _=main.set_focus();
        let _=app.emit("browser-owner-changed",false);
    }
    let session=app.state::<BrowserSession>();
    let mut label=session.active()?;
    let owner=if session.detached.load(Ordering::SeqCst){HOST}else{"main"};
    let controls_owner=actor==owner;
    if matches!(request.action.as_str(),"bookmark-add"|"bookmark-remove") {
        if !controls_owner{return Err("Use the browser owner window.".into());}
        let url=web_url(request.url.as_deref().ok_or("Enter a website URL.")?)?.to_string();
        let mut stored=session.bookmarks.lock().map_err(|_|"Browser is busy")?;
        let mut items=stored.clone();
        if request.action=="bookmark-remove"{items.retain(|item|item.url!=url);}
        else if !items.iter().any(|item|item.url==url){
            if items.len()>=crate::config::BROWSER_BOOKMARK_LIMIT{return Err("Bookmark limit reached.".into());}
            items.push(BrowserBookmark{url,title:request.title.as_deref().unwrap_or_default().chars().take(crate::config::BROWSER_BOOKMARK_TITLE_LIMIT).collect()});
        }
        app.state::<crate::NativeState>().store.save_state(serde_json::json!({"settings":{"browserBookmarks":items}}))?;
        *stored=items;
    }

    if matches!(request.action.as_str(),"minimize"|"maximize") && controls_owner {
        let host=window.window();
        if request.action=="minimize" {host.minimize()}else if host.is_maximized().unwrap_or(false){host.unmaximize()}else{host.maximize()}.map_err(|e|e.to_string())?;
    }
    if matches!(request.action.as_str(),"hide"|"close") {
        if !controls_owner{return Ok(None);}

        if request.action=="close" {
            for id in tab_ids(&app)? {if let Some(view)=app.get_webview(&id){let _=view.close();}}
            *session.tabs.lock().map_err(|_|"Browser is busy")?=Tabs::default();
        } else if let Some(view)=app.get_webview(&label){view.hide().map_err(|e|e.to_string())?;}
        if request.action=="close" && actor==HOST {let _=window.window().close();}
        return Ok(None);
    }
    if !matches!(request.action.as_str(),"bookmark-add"|"bookmark-remove"|"new-tab"|"switch-tab"|"close-tab"|"open"|"bounds"|"state"|"back"|"forward"|"reload"|"stop"|"detach"|"dock"|"minimize"|"maximize") {return Err("Invalid browser action.".into());}
    if controls_owner && matches!(request.action.as_str(),"new-tab"|"switch-tab"|"close-tab") {
        let mut tabs=session.tabs.lock().map_err(|_|"Browser is busy")?;
        let previous=label.clone();
        match request.action.as_str(){
            "new-tab"=>tabs.add(),
            "switch-tab"=>tabs.select(request.tab_id.as_deref().ok_or("Browser tab not found.")?)?,
            "close-tab"=>{let id=request.tab_id.as_deref().ok_or("Browser tab not found.")?;tabs.remove(id)?;},
            _=>{}
        }
        label=tabs.active.clone();
        drop(tabs);
        if request.action=="close-tab" {if let Some(id)=request.tab_id.as_deref(){if let Some(view)=app.get_webview(id){let _=view.close();}}}
        if previous!=label {if let Some(view)=app.get_webview(&previous){view.hide().map_err(|e|e.to_string())?;}}
    }
    let parent=window.window();
    let bounds=request.bounds.filter(|_|controls_owner);
    if let Some(bounds)=&bounds {
        let size=parent.inner_size().map_err(|e|e.to_string())?.to_logical::<f64>(parent.scale_factor().map_err(|e|e.to_string())?);
        validate_bounds(bounds,size.width,size.height)?;
    }
    if request.action=="open" && controls_owner {
        let url=web_url(request.url.as_deref().ok_or("Enter a website URL." )?)?;
        session.error(&label,None);
        if let Some(view)=app.get_webview(&label) { view.navigate(url).map_err(|e|e.to_string())?; }
        else {
            let bounds=bounds.as_ref().ok_or("Browser viewport is not ready.")?;
            let popup_app=app.clone();
            let navigation_app=app.clone();
            let download_app=app.clone();
            let popup_label=label.clone();let navigation_label=label.clone();let download_label=label.clone();
            let builder=tauri::webview::WebviewBuilder::new(&label,WebviewUrl::External(url))
                .focused(false)
                .on_navigation(move |url| {
                    let allowed=web_url(url.as_str()).is_ok();
                    if allowed {navigation_app.state::<BrowserSession>().error(&navigation_label,None);}
                    allowed
                })
                .on_new_window(move |url,_| {
                    if web_url(url.as_str()).is_ok() {if let Some(view)=popup_app.get_webview(&popup_label){let _=view.navigate(url);}}
                    tauri::webview::NewWindowResponse::Deny
                })
                .on_download(move |_,_| {
                    download_app.state::<BrowserSession>().error(&download_label,Some("Downloads are not supported in this preview.".into()));
                    false
                });
            let view=parent.add_child(builder,LogicalPosition::new(bounds.x,bounds.y),LogicalSize::new(bounds.width,bounds.height)).map_err(|e|e.to_string())?;
            #[cfg(target_os="linux")]
            {
                let error_app=app.clone();let error_label=label.clone();
                let favicon_app=app.clone();let favicon_label=label.clone();
                view.with_webview(move |view| {
                    use webkit2gtk::WebViewExt;
                    if let Err(error)=super::browser_favicon::install(&view.inner(),&favicon_app,favicon_label){favicon_app.state::<BrowserSession>().error(&error_label,Some(error));}
                    view.inner().connect_load_failed(move |_,_,_,error| {
                        if error.matches(webkit2gtk::NetworkError::Cancelled) {return false;}
                        error_app.state::<BrowserSession>().error(&error_label,Some(error.message().to_string()));
                        false
                    });
                }).map_err(|e|e.to_string())?;
            }
        }
    }
    if matches!(request.action.as_str(),"back"|"forward"|"reload") {
        session.error(&label,None);
    }
    let Some(view)=app.get_webview(&label) else {
        if actor=="main"&&bounds.is_some() {acknowledge_dock(&window,&app)?;}
        let tabs=session.tabs.lock().map_err(|_|"Browser is busy")?;
        return Ok(Some(BrowserSnapshot{viewport_scale:1.0,bookmarks:session.bookmarks.lock().map_err(|_|"Browser is busy")?.clone(),tabs:tabs.items.clone(),active_tab_id:tabs.active.clone(),url:String::new(),title:String::new(),loading:false,can_go_back:false,can_go_forward:false,progress:0.0,detached:owner==HOST,has_page:false,can_dock:app.get_window("main").is_some(),maximized:window.window().is_maximized().unwrap_or(false),visible:false,viewport_width:0,viewport_height:0,error:None}));
    };
    let zoom=bounds.as_ref().map(|bounds|bounds.zoom);
    let acknowledge=actor=="main"&&bounds.is_some()&&session.docking.load(Ordering::SeqCst);
    if let Some(bounds)=bounds.filter(|_|controls_owner) {
        view.set_bounds(tauri::Rect {position:LogicalPosition::new(bounds.x,bounds.y).into(),size:LogicalSize::new(bounds.width,bounds.height).into()}).map_err(|e|e.to_string())?;
        view.show().map_err(|e|e.to_string())?;
    }
    if acknowledge {acknowledge_dock(&window,&app)?;}
    #[cfg(target_os="linux")]
    {
        let (send,mut receive)=tauri::async_runtime::channel(1);
        let action=if controls_owner{request.action}else{"state".into()};
        let detached=session.detached.load(Ordering::SeqCst);
        let can_dock=app.get_window("main").is_some();
        let maximized=view.window().is_maximized().unwrap_or(false);
        let snapshot_app=app.clone();
        view.with_webview(move |view| {
            use webkit2gtk::WebViewExt;
            use gtk::prelude::WidgetExt;
            let web=view.inner();
            if let Some(zoom)=zoom {web.set_zoom_level(zoom);}
            match action.as_str(){"back"=>web.go_back(),"forward"=>web.go_forward(),"reload"=>web.reload(),"stop"=>web.stop_loading(),_=>{}}
            super::browser_favicon::refresh(&web,&snapshot_app,&label,false);
            let session=snapshot_app.state::<BrowserSession>();
            let mut tabs=session.tabs.lock().unwrap();
            if let Some(tab)=tabs.items.iter_mut().find(|tab|tab.id==label){tab.url=web.uri().map(|v|v.to_string()).unwrap_or_default();tab.title=web.title().map(|v|v.to_string()).unwrap_or_default();}
            let errors=tabs.items.iter().find(|tab|tab.id==label).and_then(|tab|tab.error.clone());
            let bookmarks=session.bookmarks.lock().unwrap().clone();
            let _=send.try_send(BrowserSnapshot {viewport_scale:web.zoom_level(),bookmarks,tabs:tabs.items.clone(),active_tab_id:tabs.active.clone(),url:web.uri().map(|v|v.to_string()).unwrap_or_default(),title:web.title().map(|v|v.to_string()).unwrap_or_default(),loading:web.is_loading(),can_go_back:web.can_go_back(),can_go_forward:web.can_go_forward(),progress:web.estimated_load_progress(),detached,has_page:true,can_dock,maximized,visible:web.is_visible(),viewport_width:web.allocated_width(),viewport_height:web.allocated_height(),error:errors});
        }).map_err(|e|e.to_string())?;
        return receive.recv().await.map(Some).ok_or("Browser window closed.".into());
    }
    #[cfg(not(target_os="linux"))]
    { Err("Browser preview currently requires the Linux app.".into()) }
}

#[tauri::command]
pub async fn browser_preferences(window: Webview, app: tauri::AppHandle) -> Result<serde_json::Value,String> {
    allowed_ui(&window)?;
    super::blocking(app,|state|Ok(serde_json::json!({"folders":[],"sessions":[],"activeSessionId":null,"activeProjectId":null,"settings":state.store.ui_settings()?}))).await
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn rejects_invalid_device_zoom(){
        for zoom in [0.0,-1.0,6.0,f64::NAN,f64::INFINITY]{assert!(validate_bounds(&Bounds{zoom,x:0.0,y:0.0,width:100.0,height:200.0},1280.0,820.0).is_err());}
        assert!(validate_bounds(&Bounds{zoom:0.5,x:0.0,y:0.0,width:100.0,height:200.0},1280.0,820.0).is_ok());
    }
    #[test] fn rejects_internal_urls_and_out_of_window_viewports() {
        for url in ["file:///etc/passwd","javascript:alert(1)","tauri://localhost","http://ipc.localhost","https://tauri.localhost","https://user:pass@example.com"] {assert!(web_url(url).is_err(),"{url}");}
        assert!(web_url("http://localhost:3000").is_ok());
        assert!(web_url("https://example.com").is_ok());
        assert!(validate_bounds(&Bounds{zoom:1.0,x:10.0,y:50.0,width:390.0,height:600.0},1280.0,820.0).is_ok());
        for bounds in [Bounds{zoom:1.0,x:-1.0,y:0.0,width:500.0,height:500.0},Bounds{zoom:1.0,x:100.0,y:50.0,width:2000.0,height:500.0},Bounds{zoom:1.0,x:f64::NAN,y:0.0,width:50.0,height:50.0}] {assert!(validate_bounds(&bounds,1280.0,820.0).is_err());}
    }
}

// Chỉ hủy chrome cũ sau khi canvas main xác nhận bounds và GTK đã xử lý chuyển parent.
fn acknowledge_dock(window:&Webview,app:&tauri::AppHandle)->Result<(),String>{
    let app=app.clone();
    window.with_webview(move |_|{
        let session=app.state::<BrowserSession>();
        if session.docking.swap(false,Ordering::SeqCst){if let Some(host)=app.get_window(HOST){let _=host.destroy();}}
    }).map_err(|e|e.to_string())
}
pub fn host_closed(app:&tauri::AppHandle) {
    let session=app.state::<BrowserSession>();
    if session.detached.swap(false,Ordering::SeqCst){
        if let Ok(mut tabs)=session.tabs.lock(){*tabs=Tabs::default();}
        let _=app.emit("browser-owner-changed",false);
    }
}
