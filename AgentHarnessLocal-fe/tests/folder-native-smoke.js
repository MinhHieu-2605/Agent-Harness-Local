(async () => {
  const invoke = window.__TAURI_INTERNALS__.invoke;
  let stage = 'open workspace';
  async function wait(find) {
    for (let i = 0; i < 180; i++) {
      const result = find();
      if (result) return result;
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    throw new Error('Timed out: ' + stage);
  }
  const tree = () => document.querySelector('#folder-window');
  const row = name => [...tree().querySelectorAll('summary,.file-tree-file')]
    .find(item => item.querySelector('span')?.textContent === name);
  async function submitName(name) {
    const field = await wait(() => document.querySelector('dialog[open] input'));
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, name);
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.form.requestSubmit();
    await wait(() => !document.querySelector('dialog[open]'));
  }
  async function menuItem(label) {
    return wait(() => [...document.querySelectorAll('.ui-action-menu:popover-open button')]
      .find(item => item.querySelector('span')?.textContent === label));
  }
  try {
    await wait(tree);
    document.querySelector('button[aria-controls="folder-window"][aria-expanded="false"]')?.click();
    stage = 'create a folder from the header';
    (await wait(() => tree().querySelector('.folder-window-heading [aria-label="New folder"]'))).click();
    await submitName('smoke-folder');
    const folder = await wait(() => row('smoke-folder'));
    stage = 'create a file via the left-click action button';
    folder.closest('li').querySelector(':scope > .file-tree-actions button').click();
    (await menuItem('New file')).click();
    await submitName('old.txt');
    const file = await wait(() => row('old.txt'));
    stage = 'rename a file with F2';
    file.focus();
    file.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true }));
    await submitName('new.txt');
    await wait(() => row('new.txt') && !row('old.txt'));
    stage = 'open the directory context menu';
    (await wait(() => row('smoke-folder'))).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    (await menuItem('Move to Trash')).click();
    stage = 'open the Trash confirmation';
    const confirmation = await wait(() => document.querySelector('dialog[open][role="alertdialog"]'));
    if (!row('new.txt')) throw new Error('An entry was removed before confirmation');
    confirmation.querySelector('[data-dialog-initial-focus]').click();
    await wait(() => !document.querySelector('dialog[open]'));
    stage = 'extend the Folder selection with Ctrl and Shift';
    const src = await wait(() => row('src'));
    src.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }));
    await wait(() => src.getAttribute('data-tree-selected') === 'true');
    row('smoke-folder').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, shiftKey: true }));
    await wait(() => tree().querySelectorAll('[data-tree-selected="true"]').length === 3);
    src.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await wait(() => !tree().querySelector('[data-tree-selected="true"]'));
    stage = 'select all with the pointer over the Folder tree';
    const scroll = tree().querySelector('.file-tree-scroll');
    scroll.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
    const editor = document.querySelector('textarea:not([hidden])');
    if (editor) {
      const editorSelect = new KeyboardEvent('keydown', { key: 'a', ctrlKey: true, bubbles: true, cancelable: true });
      editor.dispatchEvent(editorSelect);
      if (tree().querySelector('[data-tree-selected="true"]')) {
        throw new Error('Folder selection received an editor shortcut');
      }
    }
    document.getSelection().selectAllChildren(document.body);
    const selectAll = new KeyboardEvent('keydown', { key: 'a', ctrlKey: true, bubbles: true, cancelable: true });
    document.body.dispatchEvent(selectAll);
    if (!selectAll.defaultPrevented || document.getSelection().rangeCount) throw new Error('Ctrl+A selected page text');
    await wait(() => tree().querySelectorAll('[data-tree-selected="true"]').length === 3);
    stage = 'confirm the selected files and folders as a group';
    scroll.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true }));
    const batch = await wait(() => document.querySelector('dialog[open][role="alertdialog"]'));
    const paths = [...batch.querySelectorAll('.ui-delete-items li')].map(item => item.textContent);
    if (paths.length !== 2 || paths.some(path => path.endsWith('new.txt'))) {
      throw new Error('Trash confirmation must include parent folders without duplicating their contents');
    }
    batch.querySelector('.ui-button-danger').click();
    stage = 'remove the selected directories from the tree';
    await wait(() => !row('smoke-folder') && !row('src') && !document.querySelector('dialog[open]'));
    stage = 'prepare clipboard fixtures';
    const workspace = await invoke('workspace_reopen', { projectId: 'smoke-project' });
    for (const name of ['source-folder', 'destination', 'relocated']) {
      await invoke('workspace_mutate', { request: {workspaceId: workspace.workspaceId, relativePath: '', operation: 'create-folder', name} });
    }
    for (const [relativePath, name] of [['source-folder', 'inside.txt'], ['', 'extra.txt']]) {
      await invoke('workspace_mutate', { request: {workspaceId: workspace.workspaceId, relativePath, operation: 'create-file', name} });
    }
    const entryAt = path => tree().querySelector(`[data-tree-entry="${workspace.name}/${path}"]`);
    const key = (letter, target = scroll) => {
      const event = new KeyboardEvent('keydown', {key: letter, ctrlKey: true, bubbles: true, cancelable: true});
      target.dispatchEvent(event);
      if (!event.defaultPrevented) throw new Error('Folder did not handle Ctrl+' + letter);
    };
    const sourceFolder = await wait(() => entryAt('source-folder'));
    const extra = await wait(() => entryAt('extra.txt'));
    sourceFolder.click();
    extra.dispatchEvent(new MouseEvent('click', {bubbles: true, cancelable: true, ctrlKey: true}));
    await wait(() => tree().querySelectorAll('[data-tree-selected="true"]').length === 2);
    stage = 'copy a folder and a file into a new directory';
    key('c');
    const destination = await wait(() => entryAt('destination'));
    destination.click();
    await wait(() => destination.getAttribute('data-tree-selected') === 'true');
    key('v');
    await wait(() => entryAt('destination/source-folder') && entryAt('destination/extra.txt'));
    stage = 'ask before each colliding paste';
    key('v');
    const collision = await wait(() => document.querySelector('dialog[open][role="alertdialog"]'));
    if (entryAt('destination/source-folder (1)')) throw new Error('Paste wrote a copy before confirmation');
    const choice = (dialog, label) => [...dialog.querySelectorAll('button')].find(button => button.textContent.trim() === label);
    choice(collision, 'Keep both').click();
    await wait(() => entryAt('destination/source-folder (1)'));
    const nextCollision = await wait(() => {
      const dialog = document.querySelector('dialog[open][role="alertdialog"]');
      return dialog?.textContent.includes('extra.txt') ? dialog : null;
    });
    choice(nextCollision, 'Skip').click();
    await wait(() => !document.querySelector('dialog[open]'));
    if (entryAt('destination/extra (1).txt')) throw new Error('Skipping a conflict created an extra file');
    stage = 'cut and move the original directory';
    const moveSource = await wait(() => entryAt('source-folder'));
    moveSource.click();
    await wait(() => moveSource.getAttribute('data-tree-selected') === 'true');
    key('x');
    if (!entryAt('source-folder')) throw new Error('Cut removed a directory before paste');
    const moveTarget = await wait(() => entryAt('relocated'));
    moveTarget.click();
    await wait(() => moveTarget.getAttribute('data-tree-selected') === 'true');
    key('v');
    await wait(() => {
      const error = tree().querySelector('.folder-window-error');
      if (error) throw new Error(error.textContent);
      return entryAt('relocated/source-folder') && !entryAt('source-folder');
    });
    await invoke('smoke_finish', { result: { ok: true, workspaceMutations: true, folderSelection: true, folderClipboard: true } });
  } catch (error) {
    await invoke('smoke_finish', { result: { ok: false, stage, error: String(error) } });
  }
})();
