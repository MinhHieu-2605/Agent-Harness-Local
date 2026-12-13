(async()=>{
 const invoke=window.__TAURI_INTERNALS__.invoke,pause=ms=>new Promise(r=>setTimeout(r,ms));let stage='boot';
 const assert=(ok,msg)=>{if(!ok)throw Error(msg);},wait=async find=>{for(let i=0;i<300;i++){const value=await find();if(value)return value;await pause(10);}throw Error('Timeout: '+stage);};
 const input=(selector,value)=>{const element=document.querySelector('dialog[open] '+selector);assert(element,'input exists '+selector);const type=element instanceof HTMLSelectElement?HTMLSelectElement:HTMLInputElement;Object.getOwnPropertyDescriptor(type.prototype,'value').set.call(element,value);element.dispatchEvent(new Event(element instanceof HTMLSelectElement?'change':'input',{bubbles:true}));};
 const button=text=>[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===text&&!b.closest('.ui-motion-ghost'));
 const settings=async()=>{document.querySelector('.main-navigation a[href$="/settings"]').click();(await wait(()=>document.querySelector('[data-settings-section="models"]'))).click();await wait(()=>button('Add connection')&&!button('Add connection').disabled);};
 const submit=async()=>{await pause(30);document.querySelector('dialog[open] form').requestSubmit();await wait(()=>!document.querySelector('dialog[open]'));};
 try{
  await wait(()=>document.querySelector('.chat-composer'));const boot=await invoke('storage_bootstrap'),restart=boot.settings.smokeBrowserUrl==='models-restart';await settings();
  if(!restart){
   stage='connection form and key visibility';button('Add connection').click();await wait(()=>document.querySelector('input[name="connection-name"]'));input('[name="connection-name"]','LAN server');input('[name="base-url"]','http://192.168.1.10:1234/v1');
   document.querySelector('dialog[open] .option-menu-trigger[aria-label="Authentication"]').click();(await wait(()=>[...document.querySelectorAll('.option-menu:popover-open button')].find(b=>b.textContent.trim()==='Bearer token'))).click();await wait(()=>document.querySelector('dialog[open] [name="api-key"]'));input('[name="api-key"]','fixture-key-not-real');const key=document.querySelector('dialog[open] [name="api-key"]');assert(key.type==='password','key hidden initially');document.querySelector('[aria-label="Show API key"]').click();await wait(()=>key.type==='text');document.querySelector('[aria-label="Hide API key"]').click();await wait(()=>key.type==='password');await submit();assert(!document.querySelector('.models-table').textContent.includes('fixture-key'),'table never displays key');
   stage='cancel has no side effects';button('Add connection').click();await wait(()=>document.querySelector('dialog[open]'));button('Cancel').click();assert((await invoke('storage_bootstrap')).settings.modelCatalog.connections.length===1,'cancel does not save');
   for(const [name,id,thinking] of [['Qwen Think','qwen-think',true],['Qwen Standard','qwen-standard',false]]){
    stage='separate model form';button('Add model').click();await wait(()=>document.querySelector('dialog[open] [name="model-name"]'));assert(!document.querySelector('dialog[open] [name="api-key"]'),'model form is separate from API form');input('[name="model-name"]',name);input('[name="model-id"]',id);if(thinking)document.querySelector('dialog[open] [name="model-thinking"]').click();await submit();
   }
  }
  stage='compact table headers';
  const tables=[...document.querySelectorAll('.models-section .models-table')];
  assert(tables.length===2,'both model tables rendered');
  const tableHeaderGaps=tables.map(table=>{
    const add=table.closest('.models-section').querySelector('.models-section-actions button');
    const heading=table.tHead.getBoundingClientRect();
    const gap=heading.top-add.getBoundingClientRect().bottom;
    assert(gap>=0&&gap<=12,'table heading follows the Add button closely, got '+gap+' px');
    assert(table.getAttribute('aria-label'),'table keeps an accessible name');
    return gap;
  });
  stage='saved key masked on edit';document.querySelector('[aria-label="Edit connection: LAN server"]').click();await wait(()=>document.querySelector('dialog[open] [name="api-key"]'));assert(document.querySelector('dialog[open] [name="api-key"]').type==='password','key masked on reopen');assert(document.querySelector('dialog[open] [name="api-key"]').value==='fixture-key-not-real','key persisted locally');button('Cancel').click();
  stage='chat model and Thinking';document.querySelector('.main-navigation a[href$="/"]').click();const picker=await wait(()=>document.querySelector('.chat-model-menu-trigger'));assert(picker.textContent.includes('Qwen Think'),'default model visible in composer');const thinking=document.querySelector('.chat-thinking-toggle');assert(!thinking.disabled,'capability enables Thinking');if(!restart)thinking.click();await wait(()=>thinking.getAttribute('aria-checked')==='true');
  const saved=await wait(async()=>{const value=await invoke('storage_bootstrap');return value.sessions.some(s=>s.thinking===true)?value:null;});assert(saved.settings.modelCatalog.models.length===2,'catalog persisted');
  if(restart){
   stage='changing model clears unsupported Thinking';picker.click();(await wait(()=>[...document.querySelectorAll('.chat-model-menu button')].find(b=>b.textContent.includes('Qwen Standard')))).click();await wait(()=>thinking.disabled&&thinking.getAttribute('aria-checked')==='false');
   stage='delete confirmation and cascade';await settings();document.querySelector('[aria-label="Delete connection: LAN server"]').click();await wait(()=>document.querySelector('dialog[open][role="alertdialog"]'));assert((await invoke('storage_bootstrap')).settings.modelCatalog.models.length===2,'delete waits for confirmation');button('Delete').click();await wait(async()=>(await invoke('storage_bootstrap')).settings.modelCatalog.models.length===0);await wait(()=>!document.querySelector('dialog[open]'));document.querySelector('.main-navigation a[href$="/"]').click();await wait(()=>document.querySelector('.chat-model-menu-trigger')?.textContent.includes('Select model'));assert(document.querySelector('.chat-thinking-toggle').disabled,'deleted model cannot keep Thinking active');
  }
  await invoke('smoke_finish',{result:{ok:true,restart,modelsSettings:true,keyMasked:true,thinking:true,tableHeaderGaps}});
 }catch(error){await invoke('smoke_finish',{result:{ok:false,stage,error:String(error)}});}
})();
