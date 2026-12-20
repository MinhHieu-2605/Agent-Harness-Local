(async()=>{
 const invoke=window.__TAURI_INTERNALS__.invoke,pause=ms=>new Promise(r=>setTimeout(r,ms));let stage='boot';
 const assert=(ok,msg)=>{if(!ok)throw Error(msg);},wait=async find=>{for(let i=0;i<300;i++){const value=await find();if(value)return value;await pause(10);}throw Error('Timeout: '+stage);};
 const input=(selector,value,scope='dialog[open]')=>{const element=document.querySelector(scope+' '+selector);assert(element,'input exists '+selector);const type=element instanceof HTMLSelectElement?HTMLSelectElement:element instanceof HTMLTextAreaElement?HTMLTextAreaElement:HTMLInputElement;Object.getOwnPropertyDescriptor(type.prototype,'value').set.call(element,value);element.dispatchEvent(new Event(element instanceof HTMLSelectElement?'change':'input',{bubbles:true}));};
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
   const preview = await wait(()=>document.querySelector('.model-preview-section'));
   const limits = document.querySelector('.model-execution-settings');
   const sessionsBefore = (await invoke('storage_bootstrap')).sessions;
   const field = preview.querySelector('textarea');
   const messages = preview.querySelector('[role="log"]');
   const picker = preview.querySelector('.chat-model-menu-trigger');
   assert(limits.getBoundingClientRect().bottom <= preview.getBoundingClientRect().top,'preview follows the tool limits');
   assert(field.getClientRects().length && !preview.closest('dialog') && !document.querySelector('.model-preview-launcher'),'the input is visible inline');
   const sendButton = preview.querySelector('button[type="submit"]');
   assert(picker.getBoundingClientRect().top >= field.getBoundingClientRect().bottom,'the model picker is below the input');
   assert(Math.abs(picker.getBoundingClientRect().right - sendButton.getBoundingClientRect().left) <= 12,'the model picker sits next to Send');
   assert(messages.getBoundingClientRect().bottom <= field.getBoundingClientRect().top,'messages appear above the composer');
   const frame = preview.querySelector('.model-preview-chat');
   const frameBounds = frame.getBoundingClientRect();
   const composerBounds = field.form.getBoundingClientRect();
   assert(parseFloat(getComputedStyle(frame).borderTopWidth) > 0 &&
     frameBounds.top < messages.getBoundingClientRect().top && frameBounds.bottom > composerBounds.bottom,
     'the outer frame encloses the transcript and composer');
   const emptyHeight = messages.getBoundingClientRect().height;
   assert(emptyHeight >= 160 && emptyHeight <= 208 && field.getBoundingClientRect().height >= 32,
     'the preview reserves enough room for reading and multiline input');
   assert(frame.getBoundingClientRect().height <= 345,'the composer and taller transcript fit under the settings');
   assert(picker.textContent.trim()==='Qwen Think','defaults to the configured model');
   for (const [prompt, answer] of [['Chào bạn!', 'Xin chào!'], ['Say hello.', 'Hello!']]) {
    if (prompt==='Say hello.') {
     picker.click();
     const option = await wait(()=>[...preview.querySelectorAll('.chat-model-menu:popover-open button')]
       .find(button=>button.textContent.includes('Qwen Standard')));
     assert(option.querySelector('.chat-model-provider')?.textContent==='LAN server','picker shows the saved connection');
     const colabOption = [...preview.querySelectorAll('.chat-model-menu:popover-open button')]
       .find(button=>button.textContent.includes('Colab GPU'));
     assert(colabOption?.disabled && colabOption.textContent.includes('Not connected'),'disconnected Colab remains visible but disabled');
     option.click();
     await wait(()=>picker.textContent.trim()==='Qwen Standard'
       && !preview.querySelector('.model-preview-message'));
    }
    input('textarea',prompt,'.model-preview-section');
    const submit = await wait(()=>preview.querySelector('button[type="submit"]:not(:disabled)'));
    if (prompt==='Say hello.') {
     const newline = new KeyboardEvent('keydown',{key:'Enter',shiftKey:true,bubbles:true,cancelable:true});
     field.dispatchEvent(newline);
     assert(!newline.defaultPrevented,'Shift+Enter keeps multiline entry');
     field.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
    } else {
     submit.click();
    }
    await wait(()=>preview.querySelector('.model-preview-message:not([data-role="user"])')?.textContent===answer);
    assert(preview.querySelectorAll('.model-preview-message').length===2,'only the latest exchange is displayed');
    assert(Math.abs(messages.getBoundingClientRect().height - emptyHeight) < 2,'short replies keep the composer in place');
   }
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
  stage='Colab model selection';
  const colabPanel=document.querySelector('.colab-models');
  const choices=colabPanel.querySelectorAll('input[type="checkbox"]');
  assert(choices.length===4,'four model choices');
  assert(colabPanel.scrollWidth<=colabPanel.clientWidth+1,'model choices fit the settings panel');
  const grid=colabPanel.querySelector('table');
  assert(grid.tHead.rows[0].cells.length===3 && grid.tBodies[0].rows.length===4,'three columns and four models');
  assert(grid.querySelectorAll('[data-state="disconnected"]').length===4,'initially disconnected');
  assert(getComputedStyle(choices[0]).appearance==='none','custom checkbox');
  assert(grid.querySelector('.colab-model-actions').rowSpan===4,'shared notebook control');
  const badge=grid.querySelector('.colab-model-status');
  const probe=document.createElement('span');
  colabPanel.appendChild(probe);
  for(const [state,tone] of [['connected','success'],['error','danger'],['disconnected','warning']]){
    badge.dataset.state=state;
    probe.style.color='var(--color-'+tone+')';
    assert(getComputedStyle(badge).color===getComputedStyle(probe).color,'Colab status color '+state);
  }
  probe.remove();
  const connect=colabPanel.querySelector('.colab-model-actions button');
  assert(grid.parentElement.parentElement.lastElementChild===grid.parentElement,'table ends the Colab frame');
  const enabled=[...choices].filter(input=>input.checked);
  try {
    enabled.forEach(input=>input.click());
    await wait(()=>connect.disabled);
  } finally {
    enabled.forEach(input=>input.click());
  }
  stage='Colab add dialog';
  colabPanel.querySelector('.colab-models-header button').click();
  await wait(()=>document.querySelector('dialog[open] [name="colab-repo"]'));
  input('[name="colab-name"]','Smoke custom');
  input('[name="colab-repo"]','apex-test/sample_2');
  await submit();
  const custom=await wait(()=>[...grid.rows].find(row=>row.textContent.includes('Smoke custom')));
  assert(custom.querySelector('input').checked,'new model selected');
  stage='Colab edit dialog';
  custom.querySelector('button').click();
  await wait(()=>document.querySelector('dialog[open] [name="colab-name"]'));
  input('[name="colab-name"]','Updated custom');
  await submit();
  await wait(()=>custom.textContent.includes('Updated custom'));
  stage='Colab delete dialog';
  custom.querySelector('.model-delete').click();
  await wait(()=>document.querySelector('dialog[open]'));
  (await wait(()=>button('Delete'))).click();
  await wait(()=>grid.tBodies[0].rows.length===4);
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
  stage='chat model and Thinking';document.querySelector('.main-navigation a[href$="/"]').click();const picker=await wait(()=>document.querySelector('.chat-window .chat-model-menu-trigger'));assert(picker.textContent.includes('Qwen Think'),'default model visible in composer');const thinking=document.querySelector('.chat-thinking-toggle');assert(!thinking.disabled,'capability enables Thinking');if(!restart)thinking.click();await wait(()=>thinking.getAttribute('aria-checked')==='true');
  const saved=await wait(async()=>{const value=await invoke('storage_bootstrap');return value.sessions.some(s=>s.thinking===true)?value:null;});assert(saved.settings.modelCatalog.models.length===2,'catalog persisted');
  if(restart){
   stage='changing model clears unsupported Thinking';picker.click();(await wait(()=>[...document.querySelectorAll('.chat-window .chat-model-menu button')].find(b=>b.textContent.includes('Qwen Standard')))).click();await wait(()=>thinking.disabled&&thinking.getAttribute('aria-checked')==='false');
   stage='delete confirmation and cascade';await settings();document.querySelector('[aria-label="Delete connection: LAN server"]').click();await wait(()=>document.querySelector('dialog[open][role="alertdialog"]'));assert((await invoke('storage_bootstrap')).settings.modelCatalog.models.length===2,'delete waits for confirmation');button('Delete').click();await wait(async()=>(await invoke('storage_bootstrap')).settings.modelCatalog.models.length===0);await wait(()=>!document.querySelector('dialog[open]'));document.querySelector('.main-navigation a[href$="/"]').click();await wait(()=>document.querySelector('.chat-window .chat-model-menu-trigger')?.textContent.includes('Select model'));assert(document.querySelector('.chat-thinking-toggle').disabled,'deleted model cannot keep Thinking active');
  }
  await invoke('smoke_finish',{result:{ok:true,restart,modelsSettings:true,executionSettings:true,keyMasked:true,thinking:true,tableHeaderGaps}});
 }catch(error){await invoke('smoke_finish',{result:{ok:false,stage,error:String(error)}});}
})();
