// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Code thu gọn được, Run chỉ gọi callback để tạo kết quả riêng dưới khối ===
import {useEffect,useMemo,useRef,useState} from 'react';
import type {CodeRunHandle} from '../../config/codeRun.config';
import {CHAT_CODE_NAMES,CHAT_RUN_LANGUAGES} from '../../config/chatMarkdown.config';
import {highlightCode} from '../../core/utils/highlightCode.util';
import {useTranslation} from '../../effects/useTranslation.effect';
import {CodeTokenNode} from './CodeTokenNode';
import {InlineCodeResult} from './InlineCodeResult';
import {Icon} from '../ui/Icon';
interface Props {runDisabledReason?:string;onRun?:(code:string,language:string)=>Promise<CodeRunHandle>;code:string;language:string;onCopy?:(text:string)=>Promise<void>;}
export function ChatCodeBlock({code,language,onCopy,onRun,runDisabledReason}:Props){
 const t=useTranslation(),alive=useRef(true),[copied,setCopied]=useState<string|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(false),[running,setRunning]=useState(false),[executing,setExecuting]=useState(false),[runError,setRunError]=useState(''),[result,setResult]=useState<CodeRunHandle|null>(null),[open,setOpen]=useState(true);
 const supported=CHAT_RUN_LANGUAGES.some(item=>item===language);
 const runnable=supported&&!!onRun&&!runDisabledReason&&!!code.trim();
 const runHint=running?'Preparing a new box…':executing?'Code is running.':!supported?'Run supports Python, Bash, PowerShell and JavaScript.':runDisabledReason??(!onRun?'Open the Linux app to run code.':!code.trim()?'Code block is empty.':'Run code');
 const tokens=useMemo(()=>highlightCode(code,language),[code,language]);
 const isCopied=copied===code,label=CHAT_CODE_NAMES[language]??language;
 // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Run hoàn tất sau unmount phải đóng handle vừa tạo ===
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 async function copy(){if(!onCopy||busy)return;setBusy(true);setError(false);try{await onCopy(code);if(alive.current)setCopied(code);}catch{if(alive.current)setError(true);}finally{if(alive.current)setBusy(false);}}
 async function run(){if(!runnable||running||executing||!onRun)return;setRunning(true);setRunError('');const previous=result;setResult(null);try{if(previous)await previous.close();const next=await onRun(code,language);if(alive.current){setExecuting(true);setResult(next);}else await next.close();}catch(error){if(alive.current)setRunError(error instanceof Error?error.message:String(error));}finally{if(alive.current)setRunning(false);}}
 // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Thu code không ẩn kết quả; mỗi khung có mũi tên riêng ===
 return <div className="chat-code-group"><details className="chat-code-block" aria-label={label} open={open} onToggle={event=>setOpen(event.currentTarget.open)}>
  <summary><span>{t(label)}</span><div className="chat-code-actions"><button type="button" className="ui-icon-button" aria-label={t('Run code')} data-tooltip={t(runHint)} disabled={!runnable||running||executing} onClick={event=>{event.preventDefault();event.stopPropagation();void run();}}><Icon name={running?'history':'play'}/></button>{onCopy&&<button type="button" className="ui-icon-button" aria-label={t(isCopied?'Copied':'Copy code')} data-tooltip={t(isCopied?'Copied':'Copy code')} disabled={busy} onClick={event=>{event.preventDefault();event.stopPropagation();void copy();}}><Icon name={isCopied?'check':'copy'}/></button>}<Icon name="chevron" className="chat-code-chevron"/></div></summary>
  <pre className="code-source" tabIndex={0}><code>{tokens.map((token,index)=><CodeTokenNode key={index} token={token}/>)}</code></pre>
  {error&&<p className="ui-field-error" role="alert">{t('Could not copy code.')}</p>}
 </details>{running&&<p className="chat-code-preparing" role="status"><span className="chat-request-activity" aria-hidden="true"><i/><i/><i/></span><span>{t('Preparing a new box…')}</span></p>}{runError&&<p className="ui-field-error" role="alert">{t(runError)}</p>}{result&&<InlineCodeResult key={result.meta.id} run={result} label={t(label)} onCopyText={onCopy} onExit={()=>setExecuting(false)}/>}</div>;
}
