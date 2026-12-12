(async()=>{
 const invoke=window.__TAURI_INTERNALS__.invoke,pause=ms=>new Promise(r=>setTimeout(r,ms));
 const wait=async find=>{for(let i=0;i<160;i++){const value=find();if(value)return value;await pause(40);}throw Error('Terminal rendering timed out');};
 try{
  await wait(()=>document.querySelector('.chat-composer textarea'));await pause(500);document.documentElement.dataset.theme='light';document.querySelector('.terminal-toggle').click();
  await wait(()=>document.querySelector('.xterm-rows')?.textContent.includes('$'));await pause(500);
  const session=(await invoke('terminal_state')).sessions[0];
  const write=text=>invoke('terminal_write',{id:session.id,data:btoa(text)});
  const examine=label=>{const cursor=document.querySelector('.xterm-cursor'),row=cursor?.parentElement,css=getComputedStyle(row),box=cursor?.getBoundingClientRect();return{label,cursorText:cursor?.textContent,rowText:row?.textContent,cursorIndex:cursor?[...row.childNodes].slice(0,[...row.childNodes].indexOf(cursor)).reduce((n,e)=>n+e.textContent.length,0):null,box:box?.toJSON(),font:css.font,spacing:css.letterSpacing,spans:[...row.children].map(e=>({text:e.textContent,box:e.getBoundingClientRect().toJSON(),font:getComputedStyle(e).font,spacing:getComputedStyle(e).letterSpacing}))};};
  const initial=examine('initial');if(initial.cursorText!==' ')throw Error('Initial prompt cursor overlaps text: '+JSON.stringify(initial));await invoke('smoke_trace',{stage:JSON.stringify(initial)});
  await write('cd /tmp\r');await wait(()=>document.querySelector('.xterm-cursor')?.parentElement?.textContent.includes('/tmp$'));await pause(200);
  await write("printf '\\033[0m'; PS1='\\[\\033[01;32m\\]user@host\\[\\033[00m\\]:\\[\\033[01;34m\\]/run/media/minhhieu/AI/HarnessAgentHCT/Harness-frontend\\[\\033[00m\\]$ '\r");await pause(300);
  const long=examine('long prompt');if(long.cursorText!==' ')throw Error('Long prompt cursor overlaps text');await invoke('smoke_trace',{stage:JSON.stringify(long)});
  const lightGreen=getComputedStyle(document.querySelector('.xterm-fg-2')).color;
  document.documentElement.dataset.theme='dark';await pause(120);const darkGreen=getComputedStyle(document.querySelector('.xterm-fg-2')).color;if(lightGreen===darkGreen)throw Error('ANSI palette does not follow Appearance');
  document.documentElement.dataset.theme='light';
  document.querySelector('.terminal-shell-trigger').click();(await wait(()=>document.querySelector('.terminal-shell-menu:popover-open [data-shell="powershell"]:not(:disabled)'))).click();
  await wait(()=>document.querySelector('.xterm-rows')?.textContent.includes('PS '));await pause(250);const powershell=examine('PowerShell');if(powershell.cursorText!==' ')throw Error('PowerShell cursor overlaps text');
  await invoke('smoke_terminal_action',{action:'snapshot'});
  const raw=await invoke('terminal_read',{id:session.id,cursor:0});await invoke('smoke_finish',{result:{ok:true,initial,long,powershell,lightGreen,darkGreen,raw:atob(raw.data)}});
 }catch(error){await invoke('smoke_finish',{result:{ok:false,error:String(error)}});}
})();
