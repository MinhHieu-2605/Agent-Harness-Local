// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Điều phối phiên PTY; DOM/xterm ở effects ===
import { useCallback,useEffect,useRef,useState } from 'react';
import { TERMINAL_EMPTY,TERMINAL_POLL_MS } from '../../config/terminal.config';
import type { TerminalAction,TerminalController,TerminalMode,TerminalSession,TerminalShell,TerminalState } from '../../config/terminal.config';
import { readTerminalClipboard,writeTerminalClipboard } from '../../api/terminalClipboard.api';
import { encodeTerminalBytes } from '../utils/terminal.util';
export function useTerminal(projectId?:string|null,standalone=false):TerminalController {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Giao diện không sở hữu vòng đời process ===
  const bridge=typeof window==='undefined'?undefined:window.desktop?.terminal;
  const [state,setState]=useState(TERMINAL_EMPTY),[open,setOpen]=useState(standalone),[maximized,setMaximized]=useState(false),[mode,setMode]=useState<TerminalMode>('terminal');
  const [shell,setShell]=useState<TerminalShell>('bash'),[creating,setCreating]=useState(false),[error,setError]=useState<string|null>(null),[closeRequest,setCloseRequest]=useState<TerminalSession|null>(null);
  const mounted=useRef(true),liveIds=useRef(new Set<string>()),revision=useRef(0),queue=useRef<Promise<unknown>>(Promise.resolve()),input=useRef(new Map<string,Promise<void>>()),closing=useRef(new Set<string>());
  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Native giữ tab đang chọn giữa hai cửa sổ ===
  const active=state.sessions.find(session=>session.id===state.activeId)??state.sessions.at(-1)??null;
  const reportError=useCallback((value:unknown)=>{if(mounted.current)setError(String(value));},[]);
  const accept=useCallback((value:TerminalState)=>{if(mounted.current){liveIds.current=new Set(value.sessions.map(session=>session.id));setState(value);}},[]);
  const refresh=useCallback(async()=>{if(!bridge)return;const generation=revision.current;try{const result=await bridge.state();if(generation===revision.current)accept(result);}catch(error){reportError(error);}},[bridge,accept,reportError]);
  const change=useCallback((job:()=>Promise<TerminalState>)=>{const result=queue.current.catch(()=>{}).then(async()=>{revision.current++;try{const value=await job();accept(value);return value;}finally{revision.current++;}});queue.current=result;return result;},[accept]);
  // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Chỉ đọc metadata định kỳ khi dùng panel; process vẫn chạy khi ẩn ===
  useEffect(()=>{mounted.current=true;void refresh();return()=>{mounted.current=false;};},[refresh]);
  useEffect(()=>{if(!open&&!standalone)return;const timer=setInterval(()=>void refresh(),TERMINAL_POLL_MS);return()=>clearInterval(timer);},[open,standalone,refresh]);
  useEffect(()=>bridge?.onOwnerChanged(detached=>{void refresh();if(!standalone)setOpen(!detached);}),[bridge,standalone,refresh]);
  // === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Tạo shell trong dự án được chọn, không đổi cwd phiên cũ ===
  function create(selected:TerminalShell=shell){if(!bridge||creating)return;setCreating(true);setError(null);setShell(selected);setOpen(true);setMode('terminal');const folder=projectId===undefined?active?.projectId??null:projectId;void change(()=>bridge.create({shell:selected,projectId:folder})).catch(reportError).finally(()=>{if(mounted.current)setCreating(false);});}
  function requestClose(id:string){if(!bridge)return;setError(null);closing.current.add(id);void change(()=>bridge.close(id,false)).catch(error=>{if(String(error).includes('terminal-busy'))setCloseRequest(state.sessions.find(session=>session.id===id)??null);else reportError(error);}).finally(()=>closing.current.delete(id));}
  function confirmClose(){if(!bridge||!closeRequest)return;const id=closeRequest.id;closing.current.add(id);setCloseRequest(null);void change(()=>bridge.close(id,true)).catch(reportError).finally(()=>closing.current.delete(id));}
  const read=useCallback(async(id:string,cursor:number,interactive=true)=>{if(!bridge)throw Error('Open the Linux app to use Terminal.');try{return await bridge.read(id,cursor,interactive);}catch(error){if(closing.current.has(id))return{start:cursor,end:cursor,tail:cursor,data:'',truncated:false,exitCode:0,replayEnd:cursor};throw error;}},[bridge]);
  const write=useCallback((id:string,data:Uint8Array)=>{if(!bridge)return Promise.reject(Error('Open the Linux app to use Terminal.'));const send=()=>bridge.write(id,encodeTerminalBytes(data));const previous=input.current.get(id)??Promise.resolve();const result=data.length===1&&data[0]===3?send():previous.catch(()=>{}).then(send);input.current.set(id,result);const prune=()=>{if(input.current.get(id)===result)input.current.delete(id);};void result.then(prune,prune);return result;},[bridge]);
  const readClipboard=useCallback(()=>readTerminalClipboard(window.desktop?.runtime==='tauri'),[]);
  const writeClipboard=useCallback((text:string)=>writeTerminalClipboard(text,window.desktop?.runtime==='tauri'),[]);
  const resize=useCallback(async(id:string,cols:number,rows:number)=>{if(bridge&&!closing.current.has(id)){try{await bridge.resize(id,cols,rows);}catch(error){if(closing.current.has(id)||!liveIds.current.has(id))return;throw error;}}},[bridge]);
  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Ẩn/đổi màn không gửi lệnh đóng PTY ===
  function action(action:TerminalAction,id?:string){if(bridge)void change(()=>bridge.action(action,id)).catch(reportError);}
  function toggle(){setError(null);if(state.detached){action('focus');return;}if(open){setOpen(false);return;}setOpen(true);if(!state.sessions.length)create();}
  function detach(){setError(null);action('detach');}
  function dock(){setError(null);action('dock');}
  return {state,active,open,maximized,mode,error,creating,available:Boolean(bridge),shell,closeRequest,toggle,hide:()=>setOpen(false),maximize:()=>setMaximized(value=>!value),setMode,create,select:id=>action('select',id),requestClose,confirmClose,cancelClose:()=>setCloseRequest(null),detach,dock,focus:()=>action('focus'),windowAction:actionValue=>action(actionValue),refreshShells:()=>action('refresh-shells'),read,write,resize,readClipboard,writeClipboard,reportError};
}
