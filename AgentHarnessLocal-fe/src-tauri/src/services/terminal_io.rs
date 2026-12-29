use super::SshConnection;
use super::buffer::{OutputBuffer,OutputChunk};
use crate::config::*;
use portable_pty::{Child,MasterPty,PtySize};
use serde::Serialize;
use std::{io::{Read,Write},path::PathBuf,sync::{Arc,Mutex,atomic::{AtomicBool,AtomicI32,AtomicU32,AtomicU64,Ordering}},time::{Duration,Instant}};
#[derive(Clone,Serialize)]
#[serde(rename_all="camelCase")]
pub struct TerminalMeta {pub id:String,pub title:String,pub project_id:Option<String>,pub cwd:String,pub shell:String,pub busy:bool,pub exit_code:Option<i32>,pub sequence:u32,pub ssh:Option<SshMeta>}
pub struct Io {pub master:Box<dyn MasterPty+Send>,pub writer:Box<dyn Write+Send>}
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SshMeta {
    #[serde(flatten)]
    pub connection: SshConnection,
    pub tab_number: u32,
    authenticated: bool,
    disconnected: bool,
    password_prompt: Option<u32>,
}

pub struct SshSession {
    pub connection: Mutex<SshConnection>,
    marker: Vec<u8>,
    socket: crate::services::ssh_folders::SshSocket,
    tab_number: u32,
    folder_requests: AtomicU32,
    authenticated: AtomicBool,
    pending_password: AtomicU32,
    password_sequence: AtomicU32,
    pub disconnected: AtomicBool,
}

impl SshSession {
    pub fn new(connection: SshConnection, marker: Vec<u8>, socket: crate::services::ssh_folders::SshSocket, tab_number: u32) -> Self {
        Self { connection: Mutex::new(connection), marker, socket, tab_number, folder_requests: 0.into(), authenticated: false.into(), pending_password: 0.into(), password_sequence: 0.into(), disconnected: false.into() }
    }

    fn observe(&self, tail: &mut Vec<u8>, bytes: &[u8], fd: i32, matched: &mut bool) {
        if self.authenticated.load(Ordering::Acquire) { return; }
        tail.extend_from_slice(bytes);
        if tail.windows(self.marker.len()).any(|window| window == self.marker) {
            self.authenticated.store(true, Ordering::Release);
            self.pending_password.store(0, Ordering::Release);
            tail.clear();
            return;
        }
        let prompt = password_suffix(tail);
        if prompt && (!*matched || bytes.contains(&b'\n')) && echo_disabled(fd) {
            let id = self.password_sequence.fetch_add(1, Ordering::AcqRel) + 1;
            self.pending_password.store(id, Ordering::Release);
        }
        *matched = prompt;
        if tail.len() > SSH_PROMPT_TAIL_BYTES {
            tail.drain(..tail.len() - SSH_PROMPT_TAIL_BYTES);
        }
    }

}

fn password_suffix(bytes: &[u8]) -> bool {
    let end = bytes.iter().rposition(|byte| *byte != b' ' && *byte != b'\t').map_or(0, |index| index + 1);
    bytes[..end].get(end.saturating_sub(b"password:".len())..)
        .is_some_and(|suffix| suffix.eq_ignore_ascii_case(b"password:"))
}

fn echo_disabled(fd: i32) -> bool {
    let mut settings = std::mem::MaybeUninit::<libc::termios>::uninit();
    unsafe { libc::tcgetattr(fd, settings.as_mut_ptr()) == 0 && settings.assume_init().c_lflag & libc::ECHO == 0 }
}

