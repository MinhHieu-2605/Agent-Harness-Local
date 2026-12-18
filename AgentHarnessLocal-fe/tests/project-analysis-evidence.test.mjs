import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

let server;
before(async () => { server = await createServer({ server: { middlewareMode: true, ws: false, hmr: false } }); });
after(async () => server.close());

const source = { path: 'package.json', line: 2, anchor: '"test": "node --test"' };

test('a citation resolves only the recorded line with the exact anchor', async () => {
  const { citedLine, createProjectSourceFile } = await server.ssrLoadModule('/src/core/utils/projectSource.util.ts');
  assert.equal(citedLine('{\r\n    "test": "node --test"\r\n}', source), 2);
  assert.equal(citedLine('\n\n"test": "node --test"', source), null);
  assert.equal(citedLine('\n"test": "node --test",', source), null);
  assert.ok(createProjectSourceFile('project-1', source));
  for (const path of ['/package.json', '../package.json', 'a/../package.json', 'a//b.json', 'a\\b.json', 'https://example.com/a.json', 'file:///a.json']) {
    assert.equal(createProjectSourceFile('project-1', { ...source, path }), null);
  }
  assert.equal(createProjectSourceFile('project-1', { ...source, line: 0 }), null);
  assert.equal(createProjectSourceFile('project-1', { ...source, line: 1.5 }), null);
  assert.equal(createProjectSourceFile('project-1', { ...source, anchor: '' }), null);
  assert.equal(createProjectSourceFile('../project-1', source), null);
});

test('the coordinator commits evidence even when the report has no separate Markdown body', async () => {
  const { ChatCoordinator } = await server.ssrLoadModule('/src/core/services/chatCoordinator.service.ts');
  let session = { id: 's', draft: 'Analyze this project', modelId: 'm', messages: [], attachments: [] };
  const projectAnalysis = {
    projectId: 'project-1', dependencies: [], scripts: [{ name: 'test', command: 'node --test', source }], configurations: [], unverified: ['deployment'],
  };
  const coordinator = new ChatCoordinator({
    begin: async () => {}, cancel: async () => {}, release: async () => {},
    generate: async () => ({ content: '', modelId: 'm', modelName: 'Agent', projectAnalysis }),
  }, {
    get: () => session, model: () => ({ id: 'm', name: 'Agent' }), flush: async () => {},
    commit: async value => { session = value; },
  });
  assert.equal(await coordinator.send('s'), true);
  assert.deepEqual(session.messages.at(-1).projectAnalysis, projectAnalysis);
});

test('native source reads use the stored project and the validated citation path', async () => {
  const { readProjectSource } = await server.ssrLoadModule('/src/core/services/projectSource.service.ts');
  const { createProjectSourceFile } = await server.ssrLoadModule('/src/core/utils/projectSource.util.ts');
  const calls = [];
  const file = { ...createProjectSourceFile('project-1', source), relativePath: 'arbitrary.json', fileId: 'other' };
  globalThis.window = { desktop: {
    reopenProject: async id => { calls.push(id); return { workspaceId: 'workspace-1' }; },
    readFile: async request => { calls.push(request); return { ok: true, content: 'disk', size: 4, encoding: 'utf-8' }; },
  } };
  try {
    await assert.rejects(readProjectSource({ ...file, citation: { ...source, path: '../arbitrary.json' } }));
    assert.equal((await readProjectSource(file)).content, 'disk');
    assert.deepEqual(calls, ['project-1', { fileId: undefined, workspaceId: 'workspace-1', relativePath: 'package.json' }]);
  } finally {
    delete globalThis.window;
  }
});

test('only structured evidence becomes a source action and stale lines render without a highlight', async () => {
  const { ProjectAnalysisCard } = await server.ssrLoadModule('/src/components/shared/ProjectAnalysisCard.tsx');
  const { CodeDocument } = await server.ssrLoadModule('/src/components/shared/CodeWindow.tsx');
  const { createProjectSourceFile, loadingCodeFile } = await server.ssrLoadModule('/src/core/utils/projectSource.util.ts');
  const lockedSource = { path: 'package-lock.json', line: 180, anchor: '"version": "1.2.3"' };
  const analysis = {
    projectId: 'project-1', configurations: [], unverified: ['deployment'], unverifiedFiles: ['vite.config.ts'],
    scripts: [{ name: 'test', command: 'node --test', source }],
    dependencies: [
      { name: 'example', declared: '^1.2.0', declaredSource: source, locked: '1.2.3', lockedSource },
      { name: 'invalid', declared: '1.0.0', declaredSource: { ...source, path: 'https://example.invalid' } },
    ],
  };
  const card = renderToStaticMarkup(createElement(ProjectAnalysisCard, { analysis, onOpen: () => {} }));
  assert.match(card, /<button[^>]*>package-lock\.json:180<\/button>/);
  assert.match(card, /Source location unavailable/);
  assert.match(card, /Could not verify configuration in <code>vite\.config\.ts<\/code>/);
  assert.doesNotMatch(card, /href=|https:\/\//);
  const file = { ...loadingCodeFile(createProjectSourceFile('project-1', lockedSource), 1), status: 'ready' };
  const view = content => renderToStaticMarkup(createElement(CodeDocument, { file: { ...file, content }, active: true, mode: 'view', readOnly: true }));
  assert.match(view('\n'.repeat(179) + lockedSource.anchor), /code-citation-highlight[^>]*179 \* var\(--line-height-code\)/);
  const stale = view('\n'.repeat(180) + lockedSource.anchor);
  assert.match(stale, /The cited line has changed/);
  assert.doesNotMatch(stale, /code-citation-highlight/);
});

test('chat saves model text verbatim and displays it without a generated report or verdict', async () => {
  const { ChatCoordinator } = await server.ssrLoadModule('/src/core/services/chatCoordinator.service.ts');
  const { ChatMessageItem } = await server.ssrLoadModule('/src/components/shared/ChatMessageItem.tsx');
  let session = { id: 's', draft: 'Check facts', modelId: 'm', messages: [], attachments: [] };
  const content = '\n  **Model reply**  \n[{"claim":"A"}]\n';
  const coordinator = new ChatCoordinator({
    begin: async () => {}, cancel: async () => {}, release: async () => {},
    generate: async () => ({ content, modelId: 'm', modelName: 'Agent' }),
  }, {
    get: () => session, model: () => ({ id: 'm', name: 'Agent' }), flush: async () => {},
    commit: async value => { session = value; },
  });
  assert.equal(await coordinator.send('s'), true);
  const message = session.messages.at(-1);
  assert.equal(message.content, content);
  const html = renderToStaticMarkup(createElement(ChatMessageItem, {message}));
  assert.match(html, /Model reply.*claim/s);
  assert.doesNotMatch(html, /Chưa xác minh|project-analysis-model-note|Independently unverified/);
});
