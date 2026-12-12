// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Adapter DOM dùng một clock cho mọi callback vẽ của renderer ===
import { DEFAULT_APPEARANCE } from '../config/appearance.config';
import type { FrameRate } from '../config/appearance.config';
import { createFrameScheduler } from '../core/utils/frameScheduler.util';
import { controlUiAnimations } from './uiAnimations.effect';
// === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Cài một lần trước React/xterm, không bị StrictMode cài lặp ===
let active:ReturnType<typeof start>|undefined;
let selected=DEFAULT_APPEARANCE.frameRate;
// === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Chỉ thay clock trong document của Apex Local ===
function start(){
  const originalRequest=window.requestAnimationFrame,originalCancel=window.cancelAnimationFrame;
  const clock=createFrameScheduler({request:originalRequest.bind(window),cancel:originalCancel.bind(window),report:error=>{window.setTimeout(()=>{throw error;},0);}},selected);
  const request=(callback:FrameRequestCallback)=>{if(typeof callback!=='function')throw new TypeError('Animation frame callback must be a function.');return clock.request(time=>callback.call(window,time));};
  const cancel=(id:number)=>clock.cancel(Number(id));
  window.requestAnimationFrame=request;window.cancelAnimationFrame=cancel;
  const animations=controlUiAnimations(request,cancel,selected);
  function setFrameRate(value:FrameRate){clock.setFrameRate(value);animations.setFrameRate(value);document.documentElement.dataset.frameRate=String(value);}
  function leave(event:PageTransitionEvent){if(!event.persisted)dispose();}
  function dispose(){animations.dispose(false);clock.dispose();window.removeEventListener('pagehide',leave);if(window.requestAnimationFrame===request)window.requestAnimationFrame=originalRequest;if(window.cancelAnimationFrame===cancel)window.cancelAnimationFrame=originalCancel;active=undefined;}
  window.addEventListener('pagehide',leave);setFrameRate(selected);
  return{setFrameRate,dispose,track:animations.track};
}
export function installUiFrameRate(){active??=start();}
export function applyUiFrameRate(value:FrameRate){selected=value;active?.setFrameRate(value);}

export function trackUiAnimation(animation:Animation){active?.track(animation);}
