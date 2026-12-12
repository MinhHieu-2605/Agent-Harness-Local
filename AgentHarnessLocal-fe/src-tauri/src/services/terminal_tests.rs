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
