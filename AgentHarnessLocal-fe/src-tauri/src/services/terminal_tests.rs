use super::*;
use base64::Engine;
use std::time::{Duration,Instant};
fn test_session(manager:&Terminals,cwd:&std::path::Path)->Arc<Session>{
    let mut command=CommandBuilder::new("/bin/bash");command.args(["--noprofile","--norc","-i"]);command.env("HISTFILE","/dev/null");
    manager.spawn(None,cwd.to_path_buf(),"bash",command,false).unwrap()
}
fn output_until(session:&Session,text:&str)->String{
    let end=Instant::now()+Duration::from_secs(6);let mut cursor=0;let mut bytes=Vec::new();
    while Instant::now()<end {let part=session.read(cursor).unwrap();cursor=part.end;bytes.extend(base64::engine::general_purpose::STANDARD.decode(part.data).unwrap());if String::from_utf8_lossy(&bytes).contains(text){return String::from_utf8_lossy(&bytes).into_owned();}std::thread::sleep(Duration::from_millis(20));}
    panic!("PTY did not produce expected marker: {text}");
}
#[test]
fn a_local_shell_does_not_keep_apex_in_the_background() {
    let manager = Terminals::default();
    let session = test_session(&manager, &std::env::temp_dir());
    assert!(!manager.background_ssh(None).unwrap().0);
    manager.close(&session.id, true).unwrap();
}

#[test]fn real_shell_cwd_unicode_resize_interrupt_and_exit(){
    let root=std::env::temp_dir().join(format!("apex-pty-{} thư mục",uuid::Uuid::new_v4()));std::fs::create_dir_all(&root).unwrap();
    let manager=Terminals::default();let session=test_session(&manager,&root);
    session.write(b"printf '\\120\\124\\131\\137\\117\\113\\n'; pwd -P\r").unwrap();
    let body=output_until(&session,&root.to_string_lossy());assert!(body.contains("PTY_OK"));
    session.resize(103,31).unwrap();session.write(b"stty size; printf '\\123\\111\\132\\105\\137\\117\\113\\n'\r").unwrap();assert!(output_until(&session,"SIZE_OK").contains("31 103"));
    session.write(b"sleep 30\r").unwrap();std::thread::sleep(Duration::from_millis(150));assert!(session.metadata().busy);
    assert_eq!(manager.close(&session.id,false).unwrap_err(),"terminal-busy");
    session.write(b"\x03").unwrap();session.write(b"printf '\\111\\116\\124\\137\\117\\113\\n'\r").unwrap();output_until(&session,"INT_OK");
    session.write(b"exit 7\r").unwrap();let end=Instant::now()+Duration::from_secs(4);while session.metadata().exit_code.is_none()&&Instant::now()<end{std::thread::sleep(Duration::from_millis(20));}assert_eq!(session.metadata().exit_code,Some(7));manager.close(&session.id,true).unwrap();assert!(manager.get(&session.id).is_err());std::fs::remove_dir_all(root).unwrap();
}
#[test]fn terminal_output_has_bounded_history_and_monotonic_offsets(){
    let mut buffer=OutputBuffer::new(8);buffer.push(b"12345");buffer.push(b"67890");let first=buffer.read(0,64);assert!(first.truncated);assert_eq!(first.start,2);assert_eq!(first.end,10);assert_eq!(base64::engine::general_purpose::STANDARD.decode(first.data).unwrap(),b"34567890");let next=buffer.read(8,1);assert_eq!(next.start,8);assert_eq!(next.end,9);
}
#[test]fn closing_terminal_stops_its_foreground_process(){
    let manager=Terminals::default();let session=test_session(&manager,&std::env::temp_dir());session.write(b"sleep 30\r").unwrap();std::thread::sleep(Duration::from_millis(180));manager.close(&session.id,true).unwrap();assert!(session.metadata().exit_code.is_some());assert!(session.write(b"echo no\r").is_err());
}