pub struct Session {
    pub ssh: Option<SshSession>,
    pub id:String,pub project_id:Option<String>,pub cwd:PathBuf,pub shell:String,pub sequence:u32,pub pid:u32,
    pub io:Mutex<Option<Io>>,pub child:Mutex<Box<dyn Child+Send+Sync>>,pub output:Mutex<OutputBuffer>,pub closed:AtomicBool,pub cleanup:Mutex<Option<Box<dyn Send>>>,pub started:AtomicBool,pub exit:AtomicI32,pub delivered:AtomicU64,
}
impl Session {
    pub(super) fn has_live_ssh(&self) -> bool {
        !self.closed.load(Ordering::Acquire)
            && self.exit.load(Ordering::Acquire) < 0
            && self.ssh.as_ref().is_some_and(|ssh| !ssh.disconnected.load(Ordering::Acquire))
    }

    pub fn start_reader(self:&Arc<Self>,mut reader:Box<dyn Read+Send>,fd:i32){
        let session=self.clone();std::thread::spawn(move||{
            let mut buffer=[0u8;16384];
            let mut marker_tail = Vec::new();
            let mut matched = false;
            while !session.closed.load(Ordering::Acquire){
                let mut event=libc::pollfd{fd,events:libc::POLLIN,revents:0};
                let ready=unsafe{libc::poll(&mut event,1,TERMINAL_READ_POLL_MS)};
                if ready==0{continue;}if ready<0{if std::io::Error::last_os_error().kind()==std::io::ErrorKind::Interrupted{continue;}break;}
                match reader.read(&mut buffer){Ok(0)=>break,Ok(size)=>{if let Some(ssh) = &session.ssh { ssh.observe(&mut marker_tail, &buffer[..size], fd, &mut matched); } if let Ok(mut output)=session.output.lock(){output.push(&buffer[..size]);}},Err(error) if matches!(error.kind(),std::io::ErrorKind::WouldBlock|std::io::ErrorKind::Interrupted)=>continue,Err(_)=>break}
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
    pub fn is_ssh(&self) -> bool { self.shell == "ssh" }

    pub fn respond_ssh_password(&self, prompt: u32, password: Option<String>) -> Result<(), String> {
        let ssh = self.ssh.as_ref().ok_or("Select an SSH server.")?;
        if let Some(value) = &password {
            if value.len() > SSH_PASSWORD_MAX_BYTES || value.chars().any(char::is_control) {
                return Err("SSH password contains unsupported characters or is too long.".into());
            }
        }
        let io = self.io.lock().map_err(|_| "Terminal is busy")?;
        let hidden = io.as_ref().and_then(|io| io.master.as_raw_fd()).is_some_and(echo_disabled);
        if prompt == 0 || ssh.authenticated.load(Ordering::Acquire) || !hidden
            || ssh.pending_password.compare_exchange(prompt, 0, Ordering::AcqRel, Ordering::Acquire).is_err() {
            return Err("This SSH password prompt is no longer active.".into());
        }
        drop(io);
        match password {
            None => self.write(b"\x03"),
            Some(password) => {
                let mut input = password.into_bytes();
                input.push(b'\n');
                let result = self.write(&input);
                input.fill(0);
                result
            }
        }
    }

    pub(crate) fn authenticated_ssh(&self) -> bool {
        self.has_live_ssh() && self.ssh.as_ref().is_some_and(|ssh| ssh.authenticated.load(Ordering::Acquire))
    }

    pub(crate) fn ssh_exec_command(&self, command: &str) -> Result<std::process::Command, String> {
        let ssh = self.ssh.as_ref().ok_or("Select an SSH server.")?;
        if !self.authenticated_ssh() {
            return Err("The SSH server assigned to this turn is disconnected.".into());
        }
        let connection = ssh.connection.lock().map_err(|_| "SSH is busy")?;
        let mut client = crate::services::ssh_folders::attached_ssh_command(&ssh.socket.path(), &connection)?;
        client.args(["--", &connection.host, command]);
        Ok(client)
    }

    pub fn list_ssh_folder(&self, path: &str) -> Result<Vec<crate::services::ssh_folders::RemoteEntry>, String> {
        self.ssh_transfer(path, crate::services::ssh_folders::list)
    }

    pub fn read_ssh_file(&self, path: &str) -> Result<crate::services::ssh_folders::RemoteFile, String> {
        self.ssh_transfer(path, crate::services::ssh_folders::file)
    }

    pub fn save_ssh_file(&self, path: &str, content: &str, expected: &str) -> Result<crate::services::ssh_folders::RemoteFile, String> {
        self.ssh_transfer(path, |socket, connection, path| {
            crate::services::ssh_folders::save(socket, connection, path, content, expected)
        })
    }

    fn ssh_transfer<T>(
        &self, path: &str,
        run: impl FnOnce(&std::path::Path, &SshConnection, &str) -> Result<T, String>,
    ) -> Result<T, String> {
        let ssh = self.ssh.as_ref().ok_or("Select an SSH server.")?;
        if !self.authenticated_ssh() {
            return Err("Connect to the SSH server to browse its folders.".into());
        }
        let connection = ssh.connection.lock().map_err(|_| "SSH is busy")?.clone();
        let count = ssh.folder_requests.fetch_add(1, Ordering::AcqRel);
        if count >= SSH_FOLDER_MAX_REQUESTS {
            ssh.folder_requests.fetch_sub(1, Ordering::AcqRel);
            return Err("SSH folder is busy. Try again.".into());
        }
        let result = run(&ssh.socket.path(), &connection, path);
        ssh.folder_requests.fetch_sub(1, Ordering::AcqRel);
        result
    }

    pub fn metadata(&self)->TerminalMeta{
        let ssh = self.ssh.as_ref().and_then(|ssh| Some(SshMeta {
            connection: ssh.connection.lock().ok()?.clone(),
            tab_number: ssh.tab_number,
            authenticated: ssh.authenticated.load(Ordering::Acquire),
            disconnected: ssh.disconnected.load(Ordering::Acquire),
            password_prompt: match ssh.pending_password.load(Ordering::Acquire) {
                id if id != 0 && !self.closed.load(Ordering::Acquire) && self.exit.load(Ordering::Acquire) < 0 => Some(id),
                _ => None,
            },
        }));
        let title = ssh.as_ref().map(|ssh| ssh.connection.title().to_owned())
            .unwrap_or_else(|| format!("{} {}", if self.shell == "powershell" { "PowerShell" } else { "Bash" }, self.sequence));
        let exit=self.exit.load(Ordering::Acquire);let busy=exit<0&&!self.closed.load(Ordering::Acquire)&&self.busy();
        TerminalMeta{id:self.id.clone(),title,ssh,project_id:self.project_id.clone(),cwd:self.cwd.to_string_lossy().into(),shell:self.shell.clone(),busy,exit_code:(exit>=0).then_some(exit),sequence:self.sequence}
    }
    fn busy(&self)->bool{
        if matches!(self.shell.as_str(), "powershell" | "ssh") {return true;}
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
        let io=self.io.lock().map_err(|_|"Terminal is busy")?;
        if self.exit.load(Ordering::Acquire) >= 0 || self.closed.load(Ordering::Acquire) {
            return Ok(());
        }
        let master=&io.as_ref().ok_or("Terminal is closed")?.master;
        let size=master.get_size().map_err(|e|e.to_string())?;if size.cols!=cols||size.rows!=rows{master.resize(PtySize{cols,rows,pixel_width:0,pixel_height:0}).map_err(|e|e.to_string())?;}
        self.start()
    }
    pub(crate) fn start(&self) -> Result<(), String> {
        // create chờ gate dừng hẳn, nên SIGCONT không thể đến trước gate.
        if self.started.compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire).is_ok() {
            if unsafe { libc::kill(self.pid as i32, libc::SIGCONT) } != 0 {
                self.started.store(false, Ordering::Release);
                return Err(std::io::Error::last_os_error().to_string());
            }
        }
        Ok(())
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
