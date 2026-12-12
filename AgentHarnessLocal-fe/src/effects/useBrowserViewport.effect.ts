// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Đo workspace, không trộn kích thước toolbar với viewport ===
import { useLayoutEffect, useRef, useState } from 'react';
import type { BrowserSize } from '../config/browser.config';
import { browserViewportScale } from '../core/utils/browser.util';
export function useBrowserViewport(requested:BrowserSize,fit:boolean,active:boolean) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Chỉ giữ kích thước vùng chứa thực tế ===
  const canvasRef=useRef<HTMLDivElement>(null);
  const [available,setAvailable]=useState(requested);
  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Device giữ viewport logic; desktop dùng toàn vùng chứa ===
  const size=fit?available:requested,scale=fit?1:browserViewportScale(requested,available);
  const display={width:size.width*scale,height:size.height*scale};
  // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Theo dõi panel và dọn observer khi rời màn ===
  useLayoutEffect(()=>{
    const canvas=canvasRef.current;if(!canvas)return;
    const measure=()=>{if(!canvas.clientWidth||!canvas.clientHeight)return;const css=getComputedStyle(canvas);const next={width:Math.max(1,canvas.clientWidth-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight)),height:Math.max(1,canvas.clientHeight-parseFloat(css.paddingTop)-parseFloat(css.paddingBottom))};setAvailable(old=>old.width===next.width&&old.height===next.height?old:next);};
    const observer=new ResizeObserver(measure);observer.observe(canvas);measure();return()=>observer.disconnect();
  },[active,fit]);
  return {canvasRef,size,display,scale};
}
