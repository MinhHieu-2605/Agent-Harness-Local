(async () => {
  const invoke = window.__TAURI_INTERNALS__.invoke;
  let stage = 'choose the disconnected Colab model';
  async function wait(find) {
    for (let i = 0; i < 240; i++) {
      const result = find();
      if (result) return result;
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    throw new Error('Timed out: ' + stage);
  }
  const button = (area, text) => [...area.querySelectorAll('button')].find(item => item.textContent.trim() === text);
  const notice = () => document.querySelector('dialog[open][role="alertdialog"]');
  const send = () => document.querySelector('.chat-composer button[type="submit"]:not(:disabled)');
  try {
    const input = await wait(() => document.querySelector('.chat-composer textarea:not(:disabled)'));
    (await wait(() => document.querySelector('.chat-model-menu-trigger'))).click();
    const option = await wait(() => [...document.querySelectorAll('.chat-model-menu:popover-open [role="menuitemradio"]')]
      .find(item => item.textContent.includes('Colab GPU')));
    option.click();
    await wait(() => document.querySelector('.chat-model-menu-trigger')?.textContent.includes('Colab GPU'));
    const draftText = 'Reconnect fixture draft';
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(input, draftText);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    stage = 'send the draft with Colab selected';
    (await wait(send)).click();
    stage = 'show the notice for disconnected Colab';
    const first = await wait(() => {
      const inline = document.querySelector('.chat-request-state > .ui-field-error');
      if (inline) throw new Error('Unexpected inline error: ' + inline.textContent);
      return notice();
    });
    if (!first.textContent.includes('Connection lost') || document.querySelector('.chat-request-state > .ui-field-error')) {
      throw new Error('Expected a connection alert instead of the inline error');
    }
    button(first, 'Later').click();
    stage = 'dismiss the connection notice without losing the draft';
    await wait(() => !notice() && send());
    const draft = document.querySelector('.chat-composer textarea').value;
    if (draft !== draftText) throw new Error('The draft changed when dismissing the dialog');
    stage = 'navigate to the Colab reconnect action';
    send().click();
    button(await wait(notice), 'Reconnect').click();
    const reconnect = await wait(() => {
      const control = document.querySelector('.colab-model-actions button');
      return control?.textContent.trim() === 'Reconnect' && document.activeElement === control && control;
    });
    if (!reconnect || notice()) throw new Error('Reconnect did not focus the Colab settings action');
    await invoke('smoke_finish', { result: { ok: true, chatReconnectNotice: true } });
  } catch (error) {
    await invoke('smoke_finish', { result: { ok: false, stage, error: String(error) } });
  }
})();
