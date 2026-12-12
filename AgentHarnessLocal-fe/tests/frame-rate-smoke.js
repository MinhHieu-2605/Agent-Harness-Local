// Real WebKit test: settings changes, paced callbacks, native animation support and restart.
(async()=>{
 const invoke=window.__TAURI_INTERNALS__.invoke,pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const wait=async find=>{for(let i=0;i<200;i++){const value=await find();if(value)return value;await pause(30);}throw Error('FPS check timed out');};
 let stage='boot';
 const assert=(value,message)=>{if(!value)throw Error(message);};
 try{
  await invoke('smoke_terminal_action',{action:'high-refresh'});
  const boot=await invoke('storage_bootstrap');await wait(()=>document.querySelector('.chat-composer textarea'));await pause(300);
  const restarting=boot.settings.smokeBrowserUrl==='fps-restart';if(restarting)await wait(()=>document.documentElement.dataset.frameRate==='120');
  assert(!restarting||boot.settings.frameRate===120,'FPS saved across native process restart');
  document.querySelector('.main-navigation a[href$="/settings"]').click();(await wait(()=>document.querySelector('[data-settings-section="appearance"]'))).click();
  await wait(()=>document.querySelector('.appearance-performance input:not(:disabled)'));
  const node=document.createElement('div');node.style.cssText='position:fixed;bottom:0;left:0;width:4px;height:4px;pointer-events:none';document.body.append(node);
  const animation=node.animate([{opacity:0.25},{opacity:1}],{duration:1000,iterations:Infinity});
  assert('frameRate' in animation,'WebKit native custom animation frame rate is enabled in trusted UI');
  const sample=()=>new Promise(resolve=>{const times=[];let id;const paint=time=>{times.push(time);id=requestAnimationFrame(paint);};id=requestAnimationFrame(paint);setTimeout(()=>{cancelAnimationFrame(id);resolve(times.length>1?1000*(times.length-1)/(times.at(-1)-times[0]):0);},1100);});
  const choose=async value=>{stage='choose '+value;await invoke('smoke_trace',{stage});document.querySelector(`.appearance-performance input[value="${value}"]`).click();await wait(()=>document.documentElement.dataset.frameRate===String(value));stage='persist '+value;await wait(async()=>{const data=await invoke('storage_bootstrap');return data.settings.frameRate===value;});stage='animation '+value;await wait(()=>animation.frameRate===value);};
  const measured={};for(const value of [30,60,120]){await choose(value);await pause(150);measured[value]=await sample();assert(measured[value]>0&&measured[value]<value+4,`FPS ${value} obeys cap: ${measured[value]}`);assert(animation.effect.getTiming().duration===1000&&animation.playbackRate===1,'FPS does not slow animation time');}
  if(measured[120]>45)assert(measured[30]<measured[60]*0.8,'30 FPS produces fewer animation callbacks than60');
  for(const command of ['browser_preferences','terminal_preferences'])assert((await invoke(command)).settings.frameRate===120,'standalone preferences include FPS');
  document.querySelector('.terminal-toggle').click();await wait(()=>document.querySelector('.xterm-rows')?.textContent.includes('$'));
  document.querySelector('.terminal-window-action').click();await wait(async()=>(await invoke('terminal_state')).detached);
  await choose(30);document.documentElement.dataset.terminalFrameRate='waiting';await invoke('smoke_terminal_action',{action:'check-frame-rate'});await wait(()=>document.documentElement.dataset.terminalFrameRate==='30');
  await invoke('smoke_terminal_action',{action:'dock'});await wait(async()=>!(await invoke('terminal_state')).detached);await choose(120);
  animation.cancel();node.remove();document.querySelector('.terminal-hide')?.click();
  await invoke('smoke_terminal_action',{action:'snapshot'});
  await invoke('smoke_finish',{result:{ok:true,measured,restarting,frameRate:120,maximumFrameRate:document.timeline.maximumFrameRate}});
 }catch(error){await invoke('smoke_finish',{result:{ok:false,error:stage+': '+String(error),dataFrameRate:document.documentElement.dataset.frameRate,stored:(await invoke('storage_bootstrap')).settings,animations:document.getAnimations().map(a=>({state:a.playState,pending:a.pending,frameRate:a.frameRate})),body:document.body.innerText.slice(0,1600)}});}
})();
