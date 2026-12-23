// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Sao chép lịch sử độc lập; File bất biến giữ tham chiếu ===
import type {ChatSession,ChatAttachment} from '../../config/chat.config';
// === [TẦNG 9 - HÀM TIỆN ÍCH THUẦN TÚY]: ID mới do core cung cấp, không đọc/ghi store ===
export function cloneChatSession(source:ChatSession,id:string,newId:()=>string):ChatSession{
 const attachments=(items:ChatAttachment[])=>items.map(item=>({...item,id:newId(),files:[...item.files]}));
 return {...source,codeRuns:source.codeRuns?.map(run=>({...run})),id,revision:0,title:`Branch of ${source.title}`,titleMode:'custom',pinned:false,archived:false,attachments:attachments(source.attachments),messages:source.messages.map(message=>({...message,id:newId(),modelSteps:message.modelSteps?.map(step=>({...step})),activities:message.activities?.map(activity=>({...activity,preview:{...activity.preview}})),attachments:message.attachments?attachments(message.attachments):undefined}))};
}
