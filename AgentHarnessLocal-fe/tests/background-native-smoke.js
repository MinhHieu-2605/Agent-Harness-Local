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
    if (initial.phase !== 'connected' || !await invoke('has_background_connections')) {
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
    const sshAfter = await invoke('terminal_state', {ssh:true});
    if (sshAfter.activeId !== sshBefore.activeId || sshAfter.sessions[0]?.exitCode != null) {
      throw new Error('SSH PTY did not survive reopening the window');
    }
    await invoke('smoke_trace', {stage: 'background-restored'});
    await invoke('plugin:event|emit', {event:'app:quit-requested'});
  } catch (error) {
    await invoke('smoke_finish', {result:{ok:false,error:String(error)}});
  }
})();
