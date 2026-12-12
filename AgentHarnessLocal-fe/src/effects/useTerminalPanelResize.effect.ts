// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Kéo panel bằng DOM, không thay đổi phiên PTY ===
import { cancelUiMotion } from './uiMotion.effect';
import { createUiPaint } from './uiPaint.effect';
import { useLayoutEffect,useRef } from 'react';
import { TERMINAL_RESIZE_STEP } from '../config/terminal.config';
import { fitTerminalHeight } from '../core/utils/terminal.util';
export function useTerminalPanelResize(open:boolean,maximized:boolean) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Chiều cao ưa thích không mất khi ẩn panel ===
  const panelRef=useRef<HTMLElement>(null),handleRef=useRef<HTMLDivElement>(null),preferred=useRef<number|null>(null);
  // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Chuột, bàn phím và kích thước workspace cùng một giới hạn ===
  useLayoutEffect(()=>{
    const panel=panelRef.current,handle=handleRef.current,parent=panel?.parentElement;if(!panel||!handle||!parent||!open||maximized)return;
    const css=getComputedStyle(panel),minimum=parseFloat(css.getPropertyValue('--size-terminal-min')),content=parseFloat(css.getPropertyValue('--size-terminal-content-min'));preferred.current??=parseFloat(css.getPropertyValue('--size-terminal-panel'));
    let drag:{id:number;y:number;height:number}|null=null;
    const apply=()=>{const height=fitTerminalHeight(preferred.current!,parent.clientHeight,minimum,content);panel.style.height=`${height}px`;handle.setAttribute('aria-valuenow',String(Math.round(height)));handle.setAttribute('aria-valuemin',String(minimum));handle.setAttribute('aria-valuemax',String(Math.max(minimum,parent.clientHeight-content)));};
    const painting=createUiPaint(apply);
    const stop=()=>{painting.flush();const old=drag;drag=null;parent.classList.remove('is-resizing-terminal');if(old&&handle.hasPointerCapture(old.id))handle.releasePointerCapture(old.id);};
    const interrupt=()=>{const height=panel.getBoundingClientRect().height;cancelUiMotion(panel,false);preferred.current=height;panel.style.height=`${height}px`;return height;};
    const begin=(event:PointerEvent)=>{if(event.button!==0||!event.isPrimary)return;event.preventDefault();const height=interrupt();drag={id:event.pointerId,y:event.clientY,height};handle.setPointerCapture(event.pointerId);parent.classList.add('is-resizing-terminal');};
    const move=(event:PointerEvent)=>{if(drag?.id!==event.pointerId)return;preferred.current=Math.max(minimum,Math.min(parent.clientHeight-content,drag.height+drag.y-event.clientY));painting.request();};
    const end=(event:PointerEvent)=>{if(drag?.id===event.pointerId)stop();};
    const key=(event:KeyboardEvent)=>{if(!['ArrowUp','ArrowDown'].includes(event.key))return;event.preventDefault();preferred.current=interrupt()+(event.key==='ArrowUp'?TERMINAL_RESIZE_STEP:-TERMINAL_RESIZE_STEP);apply();};
    const observer=new ResizeObserver(apply);observer.observe(parent);apply();handle.addEventListener('pointerdown',begin);handle.addEventListener('keydown',key);handle.addEventListener('lostpointercapture',stop);document.addEventListener('pointermove',move);document.addEventListener('pointerup',end);document.addEventListener('pointercancel',end);
    return()=>{stop();painting.cancel();observer.disconnect();handle.removeEventListener('pointerdown',begin);handle.removeEventListener('keydown',key);handle.removeEventListener('lostpointercapture',stop);document.removeEventListener('pointermove',move);document.removeEventListener('pointerup',end);document.removeEventListener('pointercancel',end);};
  },[open,maximized]);
  return {panelRef,handleRef};
}
