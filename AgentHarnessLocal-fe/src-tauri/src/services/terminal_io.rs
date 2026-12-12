use super::buffer::{OutputBuffer,OutputChunk};
use crate::config::*;
use portable_pty::{Child,MasterPty,PtySize};
use serde::Serialize;
use std::{io::{Read,Write},path::PathBuf,sync::{Arc,Mutex,atomic::{AtomicBool,AtomicI32,AtomicU64,Ordering}},time::{Duration,Instant}};
#[derive(Clone,Serialize)]
#[serde(rename_all="camelCase")]
pub struct TerminalMeta {pub id:String,pub title:String,pub project_id:Option<String>,pub cwd:String,pub shell:String,pub busy:bool,pub exit_code:Option<i32>,pub sequence:u32}
pub struct Io {pub master:Box<dyn MasterPty+Send>,pub writer:Box<dyn Write+Send>}
pub struct Session {
    pub id:String,pub project_id:Option<String>,pub cwd:PathBuf,pub shell:String,pub sequence:u32,pub pid:u32,
    pub io:Mutex<Option<Io>>,pub child:Mutex<Box<dyn Child+Send+Sync>>,pub output:Mutex<OutputBuffer>,pub closed:AtomicBool,pub cleanup:Mutex<Option<Box<dyn Send>>>,pub started:AtomicBool,pub exit:AtomicI32,pub delivered:AtomicU64,
}
impl Session {
    pub fn start_reader(self:&Arc<Self>,mut reader:Box<dyn Read+Send>,fd:i32){
        let session=self.clone();std::thread::spawn(move||{
            let mut buffer=[0u8;16384];
            while !session.closed.load(Ordering::Acquire){
                let mut event=libc::pollfd{fd,events:libc::POLLIN,revents:0};
                let ready=unsafe{libc::poll(&mut event,1,TERMINAL_READ_POLL_MS)};
                if ready==0{continue;}if ready<0{if std::io::Error::last_os_error().kind()==std::io::ErrorKind::Interrupted{continue;}break;}
                match reader.read(&mut buffer){Ok(0)=>break,Ok(size)=>{if let Ok(mut output)=session.output.lock(){output.push(&buffer[..size]);}},Err(error) if matches!(error.kind(),std::io::ErrorKind::WouldBlock|std::io::ErrorKind::Interrupted)=>continue,Err(_)=>break}
            }
        });
        let session=self.clone();std::thread::spawn(move||{
            while !session.closed.load(Ordering::Acquire){
                let status=session.child.lock().ok().and_then(|mut child|{
                    // Quan sát exit nhưng chưa reap: PID leader còn được giữ khi dừng các job cùng SID.
                    let mut info:libc::siginfo_t=unsafe{std::mem::zeroed()};
                    let ready=unsafe{libc::waitid(libc::P_PID,session.pid,&mut info,libc::WEXITED|libc::WNOHANG|libc::WNOWAIT)==0&&info.si_pid()!=0};
                    if !ready{return None;}session.stop_processes();let status=child.try_wait().ok().flatten();if let Some(status)=&status{session.exit.store(status.exit_code() as i32,Ordering::Release);}status
                });
                if status.is_some(){session.release_cleanup();break;}
                std::thread::sleep(Duration::from_millis(TERMINAL_EXIT_POLL_MS));
            }
        });
    }
    pub fn metadata(&self)->TerminalMeta{
        let exit=self.exit.load(Ordering::Acquire);let busy=exit<0&&!self.closed.load(Ordering::Acquire)&&self.busy();
        TerminalMeta{id:self.id.clone(),title:format!("{} {}",if self.shell=="powershell"{"PowerShell"}else{"Bash"},self.sequence),project_id:self.project_id.clone(),cwd:self.cwd.to_string_lossy().into(),shell:self.shell.clone(),busy,exit_code:(exit>=0).then_some(exit),sequence:self.sequence}
    }
    fn busy(&self)->bool{
        if self.shell=="powershell"{return true;}
        let foreground=self.io.lock().ok().and_then(|io|io.as_ref().and_then(|io|io.master.process_group_leader()));
        if foreground.is_some_and(|group|group as u32!=self.pid){return true;}
        std::fs::read_dir(format!("/proc/{}/task",self.pid)).ok().is_some_and(|tasks|tasks.flatten().any(|task|std::fs::read_to_string(task.path().join("children")).is_ok_and(|children|!children.trim().is_empty())))
    }
    #[cfg(test)]
    pub fn read(&self,cursor:u64)->Result<OutputChunk,String>{self.read_mode(cursor,true)}
    pub fn read_mode(&self,cursor:u64,interactive:bool)->Result<OutputChunk,String>{let mut output=self.output.lock().map_err(|_|"Terminal output is busy")?.read(cursor,TERMINAL_READ_BYTES);let exit=self.exit.load(Ordering::Acquire);output.exit_code=(exit>=0).then_some(exit);output.replay_end=if interactive{self.delivered.fetch_max(output.end,Ordering::AcqRel)}else{self.delivered.load(Ordering::Acquire)};Ok(output)}
    pub fn write(&self,data:&[u8])->Result<(),String>{
        if data.len()>TERMINAL_INPUT_BYTES{return Err("Terminal input is too large.".into());}
        let deadline=Instant::now()+Duration::from_millis(TERMINAL_INPUT_TIMEOUT_MS);let mut offset=0;
        while offset<data.len(){
            if self.closed.load(Ordering::Acquire)||self.exit.load(Ordering::Acquire)>=0{return Err("Terminal has exited.".into());}
            let result={let mut io=self.io.lock().map_err(|_|"Terminal input is busy")?;io.as_mut().ok_or("Terminal is closed")?.writer.write(&data[offset..])};
            match result {Ok(0)=>return Err("Terminal input closed.".into()),Ok(size)=>offset+=size,Err(error) if error.kind()==std::io::ErrorKind::Interrupted=>continue,Err(error) if error.kind()==std::io::ErrorKind::WouldBlock=>{if Instant::now()>=deadline{return Err("Terminal input is busy. Try again.".into());}std::thread::sleep(Duration::from_millis(TERMINAL_IO_RETRY_MS));},Err(error)=>return Err(error.to_string())}
        }Ok(())
    }
    pub fn resize(&self,cols:u16,rows:u16)->Result<(),String>{
        if cols<2||cols>TERMINAL_MAX_COLS||rows==0||rows>TERMINAL_MAX_ROWS{return Err("Invalid terminal size.".into());}
        let io=self.io.lock().map_err(|_|"Terminal is busy")?;let master=&io.as_ref().ok_or("Terminal is closed")?.master;
        let size=master.get_size().map_err(|e|e.to_string())?;if size.cols!=cols||size.rows!=rows{master.resize(PtySize{cols,rows,pixel_width:0,pixel_height:0}).map_err(|e|e.to_string())?;}
        // Gate đã dừng trước khi create trả về, nên SIGCONT không bị gửi quá sớm.
        if !self.started.swap(true,Ordering::AcqRel){unsafe{libc::kill(self.pid as i32,libc::SIGCONT);}}Ok(())
    }
    // Chỉ gọi khi giữ child mutex và leader chưa bị reap, tránh SID bị tái sử dụng.
    fn stop_processes(&self){
        if unsafe{libc::getsid(self.pid as i32)}!=self.pid as i32{return;}
        if let Ok(entries)=std::fs::read_dir("/proc"){for entry in entries.flatten(){if let Ok(pid)=entry.file_name().to_string_lossy().parse::<i32>(){let fd=unsafe{libc::syscall(libc::SYS_pidfd_open,pid,0) as i32};if fd>=0{if unsafe{libc::getsid(pid)}==self.pid as i32{unsafe{libc::syscall(libc::SYS_pidfd_send_signal,fd,libc::SIGKILL,std::ptr::null::<libc::siginfo_t>(),0);}}unsafe{libc::close(fd);}}}}}
    }
    pub fn release_cleanup(&self){if let Ok(mut cleanup)=self.cleanup.lock(){cleanup.take();}}
    pub fn terminate(&self){
        if self.closed.swap(true,Ordering::AcqRel){return;}
        if let Ok(mut child)=self.child.lock(){
            if self.exit.load(Ordering::Acquire)<0{self.stop_processes();let _=child.kill();}
            let status=child.wait().map(|status|status.exit_code() as i32).unwrap_or(255);self.exit.store(status,Ordering::Release);
        }
        if let Ok(mut io)=self.io.lock(){io.take();}
        self.release_cleanup();
    }
}
