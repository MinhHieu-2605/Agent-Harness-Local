// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: xterm chỉ xử lý DOM; IO nhận qua callback từ core ===
import { useEffect,useRef } from 'react';
import type { Terminal as XtermTerminal } from '@xterm/xterm';
import type { FitAddon as XtermFit } from '@xterm/addon-fit';
import { TERMINAL_EMULATOR_OPTIONS,TERMINAL_THEME_TOKENS,TERMINAL_EXIT_DRAIN_READS,TERMINAL_MAX_COLS,TERMINAL_MAX_ROWS,TERMINAL_OUTPUT_POLL_MS,TERMINAL_RESIZE_DEBOUNCE_MS,TERMINAL_SCROLLBACK } from '../config/terminal.config';
import type { TerminalChunk } from '../config/terminal.config';
import {terminalContentRows} from '../core/utils/terminalContent.util';
import { decodeTerminalBytes } from '../core/utils/terminal.util';
// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Clipboard được cấp từ core, không phụ thuộc API trình duyệt ===
interface TerminalClipboardOptions {readOnly:boolean;readClipboard:()=>Promise<string>;writeClipboard:(text:string)=>Promise<void>;onError:(error:unknown)=>void;}
interface TerminalEmulatorOptions extends TerminalClipboardOptions {id:string;visible:boolean;readOnly:boolean;contentHeight?:boolean;trimmedMessage:string;exitedMessage:string;read:(id:string,cursor:number,interactive?:boolean)=>Promise<TerminalChunk>;write:(id:string,data:Uint8Array)=>Promise<void>;resize:(id:string,cols:number,rows:number)=>Promise<void>;onError:(error:unknown)=>void;}
// === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Giữ Ctrl+C cho shell; paste qua xterm để bảo toàn bracketed paste ===
export function bindTerminalClipboard(terminal:Pick<XtermTerminal,'options'|'attachCustomKeyEventHandler'|'paste'|'getSelection'>,{readOnly,readClipboard,writeClipboard,onError}:TerminalClipboardOptions) {
  let disposed=false;
  const fail=(error:unknown)=>{if(!disposed)onError(error);};
  terminal.attachCustomKeyEventHandler(event=>{
    if(event.type!=='keydown'||!event.ctrlKey||event.altKey||event.metaKey)return true;
    if(event.code==='KeyC'&&event.shiftKey){
      event.preventDefault();const selected=terminal.getSelection();
      if(selected)void writeClipboard(selected).catch(fail);
      return false;
    }
    if(event.code!=='KeyV')return true;
    event.preventDefault();
    if(!readOnly&&!terminal.options.disableStdin)void readClipboard().then(value=>{
      if(!disposed&&!terminal.options.disableStdin)terminal.paste(value);
    }).catch(fail);
    return false;
  });
  return()=>{disposed=true;};
}
export function useTerminalEmulator({id,visible,readOnly,contentHeight=false,trimmedMessage,exitedMessage,read,write,resize,onError,readClipboard,writeClipboard}:TerminalEmulatorOptions) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Renderer có vòng đời riêng, process thuộc Rust ===
  const ref=useRef<HTMLDivElement>(null);
  // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: IO có backpressure, giữ UTF-8 bytes qua từng chunk ===
  useEffect(()=>{
    const element=ref.current;if(!visible||!element)return;
    let disposed=false,terminal:XtermTerminal|undefined,fit:XtermFit|undefined,cursor=0,emptyAfterExit=0,exitShown=false,ready=false,attaching=false,replaying=false;
    let timer:ReturnType<typeof setTimeout>|undefined,resizeTimer:ReturnType<typeof setTimeout>|undefined;
    let observer:ResizeObserver|undefined,themeObserver:MutationObserver|undefined;
    const listeners:{dispose:()=>void}[]=[];
    const fail=(error:unknown)=>{if(!disposed)onError(error);};
    const theme=()=>{if(!terminal)return;const css=getComputedStyle(element),token=(name:string)=>css.getPropertyValue(name).trim();terminal.options.theme={background:token('--color-bg'),foreground:token('--color-text'),cursor:readOnly?token('--color-bg'):token('--color-text'),cursorAccent:token('--color-bg'),selectionBackground:token('--color-selection-bg'),selectionForeground:token('--color-selection-text'),...Object.fromEntries(Object.entries(TERMINAL_THEME_TOKENS).map(([key,name])=>[key,token(name)]))};};
    const fitContent=contentHeight&&readOnly;
    const contentSize=()=>{
      if(disposed||!fitContent||!terminal)return;
      const css=getComputedStyle(element),screen=element.querySelector<HTMLElement>('.xterm-screen');
      const measured=(screen?.getBoundingClientRect().height??0)/terminal.rows;
      const lineHeight=measured>0?measured:parseFloat(css.getPropertyValue('--line-height-code'));
      const height=terminalContentRows(terminal.buffer.active)*lineHeight+parseFloat(css.paddingTop)+parseFloat(css.paddingBottom);
      if(Number.isFinite(height)&&element.style.height!==`${height}px`)element.style.height=`${height}px`;
    };
    const measure=()=>{
      if(disposed||!terminal||!fit||!element.clientWidth)return;
      contentSize();if(!element.clientHeight)return;
      let proposed=fit.proposeDimensions();if(!proposed)return;
      const cols=Math.min(TERMINAL_MAX_COLS,Math.max(2,proposed.cols));
      let rows=Math.min(TERMINAL_MAX_ROWS,Math.max(1,proposed.rows));
      if(terminal.cols!==cols||terminal.rows!==rows)terminal.resize(cols,rows);
      // Đổi chiều rộng có thể wrap thêm dòng: đo lại sau reflow trước khi gửi PTY size.
      if(fitContent){contentSize();proposed=fit.proposeDimensions();if(proposed){rows=Math.min(TERMINAL_MAX_ROWS,Math.max(1,proposed.rows));if(terminal.rows!==rows)terminal.resize(cols,rows);}}
      if(!ready&&!attaching){attaching=true;void resize(id,cols,rows).then(()=>{if(disposed)return;ready=true;void poll();}).catch(fail);}
    };
    const poll=async()=>{
      if(disposed||!terminal)return;
      try{
        const chunk=await read(id,cursor,!readOnly);if(disposed||!terminal)return;
        if(chunk.truncated){terminal.reset();terminal.writeln(`[${trimmedMessage}]`);}
        if(chunk.data){
          const bytes=decodeTerminalBytes(chunk.data),historical=Math.max(0,Math.min(bytes.length,chunk.replayEnd-chunk.start));
          if(historical){replaying=true;await new Promise<void>(resolve=>terminal!.write(bytes.subarray(0,historical),resolve));replaying=false;}
          if(historical<bytes.length)await new Promise<void>(resolve=>terminal!.write(bytes.subarray(historical),resolve));emptyAfterExit=0;
        }else if(chunk.exitCode!==null)emptyAfterExit++;
        cursor=chunk.end;
        if(fitContent)measure();
        if(chunk.exitCode!==null){terminal.options.disableStdin=true;if(emptyAfterExit>=TERMINAL_EXIT_DRAIN_READS){if(!exitShown&&!fitContent){terminal.writeln(`\r\n[${exitedMessage}: ${chunk.exitCode}]`);exitShown=true;}return;}}
        if(!disposed)timer=setTimeout(()=>void poll(),chunk.end<chunk.tail?0:TERMINAL_OUTPUT_POLL_MS);
      }catch(error){fail(error);}
    };
    void Promise.all([import('@xterm/xterm'),import('@xterm/addon-fit')]).then(([{Terminal},{FitAddon}])=>{
      if(disposed)return;
      const css=getComputedStyle(element);
      terminal=new Terminal({...TERMINAL_EMULATOR_OPTIONS,...(fitContent?{rows:1}:{}),fontFamily:css.getPropertyValue('--font-code').trim(),fontSize:parseFloat(css.getPropertyValue('--font-code-size')),scrollback:TERMINAL_SCROLLBACK,cursorBlink:!readOnly,disableStdin:readOnly,convertEol:false,allowProposedApi:false});fit=new FitAddon();terminal.loadAddon(fit);terminal.open(element);theme();
      listeners.push(terminal.onData(value=>{if(replaying)return;void write(id,new TextEncoder().encode(value)).catch(fail);}),terminal.onBinary(value=>{if(replaying)return;void write(id,Uint8Array.from(value,char=>char.charCodeAt(0))).catch(fail);}),terminal.onResize(({cols,rows})=>{if(!ready)return;clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>void resize(id,cols,rows).catch(fail),TERMINAL_RESIZE_DEBOUNCE_MS);}));
      listeners.push({dispose:bindTerminalClipboard(terminal,{readOnly,readClipboard,writeClipboard,onError:fail})});
      observer=new ResizeObserver(measure);observer.observe(element);themeObserver=new MutationObserver(theme);themeObserver.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme','data-theme-palette']});measure();void document.fonts.ready.then(()=>{if(!disposed)measure();});
      if(!readOnly)terminal.focus();
      // ResizeObserver sẽ bắt đầu IO sau khi vùng vẽ có kích thước, kể cả lúc panel đang mở.
    }).catch(fail);
    return()=>{disposed=true;clearTimeout(timer);clearTimeout(resizeTimer);observer?.disconnect();themeObserver?.disconnect();for(const listener of listeners)listener.dispose();terminal?.dispose();};
  },[id,visible,readOnly,contentHeight,trimmedMessage,exitedMessage,read,write,resize,onError,readClipboard,writeClipboard]);
  return ref;
}
