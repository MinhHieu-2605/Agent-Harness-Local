// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Presence là trạng thái trình bày, không giữ dữ liệu nghiệp vụ ===
import { useLayoutEffect,useRef,useState } from 'react';
import type { RefObject } from 'react';
import type { MotionKind } from '../config/motion.config';
import { animateUiMotion,cancelUiMotion } from './uiMotion.effect';
export function useMotionPresence<T extends HTMLElement>(open:boolean,kind:MotionKind,externalRef?:RefObject<T|null>){
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Giữ DOM khi thoát nhưng khóa tương tác ngay ===
  const ownRef=useRef<T>(null),ref=externalRef??ownRef,first=useRef(true);
  const [held,setHeld]=useState(open);
  const visible=open||held;
  // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Hủy/reopen không để callback cũ ẩn panel mới ===
  useLayoutEffect(()=>{const element=ref.current;if(!element)return;let stale=false;if(!open&&(element.contains(document.activeElement)||document.activeElement===document.body)&&element.id){const control=[...document.querySelectorAll<HTMLButtonElement>('[aria-controls]')].find(button=>button.getAttribute('aria-controls')===element.id&&button.getClientRects().length&&!button.disabled);control?.focus();}if(!open)for(const menu of element.querySelectorAll<HTMLElement>('[popover]:popover-open'))menu.hidePopover();element.inert=!open;
    if(first.current){first.current=false;return;}
    if(open)setHeld(true);
    void animateUiMotion(element,kind,open?'enter':'exit').then(()=>{if(!stale&&!open)setHeld(false);});
    return()=>{stale=true;cancelUiMotion(element);};
  },[open,kind,ref]);
  useLayoutEffect(()=>{if(!visible)cancelUiMotion(ref.current);},[visible,ref]);
  return{ref,visible};
}
export function useMotionChange(key:string){
  const ref=useRef<HTMLDivElement>(null),previous=useRef(key);
  useLayoutEffect(()=>{if(key===previous.current)return;previous.current=key;const element=ref.current;if(!element)return;void animateUiMotion(element,'page','enter');return()=>cancelUiMotion(element);},[key]);
  return ref;
}
