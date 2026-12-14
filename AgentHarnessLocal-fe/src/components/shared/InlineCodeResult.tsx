// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Kết quả PTY riêng dưới code; IO chỉ qua handle do core cấp ===
import {useCallback,useEffect,useRef,useState} from 'react';
import type {CodeRunHandle} from '../../config/codeRun.config';
import {TERMINAL_POLL_MS} from '../../config/terminal.config';
import {attachCodeRun} from '../../effects/codeRunLifetime.effect';
import {useTerminalEmulator} from '../../effects/useTerminalEmulator.effect';
import {useTranslation} from '../../effects/useTranslation.effect';
import {Icon} from '../ui/Icon';
interface Props {run:CodeRunHandle;label:string;onExit:()=>void;onCopyText?:(text:string)=>Promise<void>;}
const NO_INPUT=async()=>'';
export function InlineCodeResult({run,label,onExit,onCopyText}:Props){
 const t=useTranslation(),[open,setOpen]=useState(true),[exit,setExit]=useState<number|null>(null),[stopped,setStopped]=useState(false),[error,setError]=useState('');
 const lifetime=useRef({version:0,active:false}),alive=useRef(true),finished=useRef(false),exitCallback=useRef(onExit);exitCallback.current=onExit;
 const finish=useCallback((code:number|null)=>{if(code!==null&&alive.current&&!finished.current){finished.current=true;setExit(code);exitCallback.current();}},[]);
 const report=useCallback((error:unknown)=>{if(alive.current)setError(error instanceof Error?error.message:String(error));},[]);
 const read=useCallback(async(id:string,cursor:number)=>{const chunk=await run.read(id,cursor);finish(chunk.exitCode);return chunk;},[run,finish]);
 const copy=useCallback(async(text:string)=>{if(onCopyText)await onCopyText(text);},[onCopyText]);
 const ref=useTerminalEmulator({id:run.meta.id,visible:open,readOnly:true,contentHeight:true,trimmedMessage:t('Earlier output was trimmed.'),exitedMessage:t('Process exited'),read,write:run.write,resize:run.resize,readClipboard:NO_INPUT,writeClipboard:copy,onError:report});
 // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Thu gọn vẫn chạy; rời đoạn mã/đóng chat dọn tiến trình riêng ===
 useEffect(()=>{alive.current=true;const release=attachCodeRun(lifetime.current,run.close);return()=>{alive.current=false;release();};},[run]);
 useEffect(()=>{if(open)return;let active=true,timer:ReturnType<typeof setTimeout>|undefined;const poll=async()=>{try{const meta=await run.status();if(!active)return;finish(meta.exitCode);if(meta.exitCode===null)timer=setTimeout(()=>{void poll();},TERMINAL_POLL_MS);}catch(error){if(active)report(error);}};void poll();return()=>{active=false;clearTimeout(timer);};},[run,open,exit,finish,report]);

 async function stop(){try{await run.stop();if(alive.current){setStopped(true);finish((await run.status()).exitCode);}}catch(error){report(error);}}
 // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Khung kết quả tách khỏi code, header/foot chứa trạng thái thật ===
 return <details className="chat-code-result ui-result-branch" open={open} onToggle={event=>setOpen(event.currentTarget.open)}>
  <summary><Icon name="terminal"/><span>{t('Box')} · {label}</span>{exit===null&&<button className="ui-icon-button ui-text-warning" type="button" aria-label={t('Stop code')} data-tooltip={t('Stop code')} onClick={event=>{event.preventDefault();event.stopPropagation();void stop();}}><Icon name="stop"/></button>}<Icon name="chevron" className="chat-code-chevron"/></summary>
  <div ref={ref} className="terminal-surface is-output chat-code-output" role="region" aria-label={t('Code output')}/>
  {error&&<pre className="agent-activity-source ui-field-error" role="alert" tabIndex={0}>{error}</pre>}
  <footer className={exit!==null&&exit!==0&&!stopped?'is-error':''}><Icon name={exit===null?'history':exit===0?'check':stopped?'stop':'warning'}/><span>{t(stopped?'Stopped':exit===null?'Running…':exit===0?'Succeeded':'Process exited')}{exit!==null&&exit!==0?` · ${exit}`:''}</span></footer>
 </details>;
}
