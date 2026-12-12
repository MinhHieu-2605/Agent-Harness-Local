use base64::Engine;
use serde::Serialize;
use std::collections::VecDeque;
#[derive(Serialize)]
#[serde(rename_all="camelCase")]
pub struct OutputChunk {pub start:u64,pub end:u64,pub tail:u64,pub data:String,pub truncated:bool,pub exit_code:Option<i32>,pub replay_end:u64}
pub struct OutputBuffer {bytes:VecDeque<u8>,end:u64,limit:usize}
impl OutputBuffer {
    pub fn new(limit:usize)->Self{Self{bytes:VecDeque::new(),end:0,limit}}
    pub fn push(&mut self,bytes:&[u8]){
        self.end+=bytes.len() as u64;
        if bytes.len()>=self.limit{self.bytes.clear();self.bytes.extend(&bytes[bytes.len()-self.limit..]);}
        else{self.bytes.extend(bytes);let excess=self.bytes.len().saturating_sub(self.limit);self.bytes.drain(..excess);}
    }
    pub fn read(&self,cursor:u64,limit:usize)->OutputChunk{
        let oldest=self.end-self.bytes.len() as u64;let start=cursor.clamp(oldest,self.end);let end=(start+limit as u64).min(self.end);
        let bytes:Vec<_>=self.bytes.iter().skip((start-oldest) as usize).take((end-start) as usize).copied().collect();
        OutputChunk{start,end,tail:self.end,data:base64::engine::general_purpose::STANDARD.encode(bytes),truncated:cursor!=start,exit_code:None,replay_end:0}
    }
}
