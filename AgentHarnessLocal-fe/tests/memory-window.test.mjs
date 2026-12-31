import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

let server;
let MemoryWindow;
let MemoryWindowToggle;
let collectSavedCards;
let collectExecutionLogs;
before(async () => {
  server = await createServer({ server: { middlewareMode: true, ws: false, hmr: false }, appType: 'custom' });
  ({ MemoryWindow, MemoryWindowToggle } = await server.ssrLoadModule('/src/components/shared/MemoryWindow.tsx'));
  ({ collectSavedCards, collectExecutionLogs } = await server.ssrLoadModule('/src/core/utils/memoryWindow.util.ts'));
});
after(async () => { await server?.close(); });

const noop = () => {};
function activity(id, summary, step = 1) {
  return { id, status: 'succeeded', preview: { name: 'update_memory' }, output: JSON.stringify({
    step,
    card: { summary, next_action: 'Read the source', refs: ['S1'] },
    references: [{ id: 'S1', title: 'Report', url: 'https://example.org/report' }],
  }) };
}
const user = { role: 'user' };
const reply = (...activities) => ({ role: 'assistant', activities });
const render = (messages, partial, kind = 'execution') => renderToStaticMarkup(createElement(MemoryWindow, {
  data: {sessionId: 'current', kind, store: collectSavedCards(messages),
    execution: collectExecutionLogs(messages, partial?.sessionId === 'current' ? partial.activities : undefined, partial?.sessionId === 'current' ? partial.modelSteps : undefined)},
  onClose: noop, onExpand: noop,
}));

