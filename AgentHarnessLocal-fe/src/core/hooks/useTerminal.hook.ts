// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Điều phối phiên PTY; DOM/xterm ở effects ===
import { useCallback,useEffect,useRef,useState } from 'react';
import { TERMINAL_EMPTY,TERMINAL_POLL_MS } from '../../config/terminal.config';
import type { SshConnection,SshRow,TerminalAction,TerminalController,TerminalMode,TerminalSession,TerminalShell,TerminalState } from '../../config/terminal.config';
import { readTerminalClipboard,writeTerminalClipboard } from '../../api/terminalClipboard.api';
import { encodeTerminalBytes } from '../utils/terminal.util';
function serverKey(connection: SshConnection) {
  return JSON.stringify([connection.host, connection.username, connection.port]);
}

export function useTerminal(projectId?:string|null,standalone=false,ssh=false,enabled=true):TerminalController {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Giao diện không sở hữu vòng đời process ===
  const bridge=typeof window==='undefined'?undefined:window.desktop?.terminal;
  const [state,setState]=useState(TERMINAL_EMPTY),[open,setOpen]=useState(standalone || ssh),[maximized,setMaximized]=useState(false),[mode,setMode]=useState<TerminalMode>('terminal');
  const [shell,setShell]=useState<TerminalShell>('bash'),[creating,setCreating]=useState(false),[error,setError]=useState<string|null>(null),[closeRequest,setCloseRequest]=useState<TerminalSession|null>(null);
  const mounted=useRef(true),liveIds=useRef(new Set<string>()),revision=useRef(0),queue=useRef<Promise<unknown>>(Promise.resolve()),input=useRef(new Map<string,Promise<void>>()),closing=useRef(new Set<string>());
  const lastSshTab = useRef(new Map<string, string>());
  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Native giữ tab đang chọn giữa hai cửa sổ ===
  const active=state.sessions.find(session=>session.id===state.activeId)??state.sessions.at(-1)??null;
  const sshRows: SshRow[] = (state.sshProfiles ?? []).map(profile => {
    const key = serverKey(profile);
    const tabs = state.sessions.filter(session => session.ssh && serverKey(session.ssh) === key);
    const rememberedId = lastSshTab.current.get(key);
    const session = tabs.find(tab => tab.id === rememberedId)
      ?? tabs.find(tab => tab.exitCode === null) ?? tabs.at(-1);
    return { profile, session, tabs };
  });
  const activeSshRow = sshRows.find(row => row.tabs.some(tab => tab.id === active?.id));
  const reportError=useCallback((value:unknown)=>{if(mounted.current)setError(String(value));},[]);
  const accept = useCallback((value: TerminalState) => {
    if (!mounted.current) return;
    const newSsh = value.sessions.some(session =>
      session.id === value.activeId && session.shell === 'ssh' && !liveIds.current.has(session.id));
    if (newSsh) setMode('terminal');
    const selected = value.sessions.find(session => session.id === value.activeId);
    if (selected?.ssh) lastSshTab.current.set(serverKey(selected.ssh), selected.id);
    liveIds.current = new Set(value.sessions.map(session => session.id));
    setState(value);
  }, []);
  const refresh=useCallback(async()=>{if(!bridge||!enabled)return;const generation=revision.current;try{const result=await bridge.state(ssh);if(generation===revision.current)accept(result);}catch(error){reportError(error);}},[bridge,accept,reportError,ssh,enabled]);
  const change=useCallback((job:()=>Promise<TerminalState>)=>{const result=queue.current.catch(()=>{}).then(async()=>{revision.current++;try{const value=await job();accept(value);return value;}finally{revision.current++;}});queue.current=result;return result;},[accept]);
  // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Chỉ đọc metadata định kỳ khi dùng panel; process vẫn chạy khi ẩn ===
  useEffect(()=>{mounted.current=true;void refresh();return()=>{mounted.current=false;};},[refresh]);
  useEffect(()=>{if(!enabled||!open&&!standalone)return;const timer=setInterval(()=>void refresh(),TERMINAL_POLL_MS);return()=>clearInterval(timer);},[open,standalone,refresh,enabled]);
  useEffect(()=>ssh?undefined:bridge?.onOwnerChanged(detached=>{void refresh();if(!standalone)setOpen(!detached);}),[bridge,standalone,refresh,ssh]);
  // === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Tạo shell trong dự án được chọn, không đổi cwd phiên cũ ===
  function create(selected:TerminalShell=shell){if(!bridge||creating)return;setCreating(true);setError(null);setShell(selected);setOpen(true);setMode('terminal');const folder=projectId===undefined?active?.projectId??null:projectId;void change(()=>bridge.create({shell:selected,projectId:folder})).catch(reportError).finally(()=>{if(mounted.current)setCreating(false);});}
  // Tạo phiên SSH bằng hàng đợi chung và hiện Terminal sau khi native nhận yêu cầu.
  async function connectSsh(connection: SshConnection, newTab = false) {
    if (!bridge) throw new Error('Open the Linux app to use Terminal.');
    setCreating(true);
    setError(null);
    try {
      await change(() => bridge.create({ shell: 'ssh', ssh: connection, newTab }));
      setMode('terminal');
      setOpen(true);
    } finally {
      if (mounted.current) setCreating(false);
    }
  }
  // Trả lời đúng lời nhắc một lần; không gửi qua lịch sử nhập lệnh.
  async function respondSshPassword(id: string, prompt: number, password: string | null) {
    if (!bridge) throw new Error('Open the Linux app to use Terminal.');
    await change(async () => {
      await bridge.respondSshPassword(id, prompt, password);
      return bridge.state(true);
    });
  }

  function requestClose(id:string){if(!bridge)return;setError(null);closing.current.add(id);void change(()=>bridge.close(id,false)).catch(error=>{if(String(error).includes('terminal-busy'))setCloseRequest(state.sessions.find(session=>session.id===id)??null);else reportError(error);}).finally(()=>closing.current.delete(id));}
  function confirmClose(){if(!bridge||!closeRequest)return;const id=closeRequest.id;closing.current.add(id);setCloseRequest(null);void change(()=>bridge.close(id,true)).catch(reportError).finally(()=>closing.current.delete(id));}
  const read=useCallback(async(id:string,cursor:number,interactive=true)=>{if(!bridge)throw Error('Open the Linux app to use Terminal.');try{return await bridge.read(id,cursor,interactive);}catch(error){if(closing.current.has(id))return{start:cursor,end:cursor,tail:cursor,data:'',truncated:false,exitCode:0,replayEnd:cursor};throw error;}},[bridge]);
  const write=useCallback((id:string,data:Uint8Array)=>{if(!bridge)return Promise.reject(Error('Open the Linux app to use Terminal.'));const send=()=>bridge.write(id,encodeTerminalBytes(data));const previous=input.current.get(id)??Promise.resolve();const result=data.length===1&&data[0]===3?send():previous.catch(()=>{}).then(send);input.current.set(id,result);const prune=()=>{if(input.current.get(id)===result)input.current.delete(id);};void result.then(prune,prune);return result;},[bridge]);
  const readClipboard=useCallback(()=>readTerminalClipboard(window.desktop?.runtime==='tauri',ssh),[ssh]);
  const writeClipboard=useCallback((text:string)=>writeTerminalClipboard(text,window.desktop?.runtime==='tauri',ssh),[ssh]);
  const resize=useCallback(async(id:string,cols:number,rows:number)=>{if(bridge&&!closing.current.has(id)){try{await bridge.resize(id,cols,rows);}catch(error){if(closing.current.has(id)||!liveIds.current.has(id))return;throw error;}}},[bridge]);
  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Ẩn/đổi màn không gửi lệnh đóng PTY ===
  function action(action:TerminalAction,id?:string,name?:string){if(bridge)void change(()=>bridge.action(action,id,name)).catch(reportError);}
  function toggle(){setError(null);if(state.detached){action('focus');return;}if(open){setOpen(false);return;}setOpen(true);if(!state.sessions.length)create();}
  function detach(){setError(null);action('detach');}
  function dock(){setError(null);action('dock');}
  return {respondSshPassword,sshRows,activeSshRow,state,active,open,maximized,mode,error,creating,available:Boolean(bridge),shell,closeRequest,toggle,hide:()=>setOpen(false),maximize:()=>setMaximized(value=>!value),setMode,create,connectSsh,renameSsh:(id,name)=>action('ssh-rename',id,name),disconnectSsh:id=>action('ssh-disconnect',id),deleteSsh:id=>action('ssh-delete',id),select:id=>action('select',id),requestClose,confirmClose,cancelClose:()=>setCloseRequest(null),detach,dock,focus:()=>action('focus'),windowAction:actionValue=>action(actionValue),refreshShells:()=>action('refresh-shells'),read,write,resize,readClipboard,writeClipboard,reportError};
}
