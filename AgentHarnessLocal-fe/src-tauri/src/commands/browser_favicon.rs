// WebKit giữ favicon gốc; UI nhận PNG nhỏ. Đồng bộ cả notify, load và cache đã có.
use tauri::Manager;
use webkit2gtk::{WebViewExt,WebContextExt,FaviconDatabaseExt};
use base64::Engine;
use super::browser_tabs::BrowserSession;
fn image(surface:gtk::cairo::Surface)->Option<String>{
    let image=gtk::cairo::ImageSurface::try_from(surface).ok()?;
    let pixbuf=gtk::gdk::pixbuf_get_from_surface(&image,0,0,image.width(),image.height())?;
    let size=crate::config::BROWSER_FAVICON_SIZE;
    let small=pixbuf.scale_simple(size,size,gtk::gdk_pixbuf::InterpType::Bilinear)?;
    let bytes=small.save_to_bufferv("png",&[]).ok()?;
    Some(format!("data:image/png;base64,{}",base64::engine::general_purpose::STANDARD.encode(bytes)))
}
fn origin(url:&str)->Option<String>{tauri::Url::parse(url).ok().map(|url|url.origin().ascii_serialization())}
fn publish(app:&tauri::AppHandle,id:&str,page:&str,icon:Option<String>){
    let session=app.state::<BrowserSession>();
    if let Ok(mut tabs)=session.tabs.lock(){
        if let Some(tab)=tabs.items.iter_mut().find(|tab|tab.id==id&&tab.url==page){
            tab.favicon_pending=false;
            if let Some(icon)=icon{tab.favicon=Some(icon);}
        }
    };
}
pub fn refresh(web:&webkit2gtk::WebView,app:&tauri::AppHandle,id:&str,force:bool){
    let page=web.uri().map(|value|value.to_string()).unwrap_or_default();
    if page.is_empty(){return;}
    let session=app.state::<BrowserSession>();
    {
        let Ok(mut tabs)=session.tabs.lock() else{return;};
        let Some(tab)=tabs.items.iter_mut().find(|tab|tab.id==id) else{return;};
        if tab.url!=page{
            if origin(&tab.url)!=origin(&page){tab.favicon=None;}
            tab.favicon_pending=false;tab.url=page.clone();
        }
        tab.title=web.title().map(|title|title.to_string()).unwrap_or_default();
        if !force&&tab.favicon.is_some(){return;}
    }
    if let Some(icon)=web.favicon().and_then(image){publish(app,id,&page,Some(icon));return;}
    let Some(database)=web.context().and_then(|context|context.favicon_database()) else{return;};
    if database.favicon_uri(&page).is_none(){return;}
    {
        let Ok(mut tabs)=session.tabs.lock() else{return;};
        let Some(tab)=tabs.items.iter_mut().find(|tab|tab.id==id&&tab.url==page) else{return;};
        if tab.favicon_pending{return;}tab.favicon_pending=true;
    }
    let app=app.clone();let id=id.to_string();let expected=page.clone();
    database.favicon(&page,None::<&gtk::gio::Cancellable>,move |result|publish(&app,&id,&expected,result.ok().and_then(image)));
}
pub fn install(web:&webkit2gtk::WebView,app:&tauri::AppHandle,id:String)->Result<(),String>{
    if let Some(context)=web.context(){
        if context.favicon_database_directory().is_none(){
            #[cfg(feature="native-smoke")]
            let root=std::path::PathBuf::from(std::env::var_os("AGENT_HARNESS_SMOKE_DATA").ok_or("Smoke data missing")?);
            #[cfg(not(feature="native-smoke"))]
            let root=app.path().app_cache_dir().map_err(|e|e.to_string())?;
            let cache=root.join(crate::config::BROWSER_FAVICON_CACHE_DIR);
            std::fs::create_dir_all(&cache).map_err(|e|e.to_string())?;
            #[cfg(unix)]
            {use std::os::unix::fs::PermissionsExt;std::fs::set_permissions(&cache,std::fs::Permissions::from_mode(0o700)).map_err(|e|e.to_string())?;}
            context.set_favicon_database_directory(cache.to_str());
        }
    }
    let notify_app=app.clone();let notify_id=id.clone();
    web.connect_favicon_notify(move |web|refresh(web,&notify_app,&notify_id,true));
    let load_app=app.clone();let load_id=id.clone();
    web.connect_load_changed(move |web,event|{if event==webkit2gtk::LoadEvent::Finished{refresh(web,&load_app,&load_id,false);}});
    refresh(web,app,&id,false);
    Ok(())
}