test('memory panel shows completed and live cards for the latest turn only', () => {
  const earlier = activity('a', 'Previous question card');
  const saved = activity('b', 'Found the source');
  const live = activity('c', 'Read <report>', 2);
  live.output = live.output.replace(',"card"', ',  "card"');
  const html = render([user, reply(earlier), user, reply(saved)], {
    sessionId: 'current', activities: [saved, live],
  });
  assert.match(html, /id="memory-window"/);
  assert.equal((html.match(/aria-label="Copy memory card"/g) ?? []).length, 2);
  assert.equal((html.match(/class="ui-button memory-card-copy"[^>]*>.*?<span>Copy<\/span>/g) ?? []).length, 2);
  assert.match(html, /memory-execution-log memory-panel-card" data-memory-kind="execution" data-memory-flow="output"/);
  assert.match(html, /memory-execution-log memory-panel-card" data-memory-kind="execution" data-memory-flow="input"/);
  assert.doesNotMatch(html, /<details|<summary|Step [12]|memory-branch-button|memory-execution-toolbar/);
  assert.match(html, /data-memory-flow="output".*?Read &lt;report&gt;.*?data-memory-flow="input".*?Found the source/s);
  const logs = collectExecutionLogs([user, reply(saved)], [saved, live]);
  assert.deepEqual(logs.map(log => [log.output, log.flow]), [[live.output, 'output'], [saved.output, 'input']]);
});

test('a new turn shows an empty panel and ignores updates from another chat', () => {
  const oldCard = activity('a', 'Previous card');
  const invalid = { ...activity('b', 'Invalid card'), output: '{' };
  const html = render([user, reply(oldCard), user, reply(invalid)], {
    sessionId: 'another', activities: [activity('live', 'Other chat card')],
  });
  assert.match(html, /class="folder-empty-state"><svg[^>]*class="icon icon--execution-memory [^"]*"[^>]*>/);
  assert.match(html, /No memory card for this turn yet/);
  assert.doesNotMatch(html, /Previous card|Other chat card/);
});

test('memory toolbar has different icons and labels for its two panels', () => {
  const store = renderToStaticMarkup(createElement(MemoryWindowToggle, {kind:'store', isOpen:true, onToggle:noop}));
  const execution = renderToStaticMarkup(createElement(MemoryWindowToggle, {kind:'execution', isOpen:false, onToggle:noop}));
  assert.match(store, /aria-label="Memory store".*?aria-expanded="true" aria-controls="memory-window".*?icon--memory/);
  assert.match(execution, /aria-label="Execution memory".*?aria-expanded="false".*?icon--execution-memory/);
});

test('only the requested memory kind renders and each panel has a filter', () => {
  const execution = render([]);
  const store = render([], undefined, 'store');
  assert.match(execution, /<h2[^>]*><span>Execution memory<\/span><\/h2>/);
  assert.match(store, /<h2[^>]*><svg[^>]*class="icon icon--memory [^"]*".*?<span>Memory store<\/span><\/h2>/);
  assert.doesNotMatch(execution, /No saved memory cards/);
  assert.doesNotMatch(store, /No memory card for this turn/);
  assert.match(store, /type="text" aria-label="Filter memory"/);
  assert.match(execution, /aria-label="Open memory in separate window"/);
  assert.doesNotMatch(execution, /aria-label="Execution mode"/);
  assert.doesNotMatch(store, /aria-label="Execution mode"/);
});

test('store shows completed turns and earlier explicitly saved cards as JSON', () => {
  const save = {id:'save', status:'succeeded', preview:{name:'save_memory'}, output:'{"title":"Stored title"}'};
  const ssh = {id:'ssh', status:'succeeded', preview:{name:'run_ssh_command', command:'cargo test'}, output:'12 passed'};
  const messages = [
    {...user,id:'stored',content:'Old request'}, reply(save, activity('log', 'Execution snapshot')),
    {...user,id:'completed',content:'   Check   the project  '}, {...reply(ssh), content:'Tests passed.'},
    {...user,id:'unfinished',content:'Unfinished request'}, {...reply(), interrupted:true, content:'Partial'},
  ];
  const cards = collectSavedCards(messages, 'current');
  assert.deepEqual(cards.map(card => [card.id, card.title]), [['completed','Check the project'], ['stored','Stored title']]);
  const data = JSON.parse(cards[0].output);
  assert.equal(data.session_id, 'current');
  assert.equal(data.type, 'execute');
  assert.equal(data.answer, 'Tests passed.');
  assert.deepEqual(data.executions, [{tool:'run_ssh_command', target:'cargo test', status:'succeeded', log_ref:'ssh'}]);
  const html = render(messages, undefined, 'store');
  assert.match(html, /memory-store-entry memory-panel-card" data-memory-kind="store" data-memory-flow="output"/);
  assert.match(html, /<header class="memory-store-header">.*?Stored title.*?aria-label="Copy memory card"/s);
  assert.match(html, /memory-window-raw.*?Tests passed\./s);
  assert.doesNotMatch(html, /Execution snapshot|Unfinished request|memory-branch-button/);
});

test('both memory panels apply their own JSON display mode without changing the source', async () => {
  const {updateAppearance} = await server.ssrLoadModule('/src/core/stores/appearance.store.ts');
  const oldWindow = globalThis.window;
  globalThis.window = {};
  const request = {...user, id:'card', content:'Check the project'};
  const saved = {...reply(activity('exec', 'Executed')), content:'Finished'};
  const show = kind => render([request, saved], undefined, kind).match(/<pre[^>]*memory-window-raw[^>]*>(.*?)<\/pre>/s)[1];
  const before = collectSavedCards([request, saved])[0].output;
  try {
    updateAppearance({memoryStoreJsonFormat:'pretty', executionMemoryJsonFormat:'raw'});
    assert.match(show('store'), /\n {2}/);
    assert.doesNotMatch(show('execution'), /\n {2}/);
    updateAppearance({memoryStoreJsonFormat:'raw', executionMemoryJsonFormat:'pretty'});
    assert.doesNotMatch(show('store'), /\n {2}/);
    assert.match(show('execution'), /\n {2}/);
    assert.equal(collectSavedCards([request, saved])[0].output, before);
  } finally {
    updateAppearance({memoryStoreJsonFormat:'raw', executionMemoryJsonFormat:'raw'});
    globalThis.window = oldWindow;
  }
});

test('execution filters keep raw logs and select the most active turn, preferring recent ties', async () => {
  const {collectExecutionHistory, filterExecutionLogs} = await server.ssrLoadModule('/src/core/utils/memoryWindow.util.ts');
  const first = activity('1a', 'First turn source');
  const second = activity('1b', 'First turn answer');
  const newest = activity('2a', 'New turn source');
  const messages = [user, reply(first, second), user, reply(newest)];
  const data = {store: [], execution: collectExecutionLogs(messages, [newest]), executionHistory: collectExecutionHistory(messages)};
  assert.deepEqual(filterExecutionLogs(data, 'recent').map(log => log.output), [newest.output]);
  assert.deepEqual(filterExecutionLogs(data, 'all').map(log => log.output), [newest.output, second.output, first.output]);
  assert.deepEqual(filterExecutionLogs(data, 'most').map(log => log.output), [second.output, first.output]);
  const tied = {...data, execution: [...data.executionHistory[0]].reverse()};
  assert.equal(filterExecutionLogs(tied, 'most'), tied.execution);
});

test('store ranks cards by distinct successful read calls and has a recent limit', async () => {
  const {countMemoryReads, filterSavedMemory} = await server.ssrLoadModule('/src/core/utils/memoryWindow.util.ts');
  const call = (id, result, status = 'succeeded') => ({
    id, status, preview: {name:'read_memory'}, output: JSON.stringify(result),
  });
  const catalog = call('a', {card:{card_id:'card-6'}});
  const detail = call('b', {card_id:'card-6', section_id:'answer'});
  const failed = call('c', {card_id:'card-1'}, 'error');
  const cards = Array.from({length:6}, (_, index) => ({id:`card-${index + 1}`}));
  const counts = countMemoryReads([user, reply(catalog, detail, failed)], [detail]);
  assert.deepEqual(counts, {'card-6':2});
  assert.deepEqual(filterSavedMemory(cards, counts, 'recent'), cards.slice(0,5));
  assert.equal(filterSavedMemory(cards, counts, 'most')[0].id,'card-6');
  assert.deepEqual(filterSavedMemory(cards, counts, 'all'), cards);
});

test('execution panel creates one raw JSON card per model round with actions', async () => {
  const {executionJournalCards} = await server.ssrLoadModule('/src/core/utils/memoryWindow.util.ts');
  const request = {role:'user', id:'turn', content:'Check the report', createdAt:1797750860000};
  const record = (id, tool, mode, batchId) => ({
    id, sessionId:'current', status:'succeeded', output:'',
    preview: {name:tool, executionAction:{
      id, tool, mode, log_ref:id, ...(batchId ? {batch_id:batchId} : {}),
    }},
  });
  const boot = record('analysis-log', 'read_prompt_document', 'code');
  const search = record('search-log', 'web_search', 'code');
  const readA = record('fetch-a', 'web_fetch', 'standard', 'parallel');
  const readB = record('fetch-b', 'web_fetch', 'standard', 'parallel');
  const diagnostic = {id:'diag', preview:{name:'model_diagnostic'}};
  const history = [request, {
    ...reply(boot, diagnostic, search), interrupted:true,
    modelSteps:[{activityStart:0}, {activityStart:1}, {activityStart:2}],
  }];
  const partial = {
    sessionId:'current', activities:[readA, readB], modelSteps:[{activityStart:0}],
  };
  const logs = collectExecutionLogs(history, partial.activities, partial.modelSteps);
  const cards = executionJournalCards(logs).map(card => JSON.parse(card.output));
  assert.equal(cards.length, 3);
  assert.ok(cards.every(card => card.turn_id === 'turn'
    && card.user_request === 'Check the report' && card.status === 'running'));
  assert.deepEqual(cards.map(card => card.actions.map(action => action.log_ref)),
    [['fetch-a','fetch-b'], ['search-log'], ['analysis-log']]);
  assert.deepEqual(cards.map(card => card.actions[0].mode), ['standard','code','code']);

  // Older turns without model step offsets can still use the backend batch ID.
  const fallback = executionJournalCards(collectExecutionLogs([request, reply(search, readA, readB)]));
  assert.deepEqual(fallback.map(card => JSON.parse(card.output).actions.length), [2, 1]);

  const html = render(history, partial);
  assert.equal((html.match(/aria-label="Copy memory card"/g) ?? []).length, 3);
  assert.match(html, /schema_version.*fetch-a.*fetch-b.*search-log.*analysis-log/s);
  assert.doesNotMatch(html, /Code Mode|Standard Mode|memory-mode-label|<details|<summary|>Step \d+\s*</);
});