#[test]fn powershell_executes_real_code_when_installed(){
    let Some(path)=shell_path("powershell")else{return;};
    let manager=Terminals::default();let mut command=CommandBuilder::new(path);command.args(["-NoLogo","-NoProfile","-NonInteractive","-Command","[Console]::WriteLine([string]::Concat('NATIVE_PS','_OK')); exit 9"]);
    let session=manager.spawn(None,std::env::temp_dir(),"powershell",command,false).unwrap();output_until(&session,"NATIVE_PS_OK");
    let end=Instant::now()+Duration::from_secs(4);while session.metadata().exit_code.is_none()&&Instant::now()<end{std::thread::sleep(Duration::from_millis(20));}assert_eq!(session.metadata().exit_code,Some(9));manager.close(&session.id,true).unwrap();
}

#[test]fn exited_shell_stops_its_remaining_background_jobs(){
    let manager=Terminals::default();let session=test_session(&manager,&std::env::temp_dir());
    session.write(b"nohup sleep 60 >/dev/null 2>&1 & printf '\\102\\107\\137\\120\\111\\104=%s\\n' $!; exit 0\r").unwrap();
    let output=output_until(&session,"BG_PID=");let start=output.find("BG_PID=").unwrap()+7;let pid=output[start..].chars().take_while(|c|c.is_ascii_digit()).collect::<String>().parse::<i32>().unwrap();
    let end=Instant::now()+Duration::from_secs(4);while session.metadata().exit_code.is_none()&&Instant::now()<end{std::thread::sleep(Duration::from_millis(20));}
    assert_eq!(session.metadata().exit_code,Some(0));
    let live=std::fs::read_to_string(format!("/proc/{pid}/stat")).is_ok_and(|stat|stat.split(") ").nth(1).is_some_and(|tail|!tail.starts_with('Z')));assert!(!live,"Background job must stop when shell exits");manager.close(&session.id,true).unwrap();
}

#[test]fn read_only_history_does_not_consume_protocol_response_watermark(){
    let manager=Terminals::default();let session=test_session(&manager,&std::env::temp_dir());session.output.lock().unwrap().push(b"one");
    let first=session.read(0).unwrap();assert_eq!(first.replay_end,0);let previous=first.end;
    session.output.lock().unwrap().push(b"\x1b[6n");let output=session.read_mode(previous,false).unwrap();assert_eq!(output.replay_end,previous);
    let interactive=session.read(0).unwrap();assert_eq!(interactive.replay_end,previous);let replay=session.read(0).unwrap();assert_eq!(replay.replay_end,interactive.end);manager.close(&session.id,true).unwrap();
}

#[test]fn shell_waits_for_actual_terminal_dimensions_before_first_prompt(){
    let manager=Terminals::default();let meta=manager.create(None,std::env::temp_dir(),"bash").unwrap();let session=manager.get(&meta.id).unwrap();
    std::thread::sleep(Duration::from_millis(100));assert_eq!(session.read(0).unwrap().end,0);assert!(!session.started.load(Ordering::Acquire));
    session.resize(123,19).unwrap();session.write(b"stty size; printf '\\107\\101\\124\\105\\137\\117\\113\\n'\r").unwrap();assert!(output_until(&session,"GATE_OK").contains("19 123"));manager.close(&session.id,true).unwrap();
}

