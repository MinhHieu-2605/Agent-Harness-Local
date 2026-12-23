// Opt-in WebKit test with the configured Qwen3 8B endpoint and a separate chat store.
(async () => {
  const invoke = window.__TAURI_INTERNALS__.invoke;
  const select = selector => document.querySelector(selector);
  let sessionId;
  const session = () => invoke('storage_load_session', {id: sessionId});
  const progress = () => JSON.parse(select('.web-progress-json > code')?.textContent ?? '{}');
  const log = stage => invoke('smoke_trace', {stage});
  let phase = 'open';
  const started = Date.now();
  const retries = new Set();
  let observed = '';
  // Only report counts and public web stage, never the model's reasoning or page text.
  function traceProgress() {
    const stage = select('.web-progress')?.dataset.webStage || 'initial';
    const count = document.querySelectorAll('.agent-prompt-document').length;
    const retry = select('.chat-request-waiting [data-retry-count]')?.dataset.retryCount;
    if (retry && stage === 'found' && !retries.has(retry)) {
      retries.add(retry);
      void log('retry after search=' + retry);
    }
    const current = stage + '/' + count;
    if (current === observed) return;
    observed = current;
    void log('elapsed=' + Math.floor((Date.now() - started) / 1000) + 's stage=' + stage + ' rows=' + count);
  }
  async function wait(stage, check, ms=30000) {
    phase = stage;
    await log('waiting for ' + stage);
    const end = Date.now() + ms;
    while (Date.now() < end) {
      traceProgress();
      const result = check();
      if (result) return result;
      const error = select('.chat-request-state .ui-field-error');
      if (error && stage !== 'stopped' && !error.textContent.includes('Response stopped')) throw Error(error.textContent);
      if (stage === 'search completed' && select('.chat-message--assistant .chat-message-footer') && !select('.chat-request-waiting')) throw Error('Answer finished without a source');
      await new Promise(resolve => setTimeout(resolve, 40));
    }
    throw Error('Timeout');
  }
  try {
    const input = await wait('composer', () => select('.chat-composer textarea:not(:disabled)'));
    const toggle = await wait('Thinking toggle', () => select('.chat-thinking-toggle:not(:disabled)'));
    const {settings} = await invoke('storage_bootstrap');
    const enable = !!settings.smokeWebThinking;
    if (toggle.getAttribute('aria-checked') !== String(enable)) toggle.click();
    await wait('set Thinking', () => select('.chat-thinking-toggle')?.getAttribute('aria-checked') === String(enable));
    await log('Thinking selected=' + enable);
    const searchLimit = enable ? 1800000 : 900000;
    const stepLimit = enable ? 840000 : 480000;
    if (settings.smokeVerifyWeb) {
      const question = 'xác nhận lại';
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(input, question);
      input.dispatchEvent(new Event('input', {bubbles:true}));
      (await wait('send verification follow-up', () => select('.chat-composer button[type="submit"]:not(:disabled)'))).click();
      sessionId = 'smoke-session';
      const freshRead = () => select('.chat-message:not([data-chat-message-id="earlier-answer"]) [data-web-stage="read"], .chat-message:not([data-chat-message-id="earlier-answer"]) [data-web-stage="cited"]');
      await wait('read a source in the follow-up', freshRead, searchLimit);
      await wait('answer after verification', () => !select('.chat-request-waiting') && select('.chat-composer button[type="submit"]'), stepLimit);
      const messages = (await session()).messages;
      const reply = messages.at(-1);
      const reads = (reply.activities ?? []).filter(a => ['web_fetch','web_api','web_browser'].includes(a.preview.name) && a.status === 'succeeded');
      const publishedDate = /2015/.test(reply.content) && !/^\s*Rust 1\.0.{0,45}2016/i.test(reply.content);
      const url = reads[0]?.preview.webSource?.url;
      const ok = messages.at(-2)?.content === question && reply.modelId === 'qwen3:8b' &&
        !reply.interrupted && !!url && select('[data-web-stage="cited"]') &&
        reply.content.includes(url) && publishedDate;
      await invoke('smoke_finish',{result:{ok:!!ok,model:reply.modelId,followUp:question,read:reads.length,url,correctedDate:publishedDate}});
      return;
    }
    const question = 'Hãy tra cứu trên Wikipedia bằng web_search với source=wikipedia và query="Rust programming language". Đọc kết quả đầu tiên bằng web_fetch. Rust là gì? Trả lời bằng một câu tiếng Việt, dẫn đúng URL trang đã đọc bằng Markdown.';
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(input, question);
    input.dispatchEvent(new Event('input',{bubbles:true}));
    (await wait('send', () => select('.chat-composer button[type="submit"]:not(:disabled)'))).click();
    const stop = await wait('search completed', () => select('[data-web-stage="found"]') && select('.chat-send-button.ui-text-warning:not(:disabled)'), searchLimit);
    sessionId = (await invoke('chat_state'))[0]?.sessionId;
    if (settings.smokeWebRetry === 'limit') {
      const error = await wait('retry limit', () => select('.chat-request-state [role="alert"] [data-retry-count]'), stepLimit);
      const reply = (await session()).messages.at(-1);
      const actions = reply.activities ?? [];
      const failed = actions.filter(a => a.preview.name === 'model_diagnostic' && a.status === 'error');
      const stopReason = JSON.parse(failed.at(-1)?.preview.query ?? '{}').stop_reason;
      const sample = document.createElement('div');
      sample.style.cssText = 'position:fixed;left:0;top:0;visibility:hidden;';
      sample.append(select('.model-diagnostic').cloneNode(true));
      document.body.append(sample);
      try {
        const identity = sample.querySelector('.model-diagnostic-identity');
        const status = sample.querySelector('.model-diagnostic-status');
        for (const width of [260, 720]) {
          sample.style.width = width + 'px';
          const left = identity.getBoundingClientRect(), right = status.getBoundingClientRect();
          if (sample.scrollWidth > width + 1 ||
              (width === 260 ? right.top < left.bottom : Math.abs((right.top + right.bottom) - (left.top + left.bottom)) > 2)) {
            throw Error('Misaligned model response at ' + width + 'px');
          }
        }
      } finally { sample.remove(); }
      const ok = !!reply.interrupted && error.dataset.retryCount === '3' && retries.size === 3 &&
        failed.length === 4 && stopReason === 'retry_limit' &&
        actions.filter(a => a.preview.name === 'web_search').length === 1 &&
        !actions.some(a => a.preview.name === 'web_fetch') && !!select('.chat-continue-button:not(:disabled)');
      await invoke('smoke_finish',{result:{ok, stopReason, retries:[...retries], alert:error.textContent}});
      return;
    }
    if (settings.smokeWebRetry) {
      await wait('automatic recovery', () => !select('.chat-request-waiting') && select('.chat-composer button[type="submit"]'), stepLimit * 2);
      const reply = (await session()).messages.at(-1);
      const actions = reply.activities ?? [];
      const successes = name => actions.filter(a => a.preview.name === name && a.status === 'succeeded');
      const searches = successes('web_search'), pages = successes('web_fetch');
      const url = searches[0]?.preview.webSource?.url;
      const cited = !!select('[data-web-stage="cited"]');
      const toolLog = actions.map(a => a.preview.name + '/' + a.status);
      const ok = !!url && reply.modelId === 'qwen3:8b' && !reply.interrupted &&
        searches.length === 1 && pages.length === 1 && retries.has('1') && retries.has('2') &&
        actions.filter(a => ['web_search','web_fetch'].includes(a.preview.name)).length === 2 &&
        pages[0].preview.query === url && pages[0].preview.webSource?.url === url &&
        cited && reply.content.includes(url);
      await invoke('smoke_finish',{result:{ok,model:reply.modelId,url,cited,retries:[...retries],toolLog}});
      return;
    }
    stop.click();
    const next = await wait('stopped', () => !select('.chat-request-waiting') && select('.chat-continue-button:not(:disabled)'));
    const paused = (await session()).messages.at(-1);
    const found = paused.activities.find(item => item.preview.name === 'web_search' && item.status === 'succeeded');
    const url = found?.preview.webSource?.url;
    if (!url || !paused.interrupted || paused.modelId !== 'qwen3:8b' || paused.activities.some(item => item.preview.name === 'web_fetch')) throw Error('Unexpected search checkpoint');
    await log('paused after search. Has stored Thinking=' + Boolean(paused.thinking) + ', checkpoint fields=' + Object.keys(found.preview.webSource).join(','));
    if (!progress().goal?.includes('Rust') || progress().nextStep !== 'read') throw Error('Missing task or next step');
    await log('saved ' + url);
    next.click();
    await wait('continue and read', () => select('[data-web-stage="read"],[data-web-stage="cited"],[data-web-stage="failed"]'), stepLimit);
    const stopAfterRead=await wait('stop after read',()=>select('[data-web-stage="read"]') && select('.chat-send-button.ui-text-warning:not(:disabled)'));
    stopAfterRead.click();
    const continueAnswer=await wait('stopped',()=>!select('.chat-request-waiting') && select('.chat-continue-button:not(:disabled)'));
    const readRow = (await session()).messages.at(-1);
    if(!readRow.interrupted) throw Error('read not paused');
    const read=readRow.activities.find(item=> item.preview.name==='web_fetch' && item.status==='succeeded');
    if(!read || read.preview.query!==url || read.preview.webSource.url!==url) throw Error('different URL');
    if (typeof read.preview.webExcerpt?.text !== 'string' || !read.preview.webExcerpt.text.trim() ||
        typeof read.preview.webExcerpt.truncated !== 'boolean') throw Error('Page text was not saved to the activity log');
    const trace = read.preview.webTrace;
    const recorded = JSON.parse(trace?.result?.text ?? '{}');
    if (JSON.parse(trace?.input?.text ?? '{}').url !== url ||
        !trace?.responses.some(entry => entry.status === 200 && entry.body?.text.includes('<')) ||
        recorded.url !== url || recorded.text !== read.preview.webExcerpt.text ||
        !recorded.webProgress?.readUrls.includes(url)) throw Error('Missing web input, HTTP body or tool result');
    const outputBlock = await wait('web log layout', () => Array.from(
      document.querySelectorAll('.agent-web-trace > .agent-web-log-block:last-child')
    ).find(node => node.textContent.includes(url) && node.textContent.includes('"stage": "read"')));
    const traceView = outputBlock.closest('.agent-web-trace');
    const bodyBlock = traceView.querySelector('.agent-web-response > .agent-web-log-block:nth-child(2)');
    const codeRegion = bodyBlock?.querySelector('pre');
    if (!codeRegion || getComputedStyle(codeRegion).overflowY !== 'auto' ||
        codeRegion.scrollHeight <= codeRegion.clientHeight ||
        outputBlock.getBoundingClientRect().top - bodyBlock.getBoundingClientRect().bottom < 8) {
      throw Error('Web response and model result must have separate scrollable blocks');
    }
    await log('paused after read. Has stored Thinking=' + Boolean(readRow.thinking) + ', checkpoint fields=' + Object.keys(read.preview.webSource).join(','));
    if (progress().nextStep !== 'cite' || progress().source?.url !== url) throw Error('Missing next step after reading');
    continueAnswer.click();
    await wait('resume cached page',()=>select('.chat-request-waiting,[data-web-stage="cited"]'));
    await wait('final answer', () => select('.chat-composer button[type="submit"]'), stepLimit);
    const rows = (await session()).messages;
    const final = rows.at(-1);
    const hasThinking=rows.filter(r=>r.role==='assistant').map(r=>!!r.thinking);
    const card = select('[data-web-stage="cited"]');
    const cited = !!card;
    if (card) {
      const viewport = document.createElement('div');
      viewport.style.cssText = 'position:fixed;left:0;top:0;visibility:hidden;';
      viewport.append(card.cloneNode(true));
      document.body.append(viewport);
      try {
        const code = viewport.querySelector('.web-progress-json');
        if (!code || progress().source?.url !== url || progress().steps?.cite !== 'succeeded') throw Error('Missing JSON source or citation');
        for (const width of [256, 720]) {
          viewport.style.width = width + 'px';
          if (viewport.scrollWidth > width + 1 || code.scrollWidth > code.clientWidth + 1) {
            throw Error('Unexpected web JSON overflow at ' + width);
          }
        }
      } finally {
        viewport.remove();
      }
    }
    const toolLog = rows.flatMap(row => (row.activities || []).map(a => a.preview.name + '/' + a.status));
    const selected = !!(await session()).thinking;
    const ok = selected === enable && rows.length === 4
      && toolLog.filter(tool=>tool==='web_search/succeeded').length===1
      && toolLog.filter(tool=>tool==='web_fetch/succeeded').length===1 && !final.interrupted && final.modelId === 'qwen3:8b'
      && read?.preview.query === url && read.preview.webSource?.url === url && cited && final.content.includes(url)
      && !(final.activities??[]).some(a => a.preview.name === 'web_search' || a.preview.name === 'web_fetch') && document.querySelectorAll('.web-progress').length === 1;
    await invoke('smoke_finish',{result:{ok, model:final.modelId, url, read:read?.preview.webSource?.url, cited, toolLog, hasThinking, selected}});
  } catch (e) {
    await invoke('smoke_finish',{result:{ok:false, phase, error:String(e), stage:select('.web-progress')?.dataset.webStage,
      hasThinking:!!select('.chat-thinking')}});
  }
})();
