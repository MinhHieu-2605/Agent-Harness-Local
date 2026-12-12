// PTY và process độc lập với React/Tauri: ẩn panel không dừng shell.
use crate::config::*;
use portable_pty::{native_pty_system,CommandBuilder,PtySize};
use serde::Serialize;
use std::{collections::BTreeMap,path::PathBuf,sync::{Arc,Mutex,atomic::{AtomicU32,Ordering}}};
#[path="terminal_buffer.rs"] mod buffer;
#[path="terminal_io.rs"] mod io;
#[path="terminal_run.rs"] mod run;
use buffer::OutputBuffer;
pub use buffer::OutputChunk;
pub use io::{Session,TerminalMeta};
use io::Io;
#[derive(Clone,Serialize)]
pub struct ShellInfo {pub id:String,pub label:String,pub available:bool}
pub fn shell_path(id:&str)->Option<PathBuf>{
    let names=match id{"bash"=>vec!["bash"],"powershell"=>vec!["pwsh","powershell"],_=>return None};
    let mut candidates=Vec::new();
    for path in std::env::split_paths(&std::env::var_os("PATH").unwrap_or_default()){for name in &names{candidates.push(path.join(name));}}
    if id=="powershell"{if let Some(home)=std::env::var_os("HOME"){candidates.push(PathBuf::from(home).join(TERMINAL_MANAGED_PWSH));}}
    candidates.into_iter().find(|path|{use std::os::unix::fs::PermissionsExt;path.metadata().is_ok_and(|meta|meta.is_file()&&meta.permissions().mode()&0o111!=0)})
}
pub fn shells()->Vec<ShellInfo>{[("bash","Bash"),("powershell","PowerShell")].into_iter().map(|(id,label)|ShellInfo{id:id.into(),label:label.into(),available:shell_path(id).is_some()}).collect()}
#[derive(Default)]
pub struct Terminals {sessions:Mutex<BTreeMap<String,Arc<Session>>>,sequence:AtomicU32}
impl Terminals {
    pub fn create(&self,project_id:Option<String>,cwd:PathBuf,shell:&str)->Result<TerminalMeta,String>{
        let path=shell_path(shell).ok_or("The selected shell is not installed.")?;
        let mut command=CommandBuilder::new("/bin/sh");command.args(["-c",TERMINAL_SHELL_GATE,"apex-shell"]);command.arg(path);if shell=="bash"{command.arg("-i");}else{command.args(["-NoLogo","-NoExit"]);}
        Ok(self.spawn(project_id,cwd,shell,command,true)?.metadata())
    }
    fn spawn(&self,project_id:Option<String>,cwd:PathBuf,shell:&str,mut command:CommandBuilder,attach_gate:bool)->Result<Arc<Session>,String>{
        let cwd=cwd.canonicalize().map_err(|_|"Project directory is unavailable.")?;if !cwd.is_dir(){return Err("Project directory is unavailable.".into());}
        let mut sessions=self.sessions.lock().map_err(|_|"Terminals are busy")?;if sessions.len()>=TERMINAL_MAX_SESSIONS{return Err("Terminal session limit reached.".into());}
        let pair=native_pty_system().openpty(PtySize{rows:TERMINAL_DEFAULT_ROWS,cols:TERMINAL_DEFAULT_COLS,pixel_width:0,pixel_height:0}).map_err(|e|e.to_string())?;
        command.cwd(&cwd);command.env("TERM","xterm-256color");command.env("TERM_PROGRAM","ApexLocal");command.env("POWERSHELL_TELEMETRY_OPTOUT","1");
        let fd=pair.master.as_raw_fd().ok_or("A native PTY is required")?;
        unsafe{let flags=libc::fcntl(fd,libc::F_GETFL);if flags<0||libc::fcntl(fd,libc::F_SETFL,flags|libc::O_NONBLOCK)<0{return Err(std::io::Error::last_os_error().to_string());}}
        let reader=pair.master.try_clone_reader().map_err(|e|e.to_string())?;let writer=pair.master.take_writer().map_err(|e|e.to_string())?;
        let mut child=pair.slave.spawn_command(command).map_err(|e|e.to_string())?;drop(pair.slave);
        let pid=match child.process_id(){Some(pid)=>pid,None=>{let _=child.kill();let _=child.wait();return Err("Shell has no process ID".into());}};
        if attach_gate{
            let deadline=std::time::Instant::now()+std::time::Duration::from_millis(TERMINAL_SHELL_ATTACH_TIMEOUT_MS);
            loop{let mut info:libc::siginfo_t=unsafe{std::mem::zeroed()};let stopped=unsafe{libc::waitid(libc::P_PID,pid,&mut info,libc::WSTOPPED|libc::WNOHANG|libc::WNOWAIT)==0&&info.si_pid()!=0};if stopped{break;}
                if std::time::Instant::now()>=deadline{let _=child.kill();let _=child.wait();return Err("Shell initialization timed out.".into());}std::thread::sleep(std::time::Duration::from_millis(TERMINAL_IO_RETRY_MS));}
        }
        let session=Arc::new(Session{id:uuid::Uuid::new_v4().to_string(),project_id,cwd,shell:shell.into(),sequence:self.sequence.fetch_add(1,Ordering::AcqRel)+1,pid,io:Mutex::new(Some(Io{master:pair.master,writer})),child:Mutex::new(child),output:Mutex::new(OutputBuffer::new(TERMINAL_BUFFER_BYTES)),closed:false.into(),cleanup:Mutex::new(None),started:(!attach_gate).into(),exit:(-1).into(),delivered:0.into()});
        sessions.insert(session.id.clone(),session.clone());drop(sessions);session.start_reader(reader,fd);Ok(session)
    }
    pub fn get(&self,id:&str)->Result<Arc<Session>,String>{self.sessions.lock().map_err(|_|"Terminals are busy")?.get(id).cloned().ok_or("Terminal is closed.".into())}
    pub fn list(&self)->Vec<TerminalMeta>{let sessions=self.sessions.lock().map(|sessions|sessions.values().cloned().collect::<Vec<_>>()).unwrap_or_default();let mut result=sessions.iter().map(|session|session.metadata()).collect::<Vec<_>>();result.sort_by_key(|session|session.sequence);result}
    pub fn close(&self,id:&str,force:bool)->Result<(),String>{let session=self.get(id)?;if !force&&session.metadata().busy{return Err("terminal-busy".into());}session.terminate();self.sessions.lock().map_err(|_|"Terminals are busy")?.remove(id);Ok(())}
    pub fn shutdown(&self){let sessions=self.sessions.lock().map(|mut sessions|std::mem::take(&mut *sessions)).unwrap_or_default();for session in sessions.values(){session.terminate();}}
}
impl Drop for Terminals {fn drop(&mut self){self.shutdown();}}
#[cfg(test)]
#[path="terminal_tests.rs"] mod tests;
