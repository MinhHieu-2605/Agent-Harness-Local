// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Snapshot chung và hàng đợi lưu cấu hình local ===
import {loadModelCatalog,saveModelCatalog} from '../../api/models.api';
import {MODEL_STORAGE_KEY,EMPTY_MODEL_CATALOG} from '../../config/models.config';
import type {ModelCatalog} from '../../config/models.config';
import {persistStorageMutation} from '../services/sessionPersistence.service';
import {normalizeCatalog} from '../utils/models.util';
// === [TẦNG 3 - BỐI CẢNH HỆ THỐNG & STORE]: Không ghi đè thay đổi mới bằng bootstrap đến muộn ===
let state={catalog:EMPTY_MODEL_CATALOG,ready:false,saving:false,error:''},revision=0,request=0,users=0;
let cleanup:(()=>void)|undefined;
const listeners=new Set<()=>void>();
export const getModelCatalog=()=>state;
export function subscribeModelCatalog(fn:()=>void){listeners.add(fn);return()=>{listeners.delete(fn);};}
function publish(next:typeof state){state=next;for(const fn of listeners)fn();}
// === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Lưu thành công mới hiển thị thay đổi cho mọi thanh chat ===
// Tuần tự hóa thao tác lưu; lỗi không làm mất bản cấu hình trước đó.
export function updateModelCatalog(catalog:ModelCatalog){
 const value=normalizeCatalog(catalog),generation=++revision;publish({...state,saving:true,error:''});
 return persistStorageMutation('model-catalog',async()=>{
  await saveModelCatalog(value);
  const persisted=normalizeCatalog(await loadModelCatalog());
  if(generation===revision)publish({catalog:persisted,ready:true,saving:false,error:''});
 }).catch(()=>{if(generation===revision)publish({...state,saving:false,error:'Could not save model settings. Try again.'});throw Error('Could not save model settings. Try again.');});
}
// Đồng bộ các cửa sổ được tin cậy mà không đưa key vào sự kiện phát đi.
export function startModelCatalog(){
 if(users++===0){
  let stopped=false;
  const load=async()=>{const current=++request,start=revision;try{const value=await loadModelCatalog();if(!stopped&&current===request&&start===revision&&!state.saving)publish({catalog:normalizeCatalog(value),ready:true,saving:false,error:''});}catch{if(!stopped&&current===request)publish({...state,ready:true,error:'Could not load model settings.'});}};
  void load();const stop=window.desktop?.onPreferencesChanged?.(()=>void load());
  const storage=(event:StorageEvent)=>{if(event.key===MODEL_STORAGE_KEY)void load();};window.addEventListener('storage',storage);
  cleanup=()=>{stopped=true;stop?.();window.removeEventListener('storage',storage);};
 }
 return()=>{if(--users===0){cleanup?.();cleanup=undefined;}};
}
