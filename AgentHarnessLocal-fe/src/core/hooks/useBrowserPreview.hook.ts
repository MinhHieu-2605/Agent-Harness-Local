// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Vòng đời và điều phối IPC, không đọc DOM ===
import { useCallback, useEffect, useRef, useState } from 'react';
import { BROWSER_POLL_MS, EMPTY_BROWSER } from '../../config/browser.config';
import type { BrowserBounds, BrowserPoint, BrowserRequest, BrowserSnapshot } from '../../config/browser.config';
import { resolveBrowserAddress } from '../utils/browser.util';

export function useBrowserPreview(active: boolean,standalone=false,onDocked?:()=>void) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Hàng đợi giữ đúng thứ tự mở, đặt vị trí và ẩn ===
  const [state,setState]=useState(EMPTY_BROWSER);
  const [address,setAddress]=useState('');
  const [opened,setOpened]=useState(false);
  const [viewportReady,setViewportReady]=useState(false);
  const bounds=useRef<BrowserBounds|null>(null);
  const lastBounds=useRef<BrowserBounds|null>(null);
  const detachedRef=useRef(false),ownerDocked=useRef(onDocked);ownerDocked.current=onDocked;
  const mounted=useRef(true),exists=useRef(false),dirtyAddress=useRef(false);
  const epoch=useRef(0),viewportVersion=useRef(0);
  const chain=useRef<Promise<unknown>>(Promise.resolve());
  const bridge=typeof window==='undefined'?undefined:window.desktop?.browserControl;
  const accept=useCallback((value: BrowserSnapshot|null)=>{
    if(!mounted.current||!value)return;
    detachedRef.current=value.detached;exists.current=value.hasPage;setOpened(value.hasPage);setState(value);
    if(!dirtyAddress.current)setAddress(value.url);
  },[]);
  const command=useCallback((request: BrowserRequest,valid: ()=>boolean=()=>true)=>{
    const generation=epoch.current;
    const result=chain.current.catch(()=>{}).then(()=>valid()?bridge?.(request)??null:null);
    chain.current=result;
    void result.then(value=>{if(generation!==epoch.current||!mounted.current)return;
      if(request.action==='state' && !value && (exists.current||detachedRef.current)){exists.current=false;detachedRef.current=false;setOpened(false);setState(EMPTY_BROWSER);if(!dirtyAddress.current)setAddress('');}
      else accept(value);
    }).catch(error=>{if(mounted.current && generation===epoch.current)setState(current=>({...current,loading:false,error:String(error)}));});
    return result;
  },[bridge,accept]);
  // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Chỉ theo dõi trang khi màn Browser hiện, dọn khi tháo ===
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;if(!standalone && !detachedRef.current)void command({action:'close'});};},[command,standalone]);
  useEffect(()=>{if(!active||!bridge)return;void command({action:'state'});const timer=setInterval(()=>void command({action:'state'}),BROWSER_POLL_MS);return()=>clearInterval(timer);},[active,bridge,command]);
  useEffect(()=>window.desktop?.onBrowserOwnerChanged?.(({detached,showBrowser})=>{
    void command({action:'state'});
    if(!detached&&!standalone&&showBrowser){ownerDocked.current?.();if(bounds.current)void command({action:'bounds',bounds:bounds.current});}
  }),[command,standalone]);
  // === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Chỉ mở URL hợp lệ trong capability trình duyệt riêng ===
  const navigate=useCallback((value?:string)=>{
    const viewport=bounds.current??(value?lastBounds.current:null);
    if(!bridge||!viewport)return;
    try {const url=resolveBrowserAddress(value??address);epoch.current++;dirtyAddress.current=false;setAddress(url);setState(current=>({...current,url,loading:true,error:null}));exists.current=true;setOpened(true);void command({action:'open',url,bounds:viewport});}
    catch(error){setState(current=>({...current,error:error instanceof Error?error.message:String(error)}));}
  },[address,bridge,command]);
  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Bounds do effect DOM cấp, không cấp quyền ngoài viewport ===
  const updateViewport=useCallback((value: BrowserBounds|null)=>{bounds.current=value;if(value)lastBounds.current=value;setViewportReady(Boolean(value));const version=++viewportVersion.current;if(value||exists.current)void command(value?{action:'bounds',bounds:value}:{action:'hide'},()=>version===viewportVersion.current);},[command]);
  useEffect(()=>{if(active&&opened&&bounds.current&&(standalone?state.detached:!state.detached))void command({action:'bounds',bounds:bounds.current});},[active,opened,standalone,state.detached,state.visible,state.activeTabId,command]);
  const detach=useCallback((position?:BrowserPoint)=>{void command({action:'detach',position,bounds:lastBounds.current??undefined});},[command]);
  const closeWindow=useCallback(()=>{void command({action:'close-window'});},[command]);
  const dock=useCallback(()=>{void command({action:'dock'});},[command]);
  const focus=useCallback(()=>{void command({action:'focus'});},[command]);
  const windowAction=useCallback((action:'minimize'|'maximize')=>{void command({action});},[command]);
  const editAddress=useCallback((value: string)=>{dirtyAddress.current=true;setAddress(value);},[]);
  const close=useCallback(()=>{epoch.current++;exists.current=false;setOpened(false);dirtyAddress.current=false;setAddress('');setState(current=>({...EMPTY_BROWSER,bookmarks:current.bookmarks}));void command({action:'close'});},[command]);
  const toggleBookmark=useCallback((url=state.url)=>{if(!url)return;void command({action:state.bookmarks.some(item=>item.url===url)?'bookmark-remove':'bookmark-add',url,title:state.title});},[state.url,state.title,state.bookmarks,command]);
  const tabAction=useCallback((action:'new-tab'|'switch-tab'|'close-tab',tabId?:string)=>{epoch.current++;dirtyAddress.current=false;void command({action,tabId,bounds:bounds.current??undefined});},[command]);
  const newTab=useCallback(()=>tabAction('new-tab'),[tabAction]);
  const selectTab=useCallback((id:string)=>tabAction('switch-tab',id),[tabAction]);
  const closeTab=useCallback((id:string)=>tabAction('close-tab',id),[tabAction]);
  const action=useCallback((action: 'back'|'forward'|'reload'|'stop')=>{dirtyAddress.current=false;setState(current=>({...current,error:null}));void command({action});},[command]);
  return {toggleBookmark,newTab,selectTab,closeTab,state,address,opened,viewportReady,available:Boolean(bridge),navigate,editAddress,close,closeWindow,action,updateViewport,detach,dock,focus,windowAction};
}
