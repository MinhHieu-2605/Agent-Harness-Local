// PTY và process độc lập với React/Tauri: ẩn panel không dừng shell.
use crate::config::*;
use portable_pty::{native_pty_system,CommandBuilder,PtySize};
use serde::{Deserialize, Serialize};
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
    let names=match id{"bash"=>vec!["bash"],"ssh"=>vec!["ssh"],"powershell"=>vec!["pwsh","powershell"],_=>return None};
    let mut candidates=Vec::new();
    for path in std::env::split_paths(&std::env::var_os("PATH").unwrap_or_default()){for name in &names{candidates.push(path.join(name));}}
    if id=="powershell"{if let Some(home)=std::env::var_os("HOME"){candidates.push(PathBuf::from(home).join(TERMINAL_MANAGED_PWSH));}}
    candidates.into_iter().find(|path|{use std::os::unix::fs::PermissionsExt;path.metadata().is_ok_and(|meta|meta.is_file()&&meta.permissions().mode()&0o111!=0)})
}
pub fn shells()->Vec<ShellInfo>{[("bash","Bash"),("powershell","PowerShell")].into_iter().map(|(id,label)|ShellInfo{id:id.into(),label:label.into(),available:shell_path(id).is_some()}).collect()}
#[derive(Clone, Deserialize, Serialize)]
pub struct SshConnection {
    #[serde(default)]
    pub(crate) name: String,
    pub(crate) host: String,
    pub(crate) username: String,
    pub(crate) port: u16,
}

impl SshConnection {
    pub fn same_server(&self, other: &Self) -> bool {
        self.host == other.host && self.username == other.username && self.port == other.port
    }

    pub fn title(&self) -> &str {
        if self.name.is_empty() { &self.host } else { &self.name }
    }

    pub fn validated_name(name: &str) -> Result<&str, String> {
        let name = name.trim();
        if name.chars().count() > SSH_NAME_MAX_CHARS || name.chars().any(char::is_control) {
            return Err("Enter a valid display name.".into());
        }
        Ok(name)
    }

    pub fn validate(&mut self) -> Result<(), String> {
        self.name = Self::validated_name(&self.name)?.to_owned();
        self.validate_address()
    }

    fn validate_address(&self) -> Result<(), String> {
        let host = &self.host;
        let valid_host = host.len() <= 253 && !host.starts_with('-') && !host.is_empty()
            && (host.parse::<std::net::Ipv6Addr>().is_ok()
                || host.bytes().all(|byte| byte.is_ascii_alphanumeric() || b"-._".contains(&byte)));
        if !valid_host {
            return Err("Enter a valid SSH hostname or IP address.".into());
        }
        if self.username.len() > 64 || self.username.is_empty() || self.username.starts_with('-')
            || !self.username.bytes().all(|byte| byte.is_ascii_alphanumeric() || b"-._".contains(&byte))
        {
            return Err("Enter a valid SSH username.".into());
        }
        if self.port == 0 {
            return Err("Enter an SSH port between 1 and 65535.".into());
        }
        Ok(())
    }

    fn args(&self) -> Result<Vec<String>, String> {
        self.validate_address()?;
        Ok(vec![
            "-t".into(), "-e".into(), "none".into(),
            "-o".into(), "StrictHostKeyChecking=ask".into(),
            "-l".into(), self.username.clone(),
            "-p".into(), self.port.to_string(),
            "--".into(), self.host.clone(),
        ])
    }
}

