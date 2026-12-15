(async()=>{
 const invoke=window.__TAURI_INTERNALS__.invoke,pause=ms=>new Promise(r=>setTimeout(r,ms));let stage='boot';
 const assert=(ok,msg)=>{if(!ok)throw Error(msg);},wait=async find=>{for(let i=0;i<300;i++){const value=await find();if(value)return value;await pause(10);}throw Error('Timeout: '+stage);};
 const input=(selector,value)=>{const element=document.querySelector('dialog[open] '+selector);assert(element,'input exists '+selector);const type=element instanceof HTMLSelectElement?HTMLSelectElement:HTMLInputElement;Object.getOwnPropertyDescriptor(type.prototype,'value').set.call(element,value);element.dispatchEvent(new Event(element instanceof HTMLSelectElement?'change':'input',{bubbles:true}));};
 const button=text=>[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===text&&!b.closest('.ui-motion-ghost'));
 const settings=async()=>{document.querySelector('.main-navigation a[href$="/settings"]').click();(await wait(()=>document.querySelector('[data-settings-section="models"]'))).click();await wait(()=>button('Add connection')&&!button('Add connection').disabled);};
 const submit=async()=>{await pause(30);document.querySelector('dialog[open] form').requestSubmit();await wait(()=>!document.querySelector('dialog[open]'));};
 try{
  await wait(()=>document.querySelector('.chat-composer'));const boot=await invoke('storage_bootstrap'),restart=boot.settings.smokeBrowserUrl==='models-restart';await settings();
  const previewBase = boot.settings.smokeBrowserUrl?.startsWith('http://127.0.0.1:') ? boot.settings.smokeBrowserUrl : null;
  if(!restart){
   stage='connection form and key visibility';button('Add connection').click();await wait(()=>document.querySelector('input[name="connection-name"]'));input('[name="connection-name"]','LAN server');input('[name="base-url"]',previewBase??'http://192.168.1.10:1234/v1');
   document.querySelector('dialog[open] .option-menu-trigger[aria-label="Authentication"]').click();(await wait(()=>[...document.querySelectorAll('.option-menu:popover-open button')].find(b=>b.textContent.trim()==='Bearer token'))).click();await wait(()=>document.querySelector('dialog[open] [name="api-key"]'));input('[name="api-key"]','fixture-key-not-real');const key=document.querySelector('dialog[open] [name="api-key"]');assert(key.type==='password','key hidden initially');document.querySelector('[aria-label="Show API key"]').click();await wait(()=>key.type==='text');document.querySelector('[aria-label="Hide API key"]').click();await wait(()=>key.type==='password');await submit();assert(!document.querySelector('.models-table').textContent.includes('fixture-key'),'table never displays key');
   stage='cancel has no side effects';button('Add connection').click();await wait(()=>document.querySelector('dialog[open]'));button('Cancel').click();assert((await invoke('storage_bootstrap')).settings.modelCatalog.connections.length===1,'cancel does not save');
   for(const [name,id,thinking] of [['Qwen Think','qwen-think',true],['Qwen Standard','qwen-standard',false]]){
    stage='separate model form';button('Add model').click();await wait(()=>document.querySelector('dialog[open] [name="model-name"]'));assert(!document.querySelector('dialog[open] [name="api-key"]'),'model form is separate from API form');input('[name="model-name"]',name);input('[name="model-id"]',id);if(thinking)document.querySelector('dialog[open] [name="model-thinking"]').click();await submit();
   }
  }
  if (previewBase && !restart) {
   stage='one-shot model preview';
   const open = document.querySelector('.model-preview-launcher');
   const circle = open.getBoundingClientRect();
   assert(!open.closest('table') && circle.width===circle.height && getComputedStyle(open).borderRadius==='50%','launch is a floating circular button');
   const sessionsBefore = (await invoke('storage_bootstrap')).sessions;
   assert(!document.querySelector('.model-preview-dialog'),'preview stays hidden before clicking');
   open.click();
   const dialog = await wait(()=>document.querySelector('.model-preview-dialog[open]'));
   const field = dialog.querySelector('input');
   assert(document.activeElement===field,'preview focuses message input');
   const bounds = dialog.getBoundingClientRect();
   assert(bounds.right<=innerWidth && bounds.bottom<=innerHeight,'preview sits inside the window');
   assert(dialog.querySelector('.option-menu-trigger').textContent.trim()==='Qwen Think','defaults to the configured model');
   for (const [prompt, answer] of [['Chào bạn!', 'Xin chào!'], ['Say hello.', 'Hello!']]) {
    if (prompt==='Say hello.') {
     dialog.querySelector('.option-menu-trigger').click();
     (await wait(()=>[...dialog.querySelectorAll('.option-menu:popover-open button')].find(button=>button.textContent.trim()==='Qwen Standard'))).click();
     await wait(()=>dialog.querySelector('.option-menu-trigger').textContent.trim()==='Qwen Standard'
       && !dialog.querySelector('.model-preview-message'));
    }
    input('input',prompt);
    (await wait(()=>dialog.querySelector('button[type="submit"]:not(:disabled)'))).click();
    await wait(()=>dialog.querySelector('.model-preview-message:not([data-role="user"])')?.textContent===answer);
    assert(dialog.querySelectorAll('.model-preview-message').length===2,'only the latest exchange is displayed');
   }
   dialog.querySelector('[aria-label="Close dialog"]').click();
   await wait(()=>!document.querySelector('.model-preview-dialog[open]'));
   assert(JSON.stringify((await invoke('storage_bootstrap')).sessions)===JSON.stringify(sessionsBefore),'preview leaves chat storage untouched');
  }
  stage='compact table headers';
  const executionSettings=await wait(()=>document.querySelector('section[aria-label="Execution settings"]'));
  assert(!executionSettings.querySelector('table'),'execution settings use regular settings rows');
  for(const [label,key,value] of [['Model wait time','modelTimeoutSeconds',120],['Tool call limit','toolCallLimit',12]]){
    stage=label;
    const form=executionSettings.querySelector(`form[aria-label="${label}"]`);
    const menu=form.querySelector('.option-menu-trigger');
    const number=()=>form.querySelector('input[type="number"]');
    const save=()=>form.querySelector('button[type="submit"]:not(:disabled)');
    const choose=async optionLabel=>{
      menu.click();
      const option=await wait(()=>[...form.querySelectorAll('.option-menu:popover-open [role="menuitemradio"]')]
        .find(item=>item.textContent.trim()===optionLabel));
      option.click();
    };
    await wait(()=>!menu.disabled);
    if (!restart) {
      assert(menu.textContent.trim()==='Unlimited'&&!number()&&!save(),'unlimited mode only shows the dropdown');
      await choose('Set a limit');
      const field=await wait(number);
      assert(!save(),'a positive value is required before saving');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(field,String(value));
      field.dispatchEvent(new Event('input',{bubbles:true}));
      (await wait(save)).click();
      await wait(async()=>(await invoke('storage_bootstrap')).settings[key]===value);
    } else {
      assert(menu.textContent.trim()==='Set a limit'&&number()?.value===String(value),'numeric value survives restart');
      await choose('Unlimited');
      assert(!number(),'the number field is hidden in unlimited mode');
      (await wait(save)).click();
      await wait(async()=>(await invoke('storage_bootstrap')).settings[key]===null);
    }
  }
  stage='Colab action column alignment';
  const colabTable=document.querySelector('.colab-models-table');
  const actionHeading=colabTable.tHead.rows[0].cells[2];
  const ratio=actionHeading.getBoundingClientRect().width/colabTable.getBoundingClientRect().width;
  assert(Math.abs(ratio-.34)<.02,'Colab action column starts at the intended position');
  assert(!document.querySelector('.models-settings').textContent.includes('Seconds per model call.'),'redundant explanation is gone');
  const tables=[...document.querySelectorAll('.models-section .models-table')]
    .filter(table=>table.closest('.models-section').querySelector('.models-section-actions button'));
  assert(tables.length===2,'connection and model catalog tables rendered');
  const tableHeaderGaps=tables.map(table=>{
    const add=table.closest('.models-section').querySelector('.models-section-actions button');
    const frame=table.closest('.models-section-frame');
    assert(frame&&!frame.contains(add),'Add button sits outside the bordered frame');
    const heading=table.tHead.getBoundingClientRect();
    assert(Math.abs(heading.top-frame.getBoundingClientRect().top)<=1,'frame starts at the column headings');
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
  await invoke('smoke_finish',{result:{ok:true,restart,modelsSettings:true,executionSettings:true,keyMasked:true,thinking:true,tableHeaderGaps}});
 }catch(error){await invoke('smoke_finish',{result:{ok:false,stage,error:String(error)}});}
})();
