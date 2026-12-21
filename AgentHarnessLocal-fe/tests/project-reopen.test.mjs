import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createServer } from 'vite';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

let server, reopenWhenReady;
before(async () => {
  server = await createServer({server:{middlewareMode:true, ws:false, hmr:false}, appType:'custom'});
  ({reopenWhenReady} = await server.ssrLoadModule('/src/core/services/reopenProject.service.ts'));
});
after(async () => server.close());
const missing = 'Project drive unavailable. Connect or mount the drive and try again.';
const current = () => true;
test('reopens a project after a late mount and bounds retries when absent', async () => {
  const delays = [];
  const wait = async delay => { delays.push(delay); };
  const selection = {workspaceId:'restored'};
  const open = async () => { if (!delays.length) throw missing; return selection; };
  assert.equal(await reopenWhenReady(open, current, wait), selection);
  assert.deepEqual(delays, [1000]);
  delays.length = 0;
  await assert.rejects(reopenWhenReady(async () => {throw Error(missing);}, current, wait), /drive unavailable/);
  assert.deepEqual(delays, [1000, 3000]);
  await assert.rejects(reopenWhenReady(async () => {throw Error('denied');}, current, wait), /denied/);
  assert.equal(delays.length, 2);
});
test('changing projects cancels queued retries and ignores late results', async () => {
  let active = true, calls = 0;
  const open = async () => { calls++; throw missing; };
  assert.equal(await reopenWhenReady(open, () => active, async () => { active = false; }), undefined);
  assert.equal(calls, 1);
  active = true;
  assert.equal(await reopenWhenReady(async () => { active = false; return {}; }, () => active), undefined);
});
test('local folder errors offer retry, separate from SSH refresh', async () => {
  const {FolderWindow} = await server.ssrLoadModule('/src/components/shared/FolderWindow.tsx');
  const render = error => renderToStaticMarkup(createElement(FolderWindow, {
    root:null, projectTitle:'Demo', isOpen:true, selectedPath:null, error, onRetry:()=>{},
  }));
  assert.match(render(missing), /Retry loading project/);
  assert.doesNotMatch(render(missing), /Refresh remote folder/);
  assert.doesNotMatch(render(null), /Retry loading project/);
});
