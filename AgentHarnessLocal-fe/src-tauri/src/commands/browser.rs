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

fn emit_browser_owner(app: &tauri::AppHandle, detached: bool, show_browser: bool) {
    let _ = app.emit("browser-owner-changed", serde_json::json!({
        "detached": detached, "showBrowser": show_browser,
    }));
}

fn return_to_browser(action: &str, opened_from_source: bool) -> bool {
    action == "dock" || !opened_from_source
}

fn detach_browser(
    app: &tauri::AppHandle,
    size: Option<(f64, f64)>,
    position: Option<Position>,
    opened_from_source: bool,
) -> Result<tauri::Window, String> {
    let session = app.state::<BrowserSession>();
    if session.docking.load(Ordering::SeqCst) {
        return Err("Browser is returning to the app.".into());
    }
    if let Some(host) = app.get_window(HOST) {
        return Ok(host);
    }
    let (width, height) = size.unwrap_or((1000.0, 760.0));
    let mut builder = WebviewWindowBuilder::new(app, HOST, WebviewUrl::App("index.html?browser=1".into()))
        .title("Apex Local — Browser").inner_size(width.clamp(340.0, 1600.0), height.clamp(260.0, 1000.0))
        .min_inner_size(340.0, 260.0).decorations(false).transparent(true);
    if let Some(position) = position {
        if position.x.is_finite() && position.y.is_finite() && position.x.abs() < 65536.0 && position.y.abs() < 65536.0 {
            builder = builder.position(position.x, position.y);
        }
    }
    let host = builder.build().map_err(|error| error.to_string())?;
    let parent = host.as_ref().window();
    for id in tab_ids(app)? {
        if let Some(view) = app.get_webview(&id) {
            view.hide().map_err(|error| error.to_string())?;
            if !opened_from_source {
                view.reparent(&parent).map_err(|error| error.to_string())?;
            }
        }
    }
    if opened_from_source {
        session.tabs.lock().map_err(|_| "Browser is busy")?.begin_sources();
    }
    session.opened_from_source.store(opened_from_source, Ordering::SeqCst);
    session.detached.store(true, Ordering::SeqCst);
    emit_browser_owner(app, true, false);
    Ok(parent)
}

