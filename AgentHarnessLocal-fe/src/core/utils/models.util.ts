// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Chuẩn hóa dữ liệu; không gọi mạng hoặc sinh model mẫu ===
import { modelHttpError } from './modelHttpError.util';
import {MODEL_PROBE_ERRORS,MODEL_PROBE_FALLBACK_ERROR,API_KEY_LIMIT,API_URL_LIMIT,MAX_CONFIGURED_MODELS,MAX_MODEL_CONNECTIONS,MODEL_FIELD_LIMIT} from '../../config/models.config';
import type {ConfiguredModel,ModelCatalog,ModelConnection} from '../../config/models.config';
// === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Kiểm tra endpoint cùng máy, LAN hoặc tên miền bằng cùng quy tắc ===
// Endpoint chỉ nhận HTTP(S), thông tin xác thực nằm ở trường riêng.
export function connectionError(value:Omit<ModelConnection,'id'>):string {
 if(!value.name.trim())return 'Enter a connection name.';
 if(!value.protocol.trim())return 'Enter an API format.';
 try {const url=new URL(value.baseUrl.trim());if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.search||url.hash)throw Error();}catch{return 'Enter an HTTP or HTTPS base URL without credentials, query or fragment.';}
 if(value.auth!=='none'&&!value.apiKey.trim())return 'Enter an API key or token.';
 return '';
}
// Loại dữ liệu cũ không hợp lệ và model mất kết nối; không thay đổi key đã nhập.
export function normalizeCatalog(value:unknown):ModelCatalog {
 const raw=(value&&typeof value==='object'?value:{}) as Partial<ModelCatalog>,seen=new Set<string>();
 const connections:ModelConnection[]=[];
 for(const c of Array.isArray(raw.connections)?raw.connections.slice(0,MAX_MODEL_CONNECTIONS):[]){
  if(!c||typeof c.id!=='string'||!c.id||seen.has(c.id)||typeof c.name!=='string'||typeof c.baseUrl!=='string'||typeof c.apiKey!=='string'||(typeof c.protocol!=='string'||!c.protocol.trim())||!['none','bearer','api-key'].includes(c.auth)||!['self-hosted','cloud'].includes(c.location))continue;
  const entry={...c,protocol:c.protocol.trim().slice(0,MODEL_FIELD_LIMIT),name:c.name.trim().slice(0,MODEL_FIELD_LIMIT),baseUrl:c.baseUrl.trim().replace(/\/+$/,'').slice(0,API_URL_LIMIT),apiKey:c.apiKey.slice(0,API_KEY_LIMIT)};
  if(connectionError(entry))continue;seen.add(c.id);connections.push(entry);
 }
 const ids=new Set<string>(),models:ConfiguredModel[]=[];
 for(const m of Array.isArray(raw.models)?raw.models.slice(0,MAX_CONFIGURED_MODELS):[]){
  if(!m||typeof m.id!=='string'||!m.id||ids.has(m.id)||!seen.has(m.connectionId)||typeof m.modelId!=='string'||!m.modelId.trim()||typeof m.name!=='string'||!m.name.trim()||models.some(v=>v.connectionId===m.connectionId&&v.modelId===m.modelId.trim()))continue;
  ids.add(m.id);models.push({id:m.id,connectionId:m.connectionId,modelId:m.modelId.trim().slice(0,MODEL_FIELD_LIMIT),name:m.name.trim().slice(0,MODEL_FIELD_LIMIT),thinking:m.thinking===true});
 }
 return {connections,models,defaultModelId:models.find(m=>m.id===raw.defaultModelId)?.id??models[0]?.id??null};
}
// Xóa server đồng thời loại model phụ thuộc và chọn lại mặc định hợp lệ.
export function removeConnection(catalog:ModelCatalog,id:string){return normalizeCatalog({...catalog,connections:catalog.connections.filter(c=>c.id!==id),models:catalog.models.filter(m=>m.connectionId!==id)});}
// Chỉ cung cấp thông tin model cho thanh chat, không truyền API key vào props.
export function chatModels(catalog:ModelCatalog){return catalog.models.map(m=>({id:m.id,name:`${m.name} · ${catalog.connections.find(c=>c.id===m.connectionId)?.name??''}`,thinking:m.thinking}));}

// Không hiển thị chuỗi lỗi tùy ý từ transport/server vì có thể chứa URL hoặc key.
export function modelProbeError(error:unknown){const code=error&&typeof error==='object'&&'code' in error&&typeof error.code==='string'?error.code:'';return modelHttpError(error, Object.hasOwn(MODEL_PROBE_ERRORS,code)?MODEL_PROBE_ERRORS[code]:MODEL_PROBE_FALLBACK_ERROR);}