#[test]
fn run_code_uses_real_python_terminal_in_exact_cwd_and_cleans_script(){
 let temp=std::env::temp_dir().join(format!("apex-run-test-{}",uuid::Uuid::new_v4()));std::fs::create_dir_all(&temp).unwrap();
 let manager=Terminals::default();let meta=manager.run_code(Some("project".into()),temp.clone(),"python","import os\nprint('CODE_RUN_' + 'OK')\nprint(os.getcwd())\nprint(\"$() ' \\\" chào\")").unwrap();let directory=manager.run_directory(&meta.id);assert!(directory.exists());let session=manager.get(&meta.id).unwrap();session.resize(100,24).unwrap();let output=output_until(&session,"CODE_RUN_OK");assert!(output.contains("CODE_RUN_OK"));assert_eq!(meta.project_id.as_deref(),Some("project"));manager.close(&meta.id,true).unwrap();assert_eq!(manager.run_file_count(),0);assert!(!directory.exists());std::fs::remove_dir_all(temp).unwrap();
}
#[test]
fn run_code_rejects_unsupported_empty_and_oversized_input_without_creating_a_terminal(){
 let manager=Terminals::default();assert!(manager.run_code(None,std::env::temp_dir(),"html","<p>x</p>").is_err());assert!(manager.run_code(None,std::env::temp_dir(),"python","  ").is_err());assert!(manager.run_code(None,std::env::temp_dir(),"python",&"x".repeat(crate::config::TERMINAL_CODE_BYTES+1)).is_err());assert!(manager.list().is_empty());
}
#[test]
fn run_code_routes_bash_powershell_and_javascript_to_real_runtimes(){
 for(language,code,marker,shell)in [("bash","printf 'BASH_RUN_OK\\n'","BASH_RUN_OK","bash"),("powershell","[Console]::WriteLine('PS_RUN_OK')","PS_RUN_OK","powershell"),("javascript","console.log('JS_RUN_OK')","JS_RUN_OK","bash")]{
  if language=="powershell"&&shell_path("powershell").is_none(){continue;}
  let manager=Terminals::default();let result=manager.run_code(None,std::env::temp_dir(),language,code);if language=="javascript"&&result.as_ref().is_err_and(|error|error=="Node.js is not installed."){continue;}
  let meta=result.unwrap();assert_eq!(meta.shell,shell);let session=manager.get(&meta.id).unwrap();session.resize(100,24).unwrap();output_until(&session,marker);manager.close(&meta.id,true).unwrap();
 }
}
#[test]
fn inline_run_exit_code_is_real_and_stopping_javascript_removes_project_script(){
 let temp=std::env::temp_dir().join(format!("apex-inline-{}",uuid::Uuid::new_v4()));std::fs::create_dir_all(&temp).unwrap();
 let manager=Terminals::default();let meta=manager.run_code(None,temp.clone(),"python","print('INLINE_REAL_EXIT'); raise SystemExit(7)").unwrap();let session=manager.get(&meta.id).unwrap();session.resize(100,24).unwrap();output_until(&session,"INLINE_REAL_EXIT");let until=Instant::now()+Duration::from_secs(4);while session.metadata().exit_code.is_none()&&Instant::now()<until{std::thread::sleep(Duration::from_millis(20));}assert_eq!(session.metadata().exit_code,Some(7));manager.close(&meta.id,true).unwrap();
 let result=manager.run_code(None,temp.clone(),"javascript","console.log('INLINE_JS_RUNNING'); setInterval(()=>{},1000)");if let Ok(meta)=result{let session=manager.get(&meta.id).unwrap();session.resize(100,24).unwrap();output_until(&session,"INLINE_JS_RUNNING");session.terminate();assert!(!std::fs::read_dir(&temp).unwrap().flatten().any(|entry|entry.file_name().to_string_lossy().starts_with(".apex-run-")));assert!(session.read(0).unwrap().end>0);manager.close(&meta.id,true).unwrap();}
 std::fs::remove_dir_all(temp).unwrap();
}
#[test]
fn javascript_project_relative_and_package_imports_work_in_cjs_and_esm(){
 if std::process::Command::new("node").arg("--version").output().is_err(){return;}
 for esm in [false,true]{
  let root=std::env::temp_dir().join(format!("apex import 'quote-{}",uuid::Uuid::new_v4()));let package=root.join("node_modules/fixture-package");std::fs::create_dir_all(&package).unwrap();
  std::fs::write(root.join("package.json"),if esm{r#"{"type":"module"}"#}else{r#"{"type":"commonjs"}"#}).unwrap();
  std::fs::write(root.join("local.js"),if esm{"export default 'REL_';"}else{"module.exports='REL_';"}).unwrap();std::fs::write(package.join("package.json"),if esm{r#"{"type":"module","exports":"./index.js"}"#}else{r#"{"main":"index.js"}"#}).unwrap();std::fs::write(package.join("index.js"),if esm{"export default 'PKG';"}else{"module.exports='PKG';"}).unwrap();
  let code=if esm{"import local from './local.js'; import pkg from 'fixture-package'; console.log(local+pkg);"}else{"console.log(require('./local.js')+require('fixture-package'));"};let manager=Terminals::default();let meta=manager.run_code(Some("project".into()),root.clone(),"javascript",code).unwrap();let session=manager.get(&meta.id).unwrap();session.resize(100,24).unwrap();output_until(&session,"REL_PKG");manager.close(&meta.id,true).unwrap();assert!(!std::fs::read_dir(&root).unwrap().flatten().any(|entry|entry.file_name().to_string_lossy().starts_with(".apex-run-")));std::fs::remove_dir_all(root).unwrap();
 }
}
#[test]
fn code_run_isolated_copy_cannot_write_the_project_or_read_neighbor_files(){
 let root=std::env::temp_dir().join(format!("apex-box-test-{}",uuid::Uuid::new_v4()));let source=root.join("project");std::fs::create_dir_all(&source).unwrap();std::fs::write(source.join("original.txt"),"HOST").unwrap();let secret=root.join("host-only.txt");std::fs::write(&secret,"PRIVATE").unwrap();
 let code=format!("import os\nfrom pathlib import Path\nassert os.getcwd() == '/workspace'\nassert not Path({:?}).exists()\nassert os.environ['HOME'] == '/home/sandbox'\nPath('original.txt').write_text('BOX')\nPath('generated.txt').write_text('inside')\nprint('ISOLATED_'+'OK')",secret.to_string_lossy());
 let manager=Terminals::default();let meta=manager.run_code(Some("project".into()),source.clone(),"python",&code).unwrap();let session=manager.get(&meta.id).unwrap();session.resize(100,24).unwrap();output_until(&session,"ISOLATED_OK");manager.close(&meta.id,true).unwrap();assert_eq!(std::fs::read_to_string(source.join("original.txt")).unwrap(),"HOST");assert!(!source.join("generated.txt").exists());std::fs::remove_dir_all(root).unwrap();
}
#[test]
fn sandbox_removes_workspace_on_exit_without_ui_and_each_run_starts_fresh(){
 let source=std::env::temp_dir().join(format!("apex-fresh-box-{}",uuid::Uuid::new_v4()));std::fs::create_dir_all(&source).unwrap();std::fs::write(source.join("original.txt"),"FIRST").unwrap();
 let manager=Terminals::default();let meta=manager.run_code(Some("project".into()),source.clone(),"python","from pathlib import Path\nPath('generated.txt').write_text('box only')\nPath('locked').mkdir()\nPath('locked/file').write_text('x')\nPath('locked').chmod(0)\nprint('BOX_FINISHED')").unwrap();let directory=manager.run_directory(&meta.id);let session=manager.get(&meta.id).unwrap();session.resize(100,24).unwrap();output_until(&session,"BOX_FINISHED");let until=Instant::now()+Duration::from_secs(4);while directory.exists()&&Instant::now()<until{std::thread::sleep(Duration::from_millis(20));}assert!(!directory.exists(),"box must be removed without waiting for UI close");assert!(session.read(0).unwrap().end>0);assert!(!source.join("generated.txt").exists());
 std::fs::write(source.join("original.txt"),"SECOND").unwrap();let second=manager.run_code(Some("project".into()),source.clone(),"python","from pathlib import Path\nassert not Path('generated.txt').exists()\nassert Path('original.txt').read_text() == 'SECOND'\nprint('FRESH_BOX_OK')").unwrap();let run=manager.get(&second.id).unwrap();run.resize(100,24).unwrap();output_until(&run,"FRESH_BOX_OK");manager.shutdown();std::fs::remove_dir_all(source).unwrap();
}
#[test]
fn sandbox_symlinks_environment_and_network_do_not_expose_host_data(){
 use std::os::unix::fs::symlink;
 let root=std::env::temp_dir().join(format!("apex-box-boundary-{}",uuid::Uuid::new_v4()));let source=root.join("project");std::fs::create_dir_all(&source).unwrap();std::fs::write(source.join("inside.txt"),"INSIDE").unwrap();std::fs::write(root.join("secret.txt"),"HOST_SECRET").unwrap();symlink("../secret.txt",source.join("outside-link")).unwrap();symlink(source.join("inside.txt"),source.join("inside-link")).unwrap();
 let listener=std::net::TcpListener::bind("127.0.0.1:0").unwrap();let port=listener.local_addr().unwrap().port();
 let code=format!("import os,socket\nfrom pathlib import Path\nassert Path('inside-link').read_text() == 'INSIDE'\nassert not Path('outside-link').exists()\nassert not Path('/var/run/docker.sock').exists()\nassert os.environ['HOME'] == '/home/sandbox'\nassert '/home/minhhieu' not in os.environ.get('PATH','')\ns=socket.socket();s.settimeout(1);assert s.connect_ex(('127.0.0.1',{port})) != 0\nprint('BOUNDARY_'+'OK')");let manager=Terminals::default();let meta=manager.run_code(Some("project".into()),source.clone(),"python",&code).unwrap();let run=manager.get(&meta.id).unwrap();run.resize(100,24).unwrap();output_until(&run,"BOUNDARY_OK");manager.shutdown();std::fs::remove_dir_all(root).unwrap();
}

#[test]
fn ssh_connection_uses_fixed_argument_positions_and_rejects_invalid_input() {
    let mut connection = super::SshConnection {
        name: String::new(),
        host: "2001:db8::1".into(),
        username: "deploy".into(),
        port: 2222,
    };
    assert_eq!(
        connection.args().unwrap(),
        ["-t", "-e", "none", "-o", "StrictHostKeyChecking=ask", "-l", "deploy", "-p", "2222", "--", "2001:db8::1"]
    );
    for invalid_host in ["-oProxyCommand=example", "name@host", "host name", "host;name", ""] {
        connection.host = invalid_host.into();
        assert!(connection.args().is_err());
    }
    connection.host = "server.example".into();
    connection.username = "-invalid".into();
    assert!(connection.args().is_err());
    connection.username = "deploy".into();
    connection.port = 0;
    assert!(connection.args().is_err());
}

#[test]
fn python_command_from_bash_runs_project_file_in_manual_and_agent_boxes() {
 let source=std::env::temp_dir().join(format!("apex-python-alias-{}",uuid::Uuid::new_v4()));std::fs::create_dir(&source).unwrap();
 let script="import sys\nprint('PYTHON_ALIAS_OK', ' '.join(sorted(sys.argv[1].split())))\n";
 std::fs::write(source.join("sort_words.py"),script).unwrap();
 for agent in [false,true] {
  let manager=Terminals::default();let command="python sort_words.py 'world hello'";
  let meta=if agent {manager.run_agent_code(Some(&source),&[],"bash",command)}else{manager.run_code(Some("project".into()),source.clone(),"bash",command)}.unwrap();
  let directory=manager.run_directory(&meta.id);let session=manager.get(&meta.id).unwrap();session.resize(100,24).unwrap();
  let output=output_until(&session,"PYTHON_ALIAS_OK hello world");assert!(output.contains("PYTHON_ALIAS_OK hello world"),"{output}");
  let until=Instant::now()+Duration::from_secs(4);while session.metadata().exit_code.is_none()&&Instant::now()<until{std::thread::sleep(Duration::from_millis(20));}
  assert_eq!(session.metadata().exit_code,Some(0));manager.close(&meta.id,true).unwrap();assert!(!directory.exists());
 }
 assert_eq!(std::fs::read_to_string(source.join("sort_words.py")).unwrap(),script);std::fs::remove_dir_all(source).unwrap();
}

#[test]
fn ssh_refusal_retains_server_and_output_and_reconnect_replaces_its_session() {
    if shell_path("ssh").is_none() {
        return;
    }
    let vacant_port = std::net::TcpListener::bind(("127.0.0.1", 0)).unwrap();
    let connection = SshConnection {
        name: "Loopback fixture".to_owned(),
        host: "127.0.0.1".to_owned(),
        username: "fixture".to_owned(),
        port: vacant_port.local_addr().unwrap().port(),
    };
    // Không gọi máy thật. Giải phóng cổng vừa cấp để kiểm tra lỗi kết nối nội bộ.
    drop(vacant_port);
    let terminals = Terminals::default();
    let home = std::env::temp_dir();
    let first = terminals.create_ssh(home.clone(), connection.clone(), false).unwrap();
    let active = terminals.get(&first.id).unwrap();
    assert_eq!(first.title, "Loopback fixture");
    assert_eq!(terminals.create_ssh(home.clone(), connection.clone(), false).unwrap().id, first.id);
    // Kết nối từ Chat phải chạy được trước khi có trình hiển thị PTY.
    active.start().unwrap();
    active.start().unwrap();
    output_until(&active, "127.0.0.1");
    let deadline = Instant::now() + Duration::from_secs(5);
    while active.metadata().exit_code.is_none() && Instant::now() < deadline {
        std::thread::sleep(Duration::from_millis(20));
    }
    assert_eq!(active.metadata().exit_code, Some(255));
    active.resize(100, 30).unwrap();
    let second = terminals.create_ssh(home, connection, false).unwrap();
    assert_ne!(first.id, second.id);
    assert!(terminals.get(&first.id).is_err());
    assert_eq!(terminals.list().len(), 1);
}

#[test]
fn ssh_new_tab_keeps_the_existing_session_and_gets_its_own_pty() {
    if shell_path("ssh").is_none() { return; }
    let server = SshConnection {
        name: "Fixture".to_owned(), host: "127.0.0.1".to_owned(),
        username: "fixture".to_owned(), port: 22,
    };
    let terminals = Terminals::default();
    let home = std::env::temp_dir();
    // Giữ hai tiến trình tại gate để kiểm tra vòng đời tab mà không kết nối mạng.
    let first = terminals.create_ssh(home.clone(), server.clone(), false).unwrap();
    let second = terminals.create_ssh(home, server.clone(), true).unwrap();
    assert_ne!(first.id, second.id);
    assert_ne!(terminals.get(&first.id).unwrap().pid, terminals.get(&second.id).unwrap().pid);
    assert_eq!(first.ssh.unwrap().tab_number, 1);
    assert_eq!(second.ssh.unwrap().tab_number, 2);
    terminals.close(&first.id, true).unwrap();
    assert_eq!(terminals.get(&second.id).unwrap().metadata().exit_code, None);
    assert!(terminals.background_ssh(Some(&[server])).unwrap().0);
    assert_eq!(terminals.background_ssh(Some(&[])).unwrap(), (false, vec![second.id.clone()]));
    terminals.close(&second.id, true).unwrap();
    assert!(!terminals.background_ssh(None).unwrap().0);
}

#[test]
fn ssh_password_dialog_routes_once_and_never_echoes_the_secret() {
    let terminals = Terminals::default();
    let mut command = CommandBuilder::new("/bin/sh");
    command.args(["-c", "stty -echo; printf 'fixture@localhost\\047s pass'; sleep 0.1; printf 'word: '; IFS= read -r value; stty echo; if [ \"$value\" = 'private-fixture' ]; then printf 'AUTH_OK\\n'; fi"]);
    let ssh = io::SshSession::new(
        SshConnection { name: "Fixture".into(), host: "localhost".into(), username: "fixture".into(), port: 22 },
        b"auth-marker".to_vec(), crate::services::ssh_folders::SshSocket::new().unwrap(), 1,
    );
    let session = terminals.spawn_session(None, std::env::temp_dir(), "ssh", command, false, Some(ssh)).unwrap();
    output_until(&session, "password:");
    let metadata = serde_json::to_value(session.metadata()).unwrap();
    let prompt = metadata["ssh"]["passwordPrompt"].as_u64().unwrap() as u32;
    assert!(session.respond_ssh_password(prompt + 1, Some("private-fixture".into())).is_err());
    session.respond_ssh_password(prompt, Some("private-fixture".into())).unwrap();
    assert!(session.respond_ssh_password(prompt, Some("private-fixture".into())).is_err());
    let output = output_until(&session, "AUTH_OK");
    assert!(!output.contains("private-fixture"));
}

impl Terminals {
    pub(crate) fn authenticated_fixture(&self, name: &str) -> std::sync::Arc<Session> {
        let mut command = CommandBuilder::new("/bin/sh");
        command.args(["-c", "printf apex-auth-fixture; exec sleep 30"]);
        let ssh = io::SshSession::new(
            SshConnection { name: name.into(), host: "localhost".into(), username: "fixture".into(), port: 22 },
            b"apex-auth-fixture".to_vec(), crate::services::ssh_folders::SshSocket::new().unwrap(), 1,
        );
        let session = self.spawn_session(None, std::env::temp_dir(), "ssh", command, false, Some(ssh)).unwrap();
        output_until(&session, "apex-auth-fixture");
        assert!(session.authenticated_ssh());
        session
    }
}
