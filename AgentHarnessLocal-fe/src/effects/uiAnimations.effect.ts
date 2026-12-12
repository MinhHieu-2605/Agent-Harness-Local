// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Chỉ điều khiển animation của document giao diện hiện tại ===
import { waitUiAnimation } from './uiAnimationCompletion.effect';
import type { FrameRate } from '../config/appearance.config';
// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: frameRate là tính năng WebKit, fallback giữ thời lượng gốc ===
type RatedAnimation=Animation&{frameRate?:number|string};
interface Entry {native:boolean;original:number|string|undefined;time:number;anchor:number;}
export function controlUiAnimations(request:(callback:FrameRequestCallback)=>number,cancel:(id:number)=>void,initialRate:FrameRate){
  const owned=new Map<RatedAnimation,Entry>();
  let rate=initialRate,scanId:number|null=null,tickId:number|null=null,disposed=false;
  // === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Native frameRate không đổi easing hoặc playbackRate ===
  function release(animation:RatedAnimation,entry:Entry){try{if(entry.native&&animation.playState!=='idle'&&animation.playState!=='finished')animation.frameRate=entry.original;else if(animation.playState==='paused')animation.play();}catch{/* Animation bị tháo cùng DOM không cần khởi động lại. */}}
  function scan(){
    scanId=null;if(disposed)return;
    const animations=new Set(document.getAnimations() as RatedAnimation[]),now=performance.now();
    for(const [animation,entry] of owned)if(!animations.has(animation)||animation.playState==='idle'||animation.playState==='finished'){owned.delete(animation);release(animation,entry);}
    for(const animation of animations){
      if(animation.playState!=='running'||owned.has(animation))continue;
      if('frameRate' in animation){const original=animation.frameRate;animation.frameRate=rate;owned.set(animation,{native:true,original,time:0,anchor:0});}
      else if(((typeof CSSAnimation!=='undefined'&&animation instanceof CSSAnimation)||(typeof CSSTransition!=='undefined'&&animation instanceof CSSTransition))&&typeof animation.currentTime==='number'){const time=animation.currentTime;animation.pause();owned.set(animation,{native:false,original:undefined,time,anchor:now});}
    }
    scheduleFallback();
  }
  function scheduleScan(){if(!disposed&&scanId===null)scanId=request(scan);}
  function scheduleFallback(){if(!disposed&&tickId===null&&[...owned.values()].some(entry=>!entry.native))tickId=request(tick);}
  function tick(now:number){
    tickId=null;if(disposed)return;
    for(const [animation,entry] of owned){
      if(entry.native)continue;
      if(animation.playState==='idle'||animation.playState==='finished'){owned.delete(animation);continue;}
      const time=entry.time+(now-entry.anchor)*animation.playbackRate,end=Number(animation.effect?.getComputedTiming().endTime??Infinity);
      if(Number.isFinite(end)&&time>=end){animation.finish();owned.delete(animation);}else animation.currentTime=Math.max(0,time);
    }scheduleFallback();
  }
  function forget(animation:RatedAnimation){const entry=owned.get(animation);if(entry){owned.delete(animation);release(animation,entry);}}
  function track(animation:RatedAnimation){
    if(owned.has(animation)||disposed)return;

    if('frameRate' in animation){const original=animation.frameRate;animation.frameRate=rate;owned.set(animation,{native:true,original,time:0,anchor:0});}
    else{const time=typeof animation.currentTime==='number'?animation.currentTime:0;animation.pause();animation.currentTime=time;owned.set(animation,{native:false,original:undefined,time,anchor:performance.now()});scheduleFallback();}
    void waitUiAnimation(animation).then(()=>forget(animation));
  }
  // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Không polling document liên tục; mọi listener có cleanup ===
  const events=['animationstart','animationend','animationcancel','transitionrun','transitionend','transitioncancel'] as const;
  const observer=new MutationObserver(scheduleScan);observer.observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['class','style','hidden']});
  for(const event of events)document.addEventListener(event,scheduleScan,true);scan();
  function setFrameRate(value:FrameRate){rate=value;for(const [animation,entry] of owned)if(entry.native)animation.frameRate=rate;scheduleScan();}
  function dispose(restore=true){disposed=true;observer.disconnect();for(const event of events)document.removeEventListener(event,scheduleScan,true);if(scanId!==null)cancel(scanId);if(tickId!==null)cancel(tickId);if(restore)for(const [animation,entry] of owned)release(animation,entry);owned.clear();}
  return{setFrameRate,dispose,track};
}
