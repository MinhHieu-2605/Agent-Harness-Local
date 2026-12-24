// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Trạng thái thinking thực và thời gian do Rust đo ===
import { ChatActivityDetails } from './ChatActivityDetails';
import {useEffect,useState} from 'react';
import {THINKING_CLOCK_INTERVAL_MS} from '../../config/chatMarkdown.config';
import {useTranslation} from '../../effects/useTranslation.effect';
import {Icon} from '../ui/Icon';
interface Props {step?:number;content:string;durationMs?:number;active?:boolean;}
export function ChatThinking({step,content,durationMs,active=false}:Props){
 const t=useTranslation(),[elapsed,setElapsed]=useState(durationMs??0);
 const safe=typeof durationMs==='number'&&Number.isFinite(durationMs)&&durationMs>=0?durationMs:undefined;
 const duration=active&&safe!==undefined?Math.max(safe,elapsed):safe;
 const seconds=duration===undefined?null:Math.floor(duration/1000);
 const time=seconds===null?null:seconds<60?`${seconds} s`:`${Math.floor(seconds/60)} min ${seconds%60} s`;
 // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Chỉ chạy đồng hồ khi đang nhận thinking; dừng khi text đầu tiên tới hoặc rời phiên ===
 useEffect(()=>{if(!active||safe===undefined)return;const start=performance.now();setElapsed(safe);const tick=setInterval(()=>setElapsed(safe+performance.now()-start),THINKING_CLOCK_INTERVAL_MS);return()=>clearInterval(tick);},[active,safe]);
 // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Dòng trạng thái thay vì hộp lớn; nội dung mở rộng nằm trong nhánh con ===
 return <ChatActivityDetails className={`chat-thinking${active?' is-thinking':''}`}>
  <summary><Icon name="sparkles"/>{step!==undefined&&<span className="chat-model-step-label">{t('Step')} {step}</span>}<span>{t(active?'Thinking…':'Thinking')}</span>{time&&<time className="chat-thinking-time" dateTime={`PT${seconds}S`} aria-label={t('Thinking time')}>{time}</time>}<Icon name="chevron" className="chat-thinking-chevron"/></summary>
  <pre className="chat-thinking-body agent-activity-source" tabIndex={0}><code>{content}</code></pre>
 </ChatActivityDetails>;
}
