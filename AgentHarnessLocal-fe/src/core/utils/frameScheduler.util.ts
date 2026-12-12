// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Bộ đếm/cấu hình, không đọc DOM ===
import { FRAME_REQUEST_ID_START,FRAME_TIME_EPSILON_MS } from '../../config/appearance.config';
import type { FrameRate } from '../../config/appearance.config';
// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Native clock do effects truyền vào ===
interface FramePlatform {request:(callback:(time:number)=>void)=>number;cancel:(id:number)=>void;report:(error:unknown)=>void;}
export function createFrameScheduler(platform:FramePlatform,initialRate:FrameRate) {
  const pending=new Map<number,(time:number)=>void>();
  let nextId=FRAME_REQUEST_ID_START,nativeId:number|null=null,rate=initialRate,nextDue=0,lastTime:number|null=null,disposed=false;
  // === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Không chạy vòng lặp khi không có yêu cầu vẽ ===
  function schedule(){if(!disposed&&pending.size&&nativeId===null)nativeId=platform.request(tick);}
  function tick(time:number){
    nativeId=null;if(disposed)return;
    if(time+FRAME_TIME_EPSILON_MS>=nextDue){
      const interval=1000/rate;lastTime=time;nextDue=nextDue===0?time+interval:nextDue+(Math.floor(Math.max(0,time-nextDue)/interval)+1)*interval;
      for(const [id,callback] of [...pending]){if(!pending.delete(id))continue;try{callback(time);}catch(error){platform.report(error);}}
    }schedule();
  }
  function request(callback:(time:number)=>void){const id=nextId++;if(!disposed){pending.set(id,callback);schedule();}return id;}
  function cancel(id:number){if(!pending.delete(id)){platform.cancel(id);return;}if(!pending.size&&nativeId!==null){platform.cancel(nativeId);nativeId=null;}}
  function setFrameRate(value:FrameRate){if(rate===value)return;rate=value;nextDue=lastTime===null?0:lastTime+1000/rate;schedule();}
  function dispose(){disposed=true;if(nativeId!==null)platform.cancel(nativeId);nativeId=null;pending.clear();}
  return {request,cancel,setFrameRate,dispose};
}