#[derive(Default)]
pub struct Terminals {sessions:Mutex<BTreeMap<String,Arc<Session>>>,sequence:AtomicU32,ssh_changes:Mutex<()>}
impl Terminals {
    pub fn create(&self,project_id:Option<String>,cwd:PathBuf,shell:&str)->Result<TerminalMeta,String>{
        let path=shell_path(shell).ok_or("The selected shell is not installed.")?;
        let mut command=CommandBuilder::new("/bin/sh");command.args(["-c",TERMINAL_SHELL_GATE,"apex-shell"]);command.arg(path);if shell=="bash"{command.arg("-i");}else{command.args(["-NoLogo","-NoExit"]);}
        Ok(self.spawn(project_id,cwd,shell,command,true)?.metadata())
    }
    pub fn create_ssh(&self, home: PathBuf, mut connection: SshConnection, new_tab: bool) -> Result<TerminalMeta, String> {
        let _guard = self.ssh_changes.lock().map_err(|_| "SSH is busy")?;
        connection.validate()?;
        let args = connection.args()?;
        let siblings: Vec<_> = self.list().into_iter().filter(|session| {
            session.ssh.as_ref().is_some_and(|details| details.connection.same_server(&connection))
        }).collect();
        let existing = if new_tab { None } else {
            siblings.iter().rev().find(|session| session.exit_code.is_none()).or_else(|| siblings.last())
        };
        if let Some(session) = existing.filter(|session| session.exit_code.is_none()) {
            return Ok(session.clone());
        }
        let tab_number = existing.and_then(|session| session.ssh.as_ref().map(|ssh| ssh.tab_number))
            .unwrap_or_else(|| siblings.iter().filter_map(|session| session.ssh.as_ref().map(|ssh| ssh.tab_number))
                .max().unwrap_or(0) + 1);
        let path = shell_path("ssh").ok_or("OpenSSH client is not installed.")?;
        let socket = super::ssh_folders::SshSocket::new()?;
        let nonce = uuid::Uuid::new_v4().simple().to_string();
        let marker = format!("\x1b]777;{nonce}\x07").into_bytes();
        let local_command = format!("LocalCommand=printf '\\033]777;{nonce}\\007'");
        let mut command = CommandBuilder::new("/bin/sh");
        command.args(["-c", TERMINAL_SHELL_GATE, "apex-ssh"]);
        command.arg(path);
        // Dấu hiệu này đi qua PTY sau xác thực. Nonce chỉ được sinh và đọc trong Rust.
        command.args(["-M", "-S"]);
        command.arg(socket.path());
        command.args(["-o", "ControlPersist=no", "-o", "PermitLocalCommand=yes", "-o"]);
        command.arg(local_command);
        command.args(args);
        let session = self.spawn_session(None, home, "ssh", command, true, Some(io::SshSession::new(connection, marker, socket, tab_number)))?;
        if let Some(previous) = existing {
            self.close(&previous.id, true)?;
        }
        Ok(session.metadata())
    }

    fn spawn(&self, project_id: Option<String>, cwd: PathBuf, shell: &str, command: CommandBuilder, attach_gate: bool) -> Result<Arc<Session>, String> {
        self.spawn_session(project_id, cwd, shell, command, attach_gate, None)
    }

    fn spawn_session(&self,project_id:Option<String>,cwd:PathBuf,shell:&str,mut command:CommandBuilder,attach_gate:bool,ssh:Option<io::SshSession>)->Result<Arc<Session>,String>{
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
        let session=Arc::new(Session{ssh,id:uuid::Uuid::new_v4().to_string(),project_id,cwd,shell:shell.into(),sequence:self.sequence.fetch_add(1,Ordering::AcqRel)+1,pid,io:Mutex::new(Some(Io{master:pair.master,writer})),child:Mutex::new(child),output:Mutex::new(OutputBuffer::new(TERMINAL_BUFFER_BYTES)),closed:false.into(),cleanup:Mutex::new(None),started:(!attach_gate).into(),exit:(-1).into(),delivered:0.into()});
        sessions.insert(session.id.clone(),session.clone());drop(sessions);session.start_reader(reader,fd);Ok(session)
    }
    pub fn get(&self,id:&str)->Result<Arc<Session>,String>{self.sessions.lock().map_err(|_|"Terminals are busy")?.get(id).cloned().ok_or("Terminal is closed.".into())}
    pub fn list(&self)->Vec<TerminalMeta>{let sessions=self.sessions.lock().map(|sessions|sessions.values().cloned().collect::<Vec<_>>()).unwrap_or_default();let mut result=sessions.iter().map(|session|session.metadata()).collect::<Vec<_>>();result.sort_by_key(|session|session.sequence);result}
    pub fn close(&self,id:&str,force:bool)->Result<(),String>{let session=self.get(id)?;if !force&&session.metadata().busy{return Err("terminal-busy".into());}session.terminate();self.sessions.lock().map_err(|_|"Terminals are busy")?.remove(id);Ok(())}
    pub(crate) fn background_ssh(&self, targets: Option<&[SshConnection]>) -> Result<(bool, Vec<String>), String> {
        let sessions = self.sessions.lock().map_err(|_| "Terminals are busy")?;
        let mut kept = false;
        let mut disconnect = Vec::new();
        for session in sessions.values().filter(|session| session.has_live_ssh()) {
            if targets.is_none_or(|targets| {
                session.ssh.as_ref().and_then(|ssh| ssh.connection.lock().ok())
                    .is_some_and(|connection| targets.iter().any(|target| target.same_server(&connection)))
            }) {
                kept = true;
            } else {
                disconnect.push(session.id.clone());
            }
        }
        Ok((kept, disconnect))
    }
    pub fn shutdown(&self){let sessions=self.sessions.lock().map(|mut sessions|std::mem::take(&mut *sessions)).unwrap_or_default();for session in sessions.values(){session.terminate();}}
}
impl Drop for Terminals {fn drop(&mut self){self.shutdown();}}
#[cfg(test)]
#[path="terminal_tests.rs"] mod tests;
