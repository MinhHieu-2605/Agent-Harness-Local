// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Điều phối lựa chọn model qua callback phiên, không gọi mạng ===
import type {ChatModel,ChatSession} from '../../config/chat.config';
// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Hook cung cấp snapshot và hàm cập nhật theo ID ===
interface Context {sessions:readonly ChatSession[];models:readonly ChatModel[];defaultModelId:string|null;activeId:()=>string|null;createSession:()=>string;updateSession:(id:string,change:(session:ChatSession)=>ChatSession)=>void;}
// === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Chọn model độc lập từng phiên, kiểm tra khả năng trước khi bật Thinking ===
// Trả thao tác được gắn với snapshot hiện tại; callback ID bảo vệ chat tách riêng.
export function createChatModelActions({sessions,models,defaultModelId,activeId,createSession,updateSession}:Context){
 function modelFor(session:ChatSession|undefined){return models.find(m=>m.id===session?.modelId)??models.find(m=>m.id===defaultModelId);}
 // Chỉ chấp nhận ID đã cấu hình, tắt Thinking nếu model mới không hỗ trợ.
 function setModel(modelId:string,targetId:string|null=activeId()){
  const model=models.find(m=>m.id===modelId);if(!model)return;
  const id=targetId??createSession();updateSession(id,session=>({...session,modelId,thinking:!!(model.thinking&&session.thinking)}));
 }
 // Lưu Thinking cùng model hiệu lực để lần mở lại không dựa vào mặc định mới.
 function setThinking(thinking:boolean,targetId:string|null){
  const model=modelFor(sessions.find(s=>s.id===targetId));if(!model?.thinking)return;
  const id=targetId??createSession();updateSession(id,session=>({...session,modelId:model.id,thinking}));
 }

 return {setModel,setThinking};
}
