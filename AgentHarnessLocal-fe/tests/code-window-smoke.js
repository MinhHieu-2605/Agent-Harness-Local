// Real Tauri windows with synthetic project data. Runs only in native-smoke mode.
(async () => {
  const { invoke } = window.__TAURI_INTERNALS__;
  const delay = () => new Promise(resolve => setTimeout(resolve, 30));
  async function waitFor(find, description) {
    const end = Date.now() + 12000;
    while (Date.now() < end) {
      const found = await find();
      if (found) return found;
      await delay();
    }
    throw new Error(`Timed out: ${description}`);
  }
  const find = (selector, text) => Array.from(document.querySelectorAll(selector)).find(node => node.textContent === text);
  try {
    if (new URLSearchParams(location.search).get('code') === '1') {
      const controls = await waitFor(() => document.querySelector('.standalone-code-titlebar .window-controls'), 'shared window controls');
      if (!controls || controls.querySelectorAll('button').length !== 3) throw new Error('Shared window controls are missing');
      await waitFor(() => find('.code-file-tab-name[aria-selected="true"] span', 'deep.ts'), 'second file selected in detached editor');
      await waitFor(() => document.querySelector('.code-document:not([hidden])')?.textContent.includes('export const deep'), 'remote window received the file');
      let denied = false;
      try { await invoke('storage_bootstrap'); } catch { denied = true; }
      if (!denied) throw new Error('Detached editor gained access to chat storage');
      find('.code-mode-switch button', 'Edit').click();
      const editor = await waitFor(() => document.querySelector('.code-edit-document:not([hidden]) textarea'), 'detached textarea');
      function type(text) {
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(editor, text);
        editor.dispatchEvent(new Event('input', { bubbles: true }));
      }
      type('export const deep = "saved across windows";\n');
      await waitFor(() => document.querySelector('.code-file-tab.is-dirty'), 'detached draft');
      editor.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true }));
      await waitFor(async () => {
        const snapshot = await invoke('code_window_snapshot');
        const file = snapshot?.files.find(candidate => candidate.id === snapshot.activeId);
        return file?.content.includes('saved across windows') && !file.saving;
      }, 'Ctrl+S saved through main');
      type('export const deep = "unsaved after docking";\n');
      document.querySelector('.standalone-code-titlebar button[aria-label="Close window"]').click();
      return;
    }

    const toggle = await waitFor(() => document.querySelector('button[aria-controls="folder-window"]'), 'folder toggle');
    toggle.click();
    (await waitFor(() => find('#folder-window summary span', 'src'), 'src branch')).click();
    (await waitFor(() => find('#folder-window .file-tree-file span', 'main.ts'), 'first file')).click();
    (await waitFor(() => document.querySelector('button[aria-label="Open Code in separate window"]'), 'detach button')).click();
    await waitFor(() => document.querySelector('.code-detached-heading'), 'main editor docked out');
    document.querySelector('button[aria-controls="workspace-chat-view"]').click();
    await waitFor(() => document.querySelector('#workspace-chat-view:not([hidden]) .chat-window'), 'chat stays available');

    (await waitFor(() => find('#folder-window summary span', 'nested'), 'nested branch')).click();
    (await waitFor(() => find('#folder-window .file-tree-file span', 'deep.ts'), 'second file in main tree')).click();
    await delay();
    if (document.querySelector('#workspace-chat-view').hidden || !document.querySelector('#workspace-code-view').hidden) {
      throw new Error('Selecting a file with detached Code open navigated away from chat');
    }

    await waitFor(async () => !await invoke('code_window_is_open'), 'return and close detached window');
    await waitFor(() => document.querySelector('.code-edit-document:not([hidden]) textarea')?.value.includes('unsaved after docking'), 'draft restored in main');
    const root = await invoke('workspace_reopen', { projectId: 'smoke-project' });
    const file = await invoke('file_read', { request: { workspaceId: root.workspaceId, relativePath: 'src/nested/deep.ts' } });
    const selected = find('#folder-window .file-tree-file[aria-current="true"] span', 'deep.ts');
    if (!file.ok || !file.content.includes('saved across windows') || !selected) throw new Error('Saved file or tree selection did not sync');
    await invoke('smoke_finish', { result: { ok: true, codeWindow: true } });
  } catch (failure) {
    await invoke('smoke_finish', { result: { ok: false, error: String(failure), url: location.href } });
  }
})();
