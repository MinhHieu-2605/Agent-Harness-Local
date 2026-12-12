// Phiên trình duyệt giữ từng webview riêng: tab trống không khởi chạy website.
use serde::{Serialize,Deserialize};
use std::sync::{Mutex,atomic::AtomicBool};
#[derive(Clone,Serialize)]
pub struct BrowserTab { #[serde(skip)] pub favicon_pending:bool, pub favicon:Option<String>, pub id:String, pub url:String, pub title:String, #[serde(skip)] pub error:Option<String> }
pub struct Tabs { pub items:Vec<BrowserTab>, pub active:String, next:u64 }
impl Default for Tabs {
    fn default()->Self {Self{items:vec![BrowserTab{favicon_pending:false,favicon:None,id:"browser-preview".into(),url:String::new(),title:String::new(),error:None}],active:"browser-preview".into(),next:1}}
}
impl Tabs {
    pub fn add(&mut self) {let id=format!("browser-preview-{}",self.next);self.next+=1;self.items.push(BrowserTab{favicon_pending:false,favicon:None,id:id.clone(),url:String::new(),title:String::new(),error:None});self.active=id;}
    pub fn select(&mut self,id:&str)->Result<(),String> {if !self.items.iter().any(|tab|tab.id==id){return Err("Browser tab not found.".into());}self.active=id.into();Ok(())}
    pub fn remove(&mut self,id:&str)->Result<(),String> {
        let index=self.items.iter().position(|tab|tab.id==id).ok_or("Browser tab not found.")?;
        self.items.remove(index);
        if self.items.is_empty(){self.add();}else if self.active==id{self.active=self.items[index.saturating_sub(1)].id.clone();}
        Ok(())
    }
}
#[derive(Default)]
pub struct BrowserSession { pub detached:AtomicBool, pub docking:AtomicBool, pub tabs:Mutex<Tabs>, pub bookmarks:Mutex<Vec<BrowserBookmark>> }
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
    #[test] fn tabs_keep_identity_and_choose_an_adjacent_tab_on_close(){
        let mut tabs=Tabs::default();let first=tabs.active.clone();tabs.add();let second=tabs.active.clone();tabs.add();
        tabs.remove(&second).unwrap();assert_ne!(tabs.active,first);tabs.select(&first).unwrap();tabs.remove(&first).unwrap();assert_eq!(tabs.items.len(),1);
        let last=tabs.active.clone();tabs.remove(&last).unwrap();assert_eq!(tabs.items.len(),1);assert_ne!(tabs.active,last);assert!(tabs.select("missing").is_err());
    }
}
