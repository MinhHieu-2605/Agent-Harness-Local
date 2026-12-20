// Loaded only by the native-smoke Cargo feature; all data uses an isolated test directory.
(async () => {
  const invoke = window.__TAURI_INTERNALS__.invoke;
  const assert = (ok, message) => { if (!ok) throw new Error(message); };
  let browserStage='before browser';
  try {
    const boot = await invoke('storage_bootstrap');
    if (typeof boot.settings.smokePromptProject === 'boolean') {
      const waitFor = async (find, message) => {
        for (let attempt = 0; attempt < 200; attempt++) {
          const value = await find();
          if (value) return value;
          await new Promise(resolve => setTimeout(resolve, 50));
        }
        throw new Error(message);
      };
      const send = await waitFor(() => document.querySelector('.chat-send-button:not(:disabled)'), 'Prompt smoke composer');
      send.click();
      const row = await waitFor(() => {
        const elements = [...document.querySelectorAll('.chat-message--assistant')];
        return elements.find(element => element.textContent.includes('Prompt smoke finished'));
      }, 'Prompt smoke assistant reply');
      const documentName = boot.settings.smokePromptProject ? 'modes/project/project.md' : 'modes/project/no-project.md';
      const text = row.textContent;
      for (const expected of ['system-root.md', 'runtime_environment', documentName, 'check_environment',
        'read_prompt_document', 'query-analysis.md', 'read_tool_catalog', 'read_tool_guide', 'Prompt smoke finished']) {
        assert(text.includes(expected), 'Missing prompt log: ' + expected);
      }
      const reply = await waitFor(async () => {
        const session = await invoke('storage_load_session', {id: 'smoke-session'});
        return session.messages.find(message => message.content === 'Prompt smoke finished');
      }, 'Saved prompt smoke reply');
      const paths = reply.promptDocuments.map(document => document.path);
      assert(paths.join(',') === 'system-root.md,runtime_environment', 'Only transmitted prompt sections are saved');
      assert(!reply.promptDocuments.some(document => document.output.includes('<document name=')), 'Prompt log excludes internal routing documents');
      const lookupOrder = reply.activities.map(activity => activity.preview.name);
      assert(lookupOrder.join(',') === 'check_environment,read_prompt_document,read_tool_catalog,read_tool_guide', 'Model loads documents in order');
      const analysis = JSON.parse(reply.activities[1].output);
      assert(analysis.document.path === 'query-analysis.md' && analysis.document.content.startsWith('<query_analysis>'), 'Model call returned analysis XML');
      const check = reply.activities.find(activity => activity.preview.name === 'check_environment');
      const result = JSON.parse(check.output);
      assert(result.environment.project_selected === boot.settings.smokePromptProject, 'BE verifies selected project');
      assert(result.loaded.find(item => item.item === 'project').file === documentName, 'BE checked the same project document');
      await invoke('smoke_finish', {result: {ok:true, promptProject:boot.settings.smokePromptProject}});
      return;
    }
    if (boot.settings.smokeBrowserUrl === 'chat-source-close') {
      const waitUntil = async check => {
        for (let i=0; i<200; i++) {
          if (await check()) return;
          await new Promise(resolve=>setTimeout(resolve,50));
        }
        throw Error('Timed out at '+browserStage);
      };
      const state = () => invoke('browser_control',{request:{action:'state'}});
      const chat = () => document.querySelector('#workspace-chat-view')?.hidden === false;
      await waitUntil(chat);
      for (const action of ['close', 'os-close']) {
        browserStage='open source for '+action;
        await invoke('browser_open_source',{url:'https://example.org/'});
        await waitUntil(async()=>{const s=await state();return s.detached && s.visible;});
        await new Promise(resolve=>setTimeout(resolve,500));
        browserStage='close source using '+action;
        await invoke('smoke_browser_action',{action});
        await waitUntil(async()=>!(await state()).detached);
        await new Promise(resolve=>setTimeout(resolve,300));
        const after=await state();
        assert(chat() && !after.hasPage && !after.visible && after.tabs.every(t=>!t.url), 'source survived close or covered chat');
      }
      document.querySelector('button[aria-controls="workspace-browser-view"]').click();
      await waitUntil(()=>!chat());
      await invoke('browser_control',{request:{action:'detach'}});
      await waitUntil(async()=>(await state()).detached);
      await invoke('smoke_browser_action',{action:'close'});
      await waitUntil(async()=>!(await state()).detached);
      assert(!chat(),'manual detach must return to Browser');
      await invoke('smoke_finish',{result:{ok:true,chatSourceClose:true}});
      return;
    }
    assert(boot.sessions.length === 1 && !('draft' in boot.sessions[0]), 'bootstrap must contain metadata only');
    const saved = await invoke('storage_load_session', { id: 'smoke-session' });
    assert(saved.draft === 'Native restart persistence' || saved.draft === 'Seed draft', 'stored draft');
    const root = await invoke('workspace_reopen', { projectId: 'smoke-project' });
    assert(root.entries.some(entry => entry.relativePath === 'src' && entry.loaded === true), 'workspace tree includes loaded directory');
    assert(root.entries.some(entry => entry.relativePath === 'src/main.ts'), 'workspace tree includes nested file');
    const branch = await invoke('workspace_list', { request: { workspaceId: root.workspaceId, relativePath: 'src' } });
    assert(branch.entries.some(entry => entry.relativePath === 'src/main.ts'), 'workspace branch listing');
    const file = await invoke('file_read', { request: { workspaceId: root.workspaceId, relativePath: 'src/main.ts' } });
    assert(file.ok && file.content.includes('answer'), 'native read');
    const denied = await invoke('file_read', { request: { workspaceId: root.workspaceId, relativePath: '../escape' } });
    assert(!denied.ok, 'traversal blocked');
    const next = { ...saved, draft: 'Native restart persistence', expectedRevision: saved.revision ?? 0, revision: (saved.revision ?? 0) + 1 };
    const result = await invoke('storage_save_session', { session: next });
    assert(result.revision === next.revision, 'revision ack');
    let stale = false;
    try { await invoke('storage_save_session', { session: next }); } catch { stale = true; }
    assert(stale, 'stale CAS blocked');
    const readback = await invoke('storage_load_session', { id: 'smoke-session' });
    assert(readback.draft === next.draft, 'readback');
    // Wait for the real React bootstrap + lazy body hydration, without interacting with user data.
    const deadline = Date.now() + 12000;
    while (!document.querySelector('.chat-composer textarea') && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 50));
    const composer = document.querySelector('.chat-composer textarea');
    assert(composer && document.querySelector('.chat-window'), 'React loaded in real WebKit');
    assert(document.querySelector('h1')?.textContent || document.querySelector('.chat-window-heading'), 'UI header');
    // Exercise actual disclosure -> React hook -> Rust lazy listing, including a second level.
    const waitFor = async (find) => {
      const end = Date.now() + 8000;
      while (Date.now() < end) { const value = find(); if (value) return value; await new Promise(resolve => setTimeout(resolve, 30)); }
      throw new Error('Timed out waiting for a folder branch');
    };
    const terminalSessions=await window.runTerminalSmoke(invoke,assert,waitFor);
    document.querySelector('button[aria-controls="folder-window"][aria-expanded="false"]')?.click();
    const findSummary = name => [...document.querySelectorAll('#folder-window summary')].find(summary => summary.querySelector('span')?.textContent === name);
    const src = await waitFor(() => findSummary('src'));
    src.click();
    const nested = await waitFor(() => findSummary('nested'));
    assert(src.parentElement.open, 'first branch stays expanded after loading');
    nested.click();
    await waitFor(() => [...document.querySelectorAll('#folder-window .file-tree-file')].find(button => button.textContent === 'deep.ts'));
    assert(nested.parentElement.open, 'nested branch stays expanded after loading');
    document.querySelector('.main-navigation a[href$="/settings"]').click();
    const appearance = await waitFor(() => document.querySelector('[data-settings-section="appearance"]'));
    appearance.click();
    const systemChoice = await waitFor(() => !document.querySelector('.appearance-fieldset')?.disabled && document.querySelector('.theme-option input[value="system"]'));
    systemChoice.click();
    const systemTheme = await invoke('system_theme');
    await waitFor(() => document.documentElement.dataset.theme === systemTheme);
    console.log('SYSTEM_THEME_DIAGNOSTIC=' + JSON.stringify({reported:systemTheme, applied:document.documentElement.dataset.theme}));
    const light = await waitFor(() => !document.querySelector('.appearance-fieldset')?.disabled && document.querySelector('.theme-option input[value="light"]'));
    light.click();
    document.querySelector('.language-menu-trigger').click();
    const languageOption = await waitFor(() => document.querySelector('.language-menu:popover-open [data-language="vi"]'));
    languageOption.click();
    await waitFor(() => document.documentElement.lang === 'vi' && document.documentElement.dataset.theme === 'light');
    assert(document.querySelector('.settings-content h1').textContent === 'Giao diện', 'native Vietnamese UI');
    let persisted;
    for (let attempt = 0; attempt < 100; attempt++) {
      persisted = await invoke('storage_bootstrap');
      if (persisted.settings.language === 'vi' && persisted.settings.theme === 'light') break;
      await new Promise(resolve => setTimeout(resolve, 30));
    }
    assert(persisted.settings.language === 'vi' && persisted.settings.theme === 'light', 'native appearance preferences saved');
    // Native child webview must render a real page, preserve history and never break trusted IPC.
    document.querySelector('button[aria-controls="workspace-browser-view"]').click();
    const address = await waitFor(() => document.querySelector('.browser-url-field input:not(:disabled)'));
    const inputValue = (value) => {Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(address,value);address.dispatchEvent(new Event('input',{bubbles:true}));};
    const browserState = async (check) => {
      const end=Date.now()+12000;let last;
      while(Date.now()<end){const state=await invoke('browser_control',{request:{action:'state'}});last=state;if(state&&check(state))return state;await new Promise(resolve=>setTimeout(resolve,80));}
      throw new Error('Browser preview did not reach the expected state: '+JSON.stringify(last));
    };
    // Docking publishes ownership before GTK finishes reparenting; wait for its explicit transient rejection.
    const detachBrowser=async(request={action:'detach'})=>{const end=Date.now()+8000;while(true){try{return await invoke('browser_control',{request});}catch(error){if(!String(error).includes('Browser is returning to the app.')||Date.now()>end)throw error;await new Promise(resolve=>setTimeout(resolve,40));}}};
    const embeddedCanvas=document.querySelector('.browser-canvas').getBoundingClientRect(),embeddedViewport=document.querySelector('.browser-viewport').getBoundingClientRect();
    assert(Math.abs(embeddedCanvas.width-embeddedViewport.width)<1&&Math.abs(embeddedCanvas.height-embeddedViewport.height)<1,'desktop browser fills the embedded workspace');
    browserStage='detach empty browser';await invoke('smoke_trace',{stage:browserStage});
    (await waitFor(()=>document.querySelector('.browser-detach:not(:disabled)'))).click();
    const emptyDetached=await browserState(state=>state.detached&&!state.hasPage);
    assert(emptyDetached.detached&&!emptyDetached.hasPage,'empty browser can detach before entering a URL');
    browserStage='rounded detached frame';await invoke('smoke_trace',{stage:browserStage});
    await new Promise(resolve=>setTimeout(resolve,800));
    const chrome=await invoke('smoke_browser_frame');
    assert(chrome.backgroundAlpha===0&&chrome.corners.every(alpha=>alpha===0)&&chrome.centerAlpha===255,'detached window has transparent rounded corners: '+JSON.stringify(chrome));
    const ui=await invoke('browser_preferences');
    const expectedBookmark=(boot.settings.browserBookmarks||[]).some(item=>item.url==='https://example.com/');
    assert(Boolean(emptyDetached.bookmarks.some(item=>item.url==='https://example.com/'))===expectedBookmark,'bookmarks match native storage');
    if(new URL(boot.settings.smokeBrowserUrl).searchParams.get('phase')==='1')assert(expectedBookmark,'bookmark survives a second native process');
    assert(ui.sessions.length===0&&ui.folders.length===0&&!('folderModes' in ui.settings),'browser chrome receives UI preferences only');
    await invoke('browser_control',{request:{action:'dock'}});
    await waitFor(()=>!address.disabled);
    browserStage='open A';await invoke('smoke_trace',{stage:browserStage});
    inputValue(boot.settings.smokeBrowserUrl);
    await waitFor(()=>!document.querySelector('.browser-url-field button[type="submit"]').disabled);
    document.querySelector('.browser-addressbar').requestSubmit();
    await browserState(state=>state.title==='Apex Browser Fixture A'&&!state.loading);
    browserStage='website favicon';await invoke('smoke_trace',{stage:browserStage});
    const branded=await browserState(state=>state.tabs.find(tab=>tab.id===state.activeTabId)?.favicon?.startsWith('data:image/png;base64,'));
    await waitFor(()=>{const icon=document.querySelector('.browser-tab[data-active="true"] img');return icon?.complete&&icon.naturalWidth>0;});
    browserStage='recover cached favicon without notify';await invoke('smoke_trace',{stage:browserStage});
    await invoke('smoke_forget_favicon');
    await browserState(state=>state.tabs.some(tab=>tab.id===state.activeTabId&&tab.favicon===branded.tabs.find(item=>item.id===branded.activeTabId).favicon));
    assert((await invoke('storage_bootstrap')).sessions.length===1,'storage works with multiple webviews');
    assert((await invoke('file_read',{request:{workspaceId:root.workspaceId,relativePath:'src/main.ts'}})).ok,'file capability works with browser open');
    assert(typeof (await invoke('window_action',{target:'main',action:'state'})).isMaximized==='boolean','window controls work with browser open');
    browserStage='terminal browser geometry';await invoke('smoke_trace',{stage:browserStage});
    const fullHeight=document.querySelector('.browser-viewport').getBoundingClientRect().height;
    document.querySelector('.terminal-toggle').click();
    await waitFor(()=>document.querySelector('.browser-viewport').getBoundingClientRect().height<fullHeight-100);
    await browserState(value=>value.visible&&value.viewportHeight<fullHeight-100);
    document.querySelector('.terminal-maximize').click();await browserState(value=>!value.visible);
    document.querySelector('.terminal-maximize').click();await browserState(value=>value.visible);
    document.querySelector('.terminal-hide').click();await waitFor(()=>document.querySelector('.browser-viewport').getBoundingClientRect().height>=fullHeight-1);
    await invoke('terminal_close',{id:terminalSessions.bash,force:true});
    browserStage='popover exit protects native page';await invoke('smoke_trace',{stage:browserStage});
    document.querySelector('.browser-bookmarks-trigger').click();const fadingMenu=await waitFor(()=>document.querySelector('.browser-bookmarks-list:popover-open'));await browserState(value=>!value.visible);await new Promise(resolve=>setTimeout(resolve,50));fadingMenu.hidePopover();await new Promise(resolve=>setTimeout(resolve,120));
    if(CSS.supports('transition-behavior','allow-discrete')&&fadingMenu.getAnimations().some(animation=>animation.playState==='running'||animation.playState==='paused'))assert(!(await invoke('browser_control',{request:{action:'state'}})).visible,'native page stays hidden until menu exit completes');
    await browserState(value=>value.visible);
    browserStage='open B';await invoke('smoke_trace',{stage:browserStage});
    inputValue(boot.settings.smokeBrowserUrl.replace('/a?','/b?'));
    await new Promise(resolve=>setTimeout(resolve,30));document.querySelector('.browser-addressbar').requestSubmit();
    await browserState(state=>state.title==='Apex Browser Fixture B'&&state.canGoBack&&!state.loading);
    await browserState(state=>{const icon=state.tabs.find(tab=>tab.id===state.activeTabId)?.favicon;return icon&&icon!==branded.tabs.find(tab=>tab.id===branded.activeTabId).favicon;});
    await waitFor(()=>!document.querySelector('.browser-back').disabled);
    browserStage='back to A';await invoke('smoke_trace',{stage:browserStage});
    document.querySelector('.browser-back').click();
    await browserState(state=>state.title==='Apex Browser Fixture A'&&state.canGoForward&&!state.loading);
    browserStage='multiple tabs';await invoke('smoke_trace',{stage:browserStage});
    const firstTab=(await invoke('browser_control',{request:{action:'state'}})).activeTabId;
    document.querySelector('.browser-new-tab').click();
    const blankTab=await browserState(state=>state.tabs.length===2&&!state.hasPage);
    assert(blankTab.activeTabId!==firstTab,'new tab has an independent identity');
    inputValue(boot.settings.smokeBrowserUrl.replace('/a?','/b?'));
    await new Promise(resolve=>setTimeout(resolve,30));document.querySelector('.browser-addressbar').requestSubmit();
    await browserState(state=>state.title==='Apex Browser Fixture B'&&!state.loading);
    await invoke('browser_control',{request:{action:'switch-tab',tabId:firstTab}});
    await browserState(state=>state.title==='Apex Browser Fixture A'&&state.canGoForward);
    await browserState(state=>state.tabs.length===2&&state.activeTabId===firstTab);
    browserStage='tablet logical viewport';await invoke('smoke_trace',{stage:browserStage});
    document.querySelectorAll('.browser-presets button')[1].click();
    await browserState(state=>state.viewportScale<1&&Math.abs(state.viewportWidth/state.viewportScale-768)<4&&Math.abs(state.viewportHeight/state.viewportScale-1024)<4&&state.visible);
    browserStage='mobile resize';await invoke('smoke_trace',{stage:browserStage});
    document.querySelector('.browser-presets button:last-child').click();
    await new Promise(resolve=>setTimeout(resolve,200));
    const resized = await browserState(state=>state.viewportScale<1&&Math.abs(state.viewportWidth/state.viewportScale-390)<4&&Math.abs(state.viewportHeight/state.viewportScale-844)<4&&state.visible&&Math.abs(state.viewportWidth-document.querySelector('.browser-viewport').getBoundingClientRect().width)<=1&&Math.abs(state.viewportHeight-document.querySelector('.browser-viewport').getBoundingClientRect().height)<=1);
    const viewport=document.querySelector('.browser-viewport').getBoundingClientRect();
    assert(Math.abs(resized.viewportWidth-viewport.width)<=1,'native viewport width follows frame');
    assert(Math.abs(resized.viewportHeight-viewport.height)<=1,'native viewport height follows frame');
    // App dialogs must cover the page instead of appearing behind the native web surface.
    browserStage='dialog hide';await invoke('smoke_trace',{stage:browserStage});
    document.querySelector('.chat-section-add .icon--folder-plus').closest('button').click();
    await waitFor(()=>document.querySelector('dialog[open]'));
    await browserState(state=>!state.visible);
    browserStage='dialog restore';await invoke('smoke_trace',{stage:browserStage});
    document.querySelector('dialog .ui-dialog-heading button').click();
    await browserState(state=>state.visible);
    browserStage='switch chat';await invoke('smoke_trace',{stage:browserStage});
    document.querySelector('button[aria-controls="workspace-chat-view"]').click();
    await browserState(state=>!state.visible);
    document.querySelector('button[aria-controls="workspace-browser-view"]').click();
    browserStage='restore browser';await invoke('smoke_trace',{stage:browserStage});
    await browserState(state=>state.visible&&state.title==='Apex Browser Fixture A');
    const browserViewport={width:390,height:844};
    browserStage='detach browser';await invoke('smoke_trace',{stage:browserStage});
    await detachBrowser({action:'detach',bounds:{x:viewport.x,y:viewport.y,width:viewport.width,height:viewport.height}});
    const detached=await browserState(state=>state.detached&&state.visible&&state.title==='Apex Browser Fixture A');
    assert(detached.canGoForward,'detaching keeps browser history');
    const loadedChrome=await invoke('smoke_browser_frame');assert(loadedChrome.corners.every(alpha=>alpha===0),'rounded corners remain with a real website open');
    await invoke('browser_control',{request:{action:'hide'}});
    assert((await invoke('browser_control',{request:{action:'state'}})).visible,'main window cannot hide detached browser');
    browserStage='dock from detached browser toolbar';await invoke('smoke_trace',{stage:browserStage});
    await invoke('smoke_browser_action',{action:'close-main'});
    for(let i=0;i<40&&await invoke('smoke_main_visible');i++)await new Promise(resolve=>setTimeout(resolve,50));
    assert(!(await invoke('smoke_main_visible')),'main close hides instead of destroying the docking target');
    await invoke('smoke_browser_action',{action:'maximize'});
    await browserState(state=>state.maximized);
    await invoke('smoke_browser_action',{action:'dock'});
    const docked=await browserState(state=>!state.detached&&state.visible&&state.title==='Apex Browser Fixture A');
    assert(docked.canGoForward,'docking keeps browser history');
    assert(await invoke('smoke_main_visible'),'docking restores a hidden main window');
    browserStage='detached X returns to app';await invoke('smoke_trace',{stage:browserStage});
    await detachBrowser();
    await browserState(state=>state.detached&&state.visible);
    await invoke('smoke_browser_action',{action:'close'});
    await browserState(state=>!state.detached&&state.visible&&state.tabs.length===2&&state.title==='Apex Browser Fixture A'&&state.canGoForward);
    browserStage='OS close returns browser to app';await invoke('smoke_trace',{stage:browserStage});
    await detachBrowser();
    await browserState(state=>state.detached&&state.visible);
    await invoke('smoke_browser_action',{action:'os-close'});
    await browserState(state=>!state.detached&&state.visible&&state.tabs.length===2&&state.title==='Apex Browser Fixture A');
    await invoke('browser_control',{request:{action:'switch-tab',tabId:blankTab.activeTabId}});
    await browserState(state=>state.visible&&state.title==='Apex Browser Fixture B'&&!state.canGoBack);
    await invoke('browser_control',{request:{action:'switch-tab',tabId:firstTab}});
    await browserState(state=>state.visible&&state.title==='Apex Browser Fixture A'&&state.canGoForward);
    await invoke('browser_control',{request:{action:'close-tab',tabId:blankTab.activeTabId}});
    await browserState(state=>state.tabs.length===1&&state.activeTabId===firstTab&&state.visible);
    if(new URL(boot.settings.smokeBrowserUrl).searchParams.get('phase')==='0'){
      browserStage='real Gemini favicon';await invoke('smoke_trace',{stage:browserStage});
      inputValue('https://gemini.google.com/app?hl=vi');
      await new Promise(resolve=>setTimeout(resolve,30));document.querySelector('.browser-addressbar').requestSubmit();
      const gemini=await browserState(state=>/gemini\.google\.com/.test(state.url)&&/Gemini/i.test(state.title)&&state.tabs.some(tab=>tab.id===state.activeTabId&&tab.favicon&&tab.favicon!==branded.tabs.find(item=>item.id===branded.activeTabId).favicon));
      await invoke('smoke_forget_favicon');
      await browserState(state=>state.tabs.some(tab=>tab.id===state.activeTabId&&tab.favicon===gemini.tabs.find(item=>item.id===gemini.activeTabId).favicon));
      await waitFor(()=>{const icon=document.querySelector('.browser-tab[data-active="true"] img');return icon?.complete&&icon.naturalWidth>0;});
    }
    browserStage='real HTTPS website';await invoke('smoke_trace',{stage:browserStage});
    inputValue('https://example.com');
    await new Promise(resolve=>setTimeout(resolve,30));document.querySelector('.browser-addressbar').requestSubmit();
    const external=await browserState(state=>state.title==='Example Domain'&&!state.loading);
    assert(external.url.startsWith('https://example.com'),'real HTTPS website');
    browserStage='bookmark website';await invoke('smoke_trace',{stage:browserStage});
    const star=await waitFor(()=>document.querySelector('.browser-bookmark-toggle:not(:disabled)'));
    if(star.getAttribute('aria-pressed')==='true'){star.click();await browserState(state=>!state.bookmarks.some(item=>item.url===external.url));await waitFor(()=>star.getAttribute('aria-pressed')==='false');}
    star.click();await browserState(state=>state.bookmarks.some(item=>item.url===external.url));
    document.querySelector('.browser-bookmarks-trigger').click();
    await waitFor(()=>document.querySelector('.browser-bookmarks-list:popover-open .ui-menu-item'));
    document.querySelector('.browser-bookmarks-list .ui-menu-item').click();
    await browserState(state=>state.visible&&state.title==='Example Domain'&&!state.loading);
    const bookmarkPrefs=await invoke('browser_preferences');assert(bookmarkPrefs.settings.browserBookmarks.some(item=>item.url===external.url),'bookmark stored in native SQLite');
    document.querySelector('.browser-tab[data-active="true"] .browser-tab-close').click();
    await waitFor(()=>document.querySelector('.browser-empty-state'));
    const featureSupport = { popover: 'showPopover' in HTMLElement.prototype, anchor: CSS.supports('anchor-name: --test'), fieldSizing: CSS.supports('field-sizing: content') };
    await invoke('smoke_finish', { result: { ok: true, featureSupport, browserViewport, systemTheme, persistedDraft: saved.draft, persistedLanguage: boot.settings.language, body: readback.draft } });
  } catch (error) { const ts=await invoke('terminal_state');for(const session of ts.sessions){const o=await invoke('terminal_read',{id:session.id,cursor:0});await invoke('smoke_trace',{stage:'TERMINAL_RAW='+JSON.stringify(atob(o.data))});}await invoke('smoke_finish', { result: { ok: false, error: browserStage+': '+String(error), body: document.body.innerText.slice(0, 1800) } }); }
})();
