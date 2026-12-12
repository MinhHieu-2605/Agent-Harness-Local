// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Chỉ cuộn dải tab, không di chuyển canvas hoặc native page ===
import { useLayoutEffect, useRef } from 'react';
export function useBrowserTabs(activeId:string) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Dải tab có thể tràn khi mở nhiều trang ===
  const ref=useRef<HTMLDivElement>(null);
  // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Tab mới/chuyển tab luôn nằm trong vùng thấy được ===
  useLayoutEffect(()=>{
    const list=ref.current;if(!list)return;
    const reveal=()=>{const active=list.querySelector('[data-active="true"]');if(!active)return;const box=list.getBoundingClientRect(),tab=active.getBoundingClientRect();if(tab.right>box.right)list.scrollLeft+=tab.right-box.right;else if(tab.left<box.left)list.scrollLeft-=box.left-tab.left;};
    const observer=new ResizeObserver(reveal);observer.observe(list);reveal();return()=>observer.disconnect();
  },[activeId]);
  return ref;
}
