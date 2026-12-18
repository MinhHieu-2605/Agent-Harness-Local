// Phiên trình duyệt giữ từng webview riêng: tab trống không khởi chạy website.
use serde::{Serialize,Deserialize};
use std::sync::{Mutex,atomic::AtomicBool};
#[derive(Clone,Serialize)]
pub struct BrowserTab { #[serde(skip)] pub favicon_pending:bool, pub favicon:Option<String>, pub id:String, pub url:String, pub title:String, #[serde(skip)] pub error:Option<String> }
pub struct Tabs { pub items:Vec<BrowserTab>, pub active:String, next:u64, main_tabs:Option<(Vec<BrowserTab>, String)> }
impl Default for Tabs {
    fn default()->Self {Self{items:vec![BrowserTab{favicon_pending:false,favicon:None,id:"browser-preview".into(),url:String::new(),title:String::new(),error:None}],active:"browser-preview".into(),next:1,main_tabs:None}}
}
impl Tabs {
    // Tab nguồn có webview riêng. Giữ bộ đếm chung để callback cũ không trùng tab mới.
    pub fn begin_sources(&mut self) {
        self.main_tabs = Some((std::mem::take(&mut self.items), std::mem::take(&mut self.active)));
        self.add();
    }

    pub fn finish_sources(&mut self, dock: bool) {
        let Some((mut original, active)) = self.main_tabs.take() else { return };
        if dock {
            if original.len() == 1 && original[0].url.is_empty() { return; }
            original.append(&mut self.items);
        } else {
            self.active = active;
        }
        self.items = original;
    }

    pub fn add(&mut self) {let id=format!("browser-preview-{}",self.next);self.next+=1;self.items.push(BrowserTab{favicon_pending:false,favicon:None,id:id.clone(),url:String::new(),title:String::new(),error:None});self.active=id;}
    pub fn open_source(&mut self, url: &str) -> String {
        if let Some(tab) = self.items.iter().find(|tab| tab.url == url) {
            self.active = tab.id.clone();
        } else {
            let reusable = self.items.iter().any(|tab| tab.id == self.active && tab.url.is_empty());
            if !reusable {
                self.add();
            }
            if let Some(tab) = self.items.iter_mut().find(|tab| tab.id == self.active) {
                tab.url = url.into();
            }
        }
        self.active.clone()
    }
    pub fn select(&mut self,id:&str)->Result<(),String> {if !self.items.iter().any(|tab|tab.id==id){return Err("Browser tab not found.".into());}self.active=id.into();Ok(())}
    pub fn remove(&mut self,id:&str)->Result<(),String> {
        let index=self.items.iter().position(|tab|tab.id==id).ok_or("Browser tab not found.")?;
        self.items.remove(index);
        if self.items.is_empty(){self.add();}else if self.active==id{self.active=self.items[index.saturating_sub(1)].id.clone();}
        Ok(())
    }
}
#[derive(Default)]
pub struct BrowserSession { pub opened_from_source:AtomicBool, pub source_open:tokio::sync::Mutex<()>, pub detached:AtomicBool, pub docking:AtomicBool, pub tabs:Mutex<Tabs>, pub bookmarks:Mutex<Vec<BrowserBookmark>> }
#[derive(Clone,Serialize,Deserialize)]
pub struct BrowserBookmark { pub url:String, pub title:String }
impl BrowserSession {
    pub fn restore_bookmarks(&self,value:serde_json::Value){if let Ok(items)=serde_json::from_value::<Vec<BrowserBookmark>>(value){if let Ok(mut stored)=self.bookmarks.lock(){*stored=items;}}}

    pub fn active(&self)->Result<String,String>{Ok(self.tabs.lock().map_err(|_|"Browser is busy")?.active.clone())}
    pub fn error(&self,id:&str,error:Option<String>){if let Ok(mut tabs)=self.tabs.lock(){if let Some(tab)=tabs.items.iter_mut().find(|tab|tab.id==id){tab.error=error;}}}
}
#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn closing_chat_sources_restores_only_original_tabs() {
        let mut tabs = Tabs::default();
        let original = tabs.open_source("https://example.org/");
        tabs.begin_sources();
        let first = tabs.open_source("https://example.org/");
        assert_ne!(first, original);
        let second = tabs.open_source("https://example.net/");
        tabs.finish_sources(false);
        assert_eq!(tabs.items.len(), 1);
        assert_eq!(tabs.active, original);
        assert!(tabs.select(&first).is_err());
        assert!(tabs.select(&second).is_err());
        tabs.begin_sources();
        assert_ne!(tabs.active, second);
        tabs.finish_sources(false);
        assert_eq!(tabs.active, original);
    }

    #[test]
    fn explicit_dock_preserves_both_sets_of_tabs() {
        let mut tabs = Tabs::default();
        let original = tabs.open_source("https://example.org/");
        tabs.begin_sources();
        let source = tabs.open_source("https://example.net/");
        tabs.finish_sources(true);
        assert_eq!(tabs.active, source);
        assert_eq!(tabs.items.len(), 2);
        tabs.select(&original).unwrap();
    }
    #[test]
    fn source_tabs_reuse_an_empty_tab_and_preserve_open_pages() {
        let mut tabs = Tabs::default();
        let initial = tabs.active.clone();
        assert_eq!(tabs.open_source("https://example.org/"), initial);
        let next = tabs.open_source("https://example.net/");
        assert_ne!(next, initial);
        assert_eq!(tabs.items.len(), 2);
        assert_eq!(tabs.items[0].url, "https://example.org/");
        assert_eq!(tabs.open_source("https://example.org/"), initial);
        assert_eq!(tabs.items.len(), 2);
    }

    #[test] fn tabs_keep_identity_and_choose_an_adjacent_tab_on_close(){
        let mut tabs=Tabs::default();let first=tabs.active.clone();tabs.add();let second=tabs.active.clone();tabs.add();
        tabs.remove(&second).unwrap();assert_ne!(tabs.active,first);tabs.select(&first).unwrap();tabs.remove(&first).unwrap();assert_eq!(tabs.items.len(),1);
        let last=tabs.active.clone();tabs.remove(&last).unwrap();assert_eq!(tabs.items.len(),1);assert_ne!(tabs.active,last);assert!(tabs.select("missing").is_err());
    }
}