fn add_browser_page(
    app: &tauri::AppHandle, parent: &tauri::Window, label: &str, url: tauri::Url,
    position: LogicalPosition<f64>, size: LogicalSize<f64>,
) -> Result<(), String> {
    let popup_app=app.clone();
    let navigation_app=app.clone();
    let download_app=app.clone();
    let popup_label=label.to_owned();let navigation_label=label.to_owned();let download_label=label.to_owned();
    let builder=tauri::webview::WebviewBuilder::new(label,WebviewUrl::External(url))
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
    let view=parent.add_child(builder,position,size).map_err(|e|e.to_string())?;
    #[cfg(target_os="linux")]
    {
        let error_app=app.clone();let error_label=label.to_owned();
        let favicon_app=app.clone();let favicon_label=label.to_owned();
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
    Ok(())
}

#[tauri::command]
pub async fn browser_open_source(window: Webview, app: tauri::AppHandle, url: String) -> Result<(), String> {
    super::allowed(&window)?;
    let url = web_url(&url)?;
    if url.domain().is_none_or(|domain| !domain.contains('.') || domain.ends_with(".localhost")) {
        return Err("Only public website sources can be opened here.".into());
    }
    let session = app.state::<BrowserSession>();
    let _opening = session.source_open.lock().await;
    let host = detach_browser(&app, None, None, true)?;
    let previous = session.active()?;
    let label = session.tabs.lock().map_err(|_| "Browser is busy")?.open_source(url.as_str());
    if previous != label {
        if let Some(view) = app.get_webview(&previous) {
            view.hide().map_err(|error| error.to_string())?;
        }
    }
    if app.get_webview(&label).is_none() {
        if let Err(error) = add_browser_page(&app, &host, &label, url, LogicalPosition::new(0.0, 0.0), LogicalSize::new(1.0, 1.0)) {
            if let Ok(mut tabs) = session.tabs.lock() {
                let _ = tabs.remove(&label);
                let _ = tabs.select(&previous);
            }
            return Err(error);
        }
    }
    let _ = host.unminimize();
    host.set_focus().map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn browser_control(window: Webview, app: tauri::AppHandle, request: BrowserRequest) -> Result<Option<BrowserSnapshot>,String> {
    allowed_ui(&window)?;
    if !matches!(window.label(),"main"|"browser-window") {return Err("Open the browser from its own window.".into());}
    let actor=window.label().to_string();
    if request.action=="focus" {if let Some(host)=app.get_window(HOST){let _=host.unminimize();host.set_focus().map_err(|e|e.to_string())?;}return Ok(None);}
    if request.action=="detach" {
        if actor!="main" {return Err("The browser is already detached.".into());}
        let size = request.bounds.as_ref().map(|bounds| (bounds.width + 16.0, bounds.height + 56.0));
        let host = detach_browser(&app, size, request.position, false)?;
        let _ = host.set_focus();
    }
    if matches!(request.action.as_str(), "dock" | "close-window") {
        if request.action == "close-window" && actor != HOST {
            return Err("Use the detached browser window.".into());
        }
        let main = app.get_window("main").ok_or("The main window is closed.")?;
        let session = app.state::<BrowserSession>();
        let _closing = session.source_open.lock().await;
        if !session.detached.load(Ordering::SeqCst) {
            return Ok(None);
        }
        let show_browser = return_to_browser(&request.action, session.opened_from_source.load(Ordering::SeqCst));
        // X trên cửa sổ nguồn hủy luôn các webview con. Không chuyển chúng lên màn chat.
        if !show_browser {
            // Cửa sổ chính có thể đã ẩn trong lúc người dùng xem nguồn.
            let _ = main.show();
            let _ = main.unminimize();
            window.window().destroy().map_err(|error| error.to_string())?;
            return Ok(None);
        }
        for id in tab_ids(&app)? {
            if let Some(view) = app.get_webview(&id) {
                view.hide().map_err(|error| error.to_string())?;
                view.reparent(&main).map_err(|error| error.to_string())?;
            }
        }
        session.tabs.lock().map_err(|_| "Browser is busy")?.finish_sources(true);
        session.detached.store(false, Ordering::SeqCst);
        session.docking.store(true, Ordering::SeqCst);
        let _ = main.show();
        let _ = main.unminimize();
        let _ = main.set_focus();
        emit_browser_owner(&app, false, show_browser);
        return Ok(None);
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

        if request.action == "close" && actor == HOST && session.opened_from_source.load(Ordering::SeqCst) {
            window.window().destroy().map_err(|error| error.to_string())?;
            return Ok(None);
        }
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
            add_browser_page(&app, &parent, &label, url, LogicalPosition::new(bounds.x, bounds.y), LogicalSize::new(bounds.width, bounds.height))?;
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
    #[test]
    fn chooses_the_return_view_from_the_detach_origin() {
        assert!(!return_to_browser("close-window", true));
        assert!(return_to_browser("close-window", false));
        assert!(return_to_browser("dock", true));
        assert!(return_to_browser("dock", false));
    }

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
        let source = session.opened_from_source.swap(false, Ordering::SeqCst);
        if let Ok(mut tabs) = session.tabs.lock() {
            if source { tabs.finish_sources(false); } else { *tabs = Tabs::default(); }
        }
        emit_browser_owner(app, false, return_to_browser("close-window", source));
    }
}

#[derive(Deserialize, Serialize)]
pub struct CapturedBrowserPage {
    url: String,
    title: String,
    text: String,
}

#[tauri::command]
pub async fn browser_capture(window: Webview, app: tauri::AppHandle, url: String) -> Result<CapturedBrowserPage, String> {
    allowed_ui(&window)?;
    if window.label() != "main" || app.state::<BrowserSession>().detached.load(Ordering::Acquire) {
        return Err("Share the page from the browser in the main window.".into());
    }
    let expected = web_url(&url)?.to_string();
    let label = app.state::<BrowserSession>().active()?;
    let view = app.get_webview(&label).ok_or("Open a web page first.")?;
    #[cfg(target_os = "linux")]
    {
        use webkit2gtk::{WebViewExt, glib};
        use javascriptcore::ValueExt;
        let (send, receive) = tokio::sync::oneshot::channel();
        let expected_page = expected.clone();
        view.with_webview(move |view| {
            let web = view.inner();
            if web.is_loading() || web.uri().as_deref() != Some(expected_page.as_str()) {
                let _ = send.send(Err("Wait for the current page to finish loading."));
                return;
            }
            const READ_VISIBLE: &str = r#"(() => {
                if (document.querySelector('#challenge-form, .anomaly-modal, #challenge-stage, iframe[src*="recaptcha"]')
                    && /captcha|verify|just a moment|human/i.test(document.title + ' ' + (document.body?.innerText ?? '').slice(0, 500))) return '';
                const root = document.querySelector('main') || document.querySelector('article') || document.body;
                const text = (root?.innerText ?? '').trim().slice(0, 24000);
                if (!text) return '';
                const links = Array.from(root.querySelectorAll('a[href]')).filter(a => a.getClientRects().length && /^https:\/\//.test(a.href))
                    .slice(0, 25).map(a => a.innerText.trim().slice(0, 160) + ': ' + a.href.slice(0, 1000));
                return JSON.stringify({url:location.href, title:document.title.slice(0, 250),
                    text: (text + (links.length ? '\n\nLinks on page:\n' + links.join('\n') : '')).slice(0, 32000)});
            })()"#;
            web.evaluate_javascript(READ_VISIBLE, Some("apex-browser-capture"), None, None::<&gtk::gio::Cancellable>,
                move |result: Result<_, glib::Error>| {
                    let value = result.map(|value| value.to_str().to_string())
                        .map_err(|_| "Could not read the current web page.");
                    let _ = send.send(value);
                });
        }).map_err(|error| error.to_string())?;
        let raw = tokio::time::timeout(std::time::Duration::from_secs(5), receive).await
            .map_err(|_| "Reading the current page timed out.")?
            .map_err(|_| "Browser tab closed.")??;
        if raw.is_empty() {
            return Err("The page is empty or still requires verification.".into());
        }
        let page: CapturedBrowserPage = serde_json::from_str(&raw).map_err(|_| "Could not read the current web page.")?;
        if page.url != expected || app.state::<BrowserSession>().active()? != label {
            return Err("The browser tab changed. Share the page again.".into());
        }
        Ok(page)
    }
    #[cfg(not(target_os = "linux"))]
    {
        let _ = (view, expected);
        Err("Browser page sharing requires the Linux app.".into())
    }
}
