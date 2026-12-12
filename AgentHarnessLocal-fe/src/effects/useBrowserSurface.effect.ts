// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Chỉ đo DOM và báo vùng hiển thị, không gọi native trực tiếp ===
import { useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';
import type { BrowserBounds } from '../config/browser.config';
interface SurfaceOptions { viewportRef: RefObject<HTMLDivElement|null>; canvasRef: RefObject<HTMLDivElement|null>; visible: boolean; zoom?:number; width: number; height: number; onViewport: (bounds:BrowserBounds|null)=>void; }
export function useBrowserSurface({viewportRef,canvasRef,visible,width,height,zoom=1,onViewport}: SurfaceOptions) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Chặn IPC lặp khi tọa độ không thay đổi ===
  const last=useRef('');
  // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Native ẩn khi đổi màn hoặc có modal/menu của app ===
  useLayoutEffect(()=>{
    let frame=0;
    const sync=()=>{
      frame=0;
      const element=viewportRef.current;
      const overlay=document.querySelector('dialog[open], [popover]:popover-open:not([role="tooltip"])')||Number(document.documentElement.dataset.uiMotionOverlays)>0||element?.closest('[data-ui-motion-running]');
      const rect=element?.getBoundingClientRect();
      const canvas=canvasRef.current?.getBoundingClientRect();
      const fits=rect&&canvas&&rect.left>=canvas.left&&rect.right<=canvas.right&&rect.top>=canvas.top&&rect.bottom<=canvas.bottom;
      const bounds: BrowserBounds|null=visible&&!overlay&&fits&&rect&&rect.width>=1&&rect.height>=1&&rect.x>=0&&rect.y>=0?{x:rect.x,y:rect.y,width:rect.width,height:rect.height,zoom}:null;
      const key=JSON.stringify(bounds);if(key!==last.current){last.current=key;onViewport(bounds);}
    };
    const schedule=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(sync);};
    const observer=new ResizeObserver(schedule);if(viewportRef.current)observer.observe(viewportRef.current);if(canvasRef.current)observer.observe(canvasRef.current);
    const modalObserver=new MutationObserver(schedule);modalObserver.observe(document.body,{subtree:true,attributes:true,attributeFilter:['open','data-ui-motion-running'],childList:true});
    const rootObserver=new MutationObserver(schedule);rootObserver.observe(document.documentElement,{attributes:true,attributeFilter:['data-ui-motion-overlays']});
    document.addEventListener('toggle',schedule,true);document.addEventListener('scroll',schedule,true);window.addEventListener('resize',schedule);sync();
    return()=>{cancelAnimationFrame(frame);observer.disconnect();modalObserver.disconnect();rootObserver.disconnect();document.removeEventListener('toggle',schedule,true);document.removeEventListener('scroll',schedule,true);window.removeEventListener('resize',schedule);};
  },[viewportRef,canvasRef,visible,width,height,zoom,onViewport]);
  useLayoutEffect(()=>()=>{last.current='';onViewport(null);},[onViewport]);
}
