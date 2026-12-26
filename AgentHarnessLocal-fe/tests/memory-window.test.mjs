import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

let server;
let MemoryWindow;
let MemoryWindowToggle;
before(async () => {
  server = await createServer({ server: { middlewareMode: true, ws: false, hmr: false }, appType: 'custom' });
  ({ MemoryWindow, MemoryWindowToggle } = await server.ssrLoadModule('/src/components/shared/MemoryWindow.tsx'));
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
const render = (messages, partial) => renderToStaticMarkup(createElement(MemoryWindow, {
  session: { id: 'current', messages }, partial, onClose: noop,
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
  assert.match(html, /<details[^>]*data-latest="true" open=""><summary>.*?<span>Step 2<\/span>/);
  assert.match(html, /data-latest="true".*?data-memory-flow="output"/s);
  assert.match(html, /data-latest="false".*?data-memory-flow="input"/s);
  assert.match(html, /<details[^>]*data-latest="false"><summary>.*?<span>Step 1<\/span>/);
  assert.match(html, /class="hljs-attr">&quot;step&quot;<\/span>/);
  assert.match(html.replace(/<[^>]+>/g, ''), /\{&quot;step&quot;:2,  &quot;card&quot;:/);
  assert.match(html, /Read &lt;report&gt;/);
  assert.doesNotMatch(html, /<dl>|<dt>/);
  assert.equal(html.match(/Found the source/g)?.length, 1);
  assert.match(html, /https:\/\/example\.org\/report/);
  assert.doesNotMatch(html, /Previous question card/);
});

test('a new turn shows an empty panel and ignores updates from another chat', () => {
  const oldCard = activity('a', 'Previous card');
  const invalid = { ...activity('b', 'Invalid card'), output: '{' };
  const html = render([user, reply(oldCard), user, reply(invalid)], {
    sessionId: 'another', activities: [activity('live', 'Other chat card')],
  });
  assert.match(html, /class="folder-empty-state"><svg[^>]*class="icon icon--memory [^"]*"[^>]*>/);
  assert.match(html, /No memory card for this turn yet/);
  assert.doesNotMatch(html, /Previous card|Other chat card/);
});

test('memory toolbar exposes its panel and expanded state', () => {
  const html = renderToStaticMarkup(createElement(MemoryWindowToggle, { isOpen: true, onToggle: noop }));
  assert.match(html, /aria-expanded="true" aria-controls="memory-window"/);
  assert.match(html, /icon--memory/);
});
