// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Motion chỉ giữ vòng đời hiệu ứng DOM ===
import { waitUiAnimation } from './uiAnimationCompletion.effect';
import type { UiMotion } from '../config/appearance.config';
import type { MotionKind,MotionPhase } from '../config/motion.config';
import { MOTION_OVERLAY_SELECTOR,MOTION_X_DIRECTIONS,MOTION_EXIT_SAFETY_MS } from '../config/motion.config';
import { resolveMotion,motionFrames,motionDuration } from '../core/utils/motion.util';
import { trackUiAnimation } from './uiFrameRate.effect';
// === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Animation đã kết thúc không giữ listener/DOM sống ===
let mode:UiMotion='full',installed=false;
const active=new Set<Animation>(),elements=new WeakMap<HTMLElement,Animation>(),interrupted=new WeakMap<HTMLElement,Keyframe>();
interface ClosingOverlay {timer:ReturnType<typeof setTimeout>;frame:number|null;}
const closing=new Map<HTMLElement,ClosingOverlay>();
// === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Một bộ keyframe/token cho mọi panel, dialog và route ===
export function cancelUiMotion(element:HTMLElement|null,preserve=true){if(!element)return;if(!preserve)interrupted.delete(element);const animation=elements.get(element);if(!animation)return;if(preserve&&(animation.playState==='running'||animation.playState==='paused')){const css=getComputedStyle(element);interrupted.set(element,{opacity:css.opacity,transform:css.transform,height:css.height});}animation.cancel();delete element.dataset.uiMotionRunning;elements.delete(element);active.delete(animation);}
export function animateUiMotion(element:HTMLElement,kind:MotionKind,phase:MotionPhase){
  cancelUiMotion(element);
  const css=getComputedStyle(element),duration=motionDuration(css.getPropertyValue('--motion-surface-duration'));
  const distance=parseFloat(css.getPropertyValue('--motion-surface-distance')),scale=css.getPropertyValue('--motion-surface-scale').trim();
  const shift=kind==='left'||kind==='right'?`translateX(${distance*MOTION_X_DIRECTIONS[kind]}px)`:`translateY(${distance}px)${kind==='dialog'?` scale(${scale})`:''}`;
  const frames=motionFrames(mode,phase,shift);
  if(mode==='full'&&kind==='bottom'&&element.matches('.terminal-panel:not(.is-maximized):not(.is-standalone)')&&frames.length){const size=`${element.offsetHeight}px`;frames[0].height=phase==='enter'?'0px':size;frames[1].height=phase==='enter'?size:'0px';}
  const previous=interrupted.get(element);interrupted.delete(element);if(previous&&frames.length){const {height,...visual}=previous;frames[0]={...frames[0],...visual,...(kind==='bottom'&&frames[0].height!==undefined?{height}:{})};}
  if(!frames.length||!duration)return Promise.resolve();
  element.dataset.uiMotionRunning='true';
  const animation=element.animate(frames,{duration,easing:css.getPropertyValue('--motion-surface-easing').trim(),fill:'both'});elements.set(element,animation);active.add(animation);trackUiAnimation(animation);
  return waitUiAnimation(animation).then(()=>{active.delete(animation);if(elements.get(element)!==animation)return;delete element.dataset.uiMotionRunning;if(phase==='enter'){animation.cancel();elements.delete(element);}});
}
function overlayCount(){document.documentElement.dataset.uiMotionOverlays=String(closing.size);}
function clearClosing(element:HTMLElement){const item=closing.get(element);if(item){clearTimeout(item.timer);if(item.frame!==null)cancelAnimationFrame(item.frame);}closing.delete(element);overlayCount();}
function applyUiMotion(value:UiMotion){
  const next=resolveMotion(value,window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  if(mode!==next){for(const animation of active){try{animation.finish();}catch{animation.cancel();}}if(next==='off')for(const element of closing.keys())clearClosing(element);}
  mode=next;document.documentElement.dataset.motion=mode;
}
// === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Theo dõi popover thoát để native browser không che hiệu ứng ===
export function installUiMotion(){
  if(installed)return;installed=true;
  const system=window.matchMedia('(prefers-reduced-motion: reduce)');let requested:UiMotion='full';
  const update=()=>applyUiMotion(requested);
  const change=(event:Event)=>{requested=(event as CustomEvent<UiMotion>).detail;update();};
  const toggle=(event:Event)=>{const element=event.target;if(!(element instanceof HTMLElement)||!element.matches(MOTION_OVERLAY_SELECTOR))return;clearClosing(element);if((event as ToggleEvent).newState==='closed'&&mode!=='off'&&CSS.supports('transition-behavior','allow-discrete')){const duration=motionDuration(getComputedStyle(element).getPropertyValue('--motion-surface-duration'));const item:ClosingOverlay={timer:setTimeout(()=>{if(closing.get(element)===item)clearClosing(element);},duration+MOTION_EXIT_SAFETY_MS),frame:null};closing.set(element,item);overlayCount();
      item.frame=requestAnimationFrame(()=>{item.frame=null;if(closing.get(element)!==item)return;const transitions=element.getAnimations();void Promise.allSettled(transitions.map(waitUiAnimation)).then(()=>{if(closing.get(element)===item)clearClosing(element);});});}};
  const leave=(event:PageTransitionEvent)=>{if(event.persisted)return;active.clear();for(const element of closing.keys())clearClosing(element);system.removeEventListener('change',update);document.removeEventListener('beforetoggle',toggle,true);window.removeEventListener('ui:motion-preference',change);window.removeEventListener('pagehide',leave);installed=false;};
  system.addEventListener('change',update);document.addEventListener('beforetoggle',toggle,true);window.addEventListener('ui:motion-preference',change);window.addEventListener('pagehide',leave);update();
}
export function setUiMotionPreference(value:UiMotion){if(!installed)installUiMotion();window.dispatchEvent(new CustomEvent<UiMotion>('ui:motion-preference',{detail:value}));}
