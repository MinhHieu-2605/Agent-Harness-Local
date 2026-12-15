(async () => {
  const invoke = window.__TAURI_INTERNALS__.invoke;
  const wait = async (predicate, purpose) => {
    for (let attempt = 0; attempt < 200; attempt++) {
      if (await predicate()) return;
      await new Promise(resolve => setTimeout(resolve, 30));
    }
    throw new Error(purpose);
  };
  try {
    await wait(() => window.desktop && document.querySelector('.window-control--close'), 'Main window did not load');
    const initial = await invoke('colab_status');
    // Keep this fixture at the PTY attach gate. No terminal view starts a remote connection.
    const sshBefore = await invoke('terminal_create', {request:{
      shell:'ssh', projectId:null,
      ssh:{name:'Background fixture', host:'127.0.0.1', username:'fixture', port:1},
    }});
    if (!sshBefore.activeId) throw new Error('SSH fixture did not start');
    const other = await invoke('terminal_create', {request:{
      shell:'ssh', projectId:null,
      ssh:{name:'Foreground fixture', host:'127.0.0.1', username:'fixture', port:2},
    }});
    document.querySelector('.main-navigation a[href$="/settings"]').click();
    const trigger = () => document.querySelector('[aria-label="Keep SSH connections"][aria-haspopup="menu"]');
    await wait(() => trigger() && !trigger().disabled, 'SSH background setting did not load');
    trigger().click();
    const choose = () => [...document.querySelectorAll('.option-menu:popover-open [role="menuitemradio"]')]
      .find(item => item.textContent.trim() === 'Choose servers');
    await wait(choose, 'Choose servers option was not available');
    choose().click();
    const profile = () => [...document.querySelectorAll('.ssh-background-servers label')]
      .find(label => label.textContent.includes('Background fixture'));
    await wait(profile, 'SSH background profile did not load');
    profile().querySelector('input').click();
    const selectedId = other.sshProfiles.find(item => item.name === 'Background fixture').id;
    await wait(async () => (await invoke('storage_bootstrap')).settings.sshBackground?.profileIds.includes(selectedId),
      'Selected SSH server was not saved');
    if (initial.phase !== 'connected' || await invoke('background_close_action') !== 'hide') {
      throw new Error('Tray and the live Colab fixture are required');
    }
    document.querySelector('.window-control--close').click();
    await wait(async () => !await invoke('smoke_main_visible'), 'Closing did not hide the window');
    await invoke('smoke_trace', {stage: 'background-hidden'});
    await wait(() => invoke('smoke_main_visible'), 'Launching the shortcut did not reopen the window');
    const restored = await invoke('colab_status');
    if (restored.phase !== 'connected' || restored.connectedAt !== initial.connectedAt) {
      throw new Error('Colab was reconnected rather than kept alive');
    }
    await wait(async () => !(await invoke('terminal_state', {ssh:true})).sessions
      .some(session => session.id === other.activeId), 'Unselected SSH session was not closed');
    const sshAfter = await invoke('terminal_state', {ssh:true});
    if (!sshAfter.sessions.some(session => session.id === sshBefore.activeId && session.exitCode == null)) {
      throw new Error('The selected SSH PTY did not survive reopening the window');
    }
    if (sshAfter.sessions.some(session => session.id === other.activeId)) {
      throw new Error('The unselected SSH PTY survived reopening the window');
    }
    await invoke('smoke_trace', {stage: 'background-restored'});
    document.querySelector('.main-navigation a[href$="/settings"]').click();
    const toggle = () => document.querySelector('[aria-labelledby="background-running-label"]');
    await wait(() => toggle() && !toggle().disabled, 'Background setting did not load');
    if (toggle().getAttribute('aria-checked') !== 'true') throw new Error('Background running must default to enabled');
    toggle().click();
    await wait(async () => await invoke('background_close_action') === 'quit', 'Turning the switch off did not change the saved close action');
    if ((await invoke('colab_status')).phase !== 'connected') throw new Error('The switch ended the connection before closing the app');
    await invoke('smoke_trace', {stage: 'background-disabled-quit'});
    document.querySelector('.window-control--close').click();
  } catch (error) {
    await invoke('smoke_finish', {result:{ok:false,error:String(error)}});
  }
})();
