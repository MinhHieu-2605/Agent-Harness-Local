// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Snapshot thoát không giữ React handlers hoặc focus ===
import { animateUiMotion,cancelUiMotion } from './uiMotion.effect';
// === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Chụp trước khi React gỡ dialog, không mở lại modal đã đóng ===
export function exitDialogMotion(dialog:HTMLDialogElement){
  if(!dialog.open||document.documentElement.dataset.motion==='off')return;
  const rect=dialog.getBoundingClientRect(),content=dialog.cloneNode(true) as HTMLDialogElement;
  queueMicrotask(()=>{
    if(dialog.isConnected&&dialog.open||document.querySelector('dialog[open]'))return;
    const ghost=document.createElement('div');ghost.className=`${dialog.className} ui-motion-ghost`;ghost.setAttribute('aria-hidden','true');ghost.inert=true;
    ghost.style.cssText=`position:fixed;inset:auto;left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px;margin:0;pointer-events:none;`;
    ghost.append(...Array.from(content.childNodes));for(const item of ghost.querySelectorAll('[id],[autofocus]')){item.removeAttribute('id');item.removeAttribute('autofocus');}
    document.body.append(ghost);ghost.popover='manual';ghost.showPopover();
    void animateUiMotion(ghost,'dialog','exit').finally(()=>{cancelUiMotion(ghost);ghost.hidePopover();ghost.remove();});
  });
}
