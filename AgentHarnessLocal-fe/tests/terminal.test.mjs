import assert from 'node:assert/strict';
import {before,after,test} from 'node:test';
import {createServer} from 'vite';
let server;
before(async()=>{server=await createServer({server:{middlewareMode:true,ws:false,hmr:false},appType:'custom'});});
after(async()=>{await server?.close();});
test('terminal bytes preserve Unicode, ANSI and split UTF-8 characters',async()=>{
 const {encodeTerminalBytes,decodeTerminalBytes}=await server.ssrLoadModule('/src/core/utils/terminal.util.ts');
 const bytes=new TextEncoder().encode('\x1b[32mXin chào 🌏\x1b[0m\r\n');
 assert.deepEqual(decodeTerminalBytes(encodeTerminalBytes(bytes)),bytes);
 const decoder=new TextDecoder();let text='';for(const byte of bytes)text+=decoder.decode(decodeTerminalBytes(encodeTerminalBytes(Uint8Array.of(byte))),{stream:true});text+=decoder.decode();assert.equal(text,'\x1b[32mXin chào 🌏\x1b[0m\r\n');
});
test('terminal height preserves content and respects minimum on normal and tiny windows',async()=>{
 const {fitTerminalHeight:fit}=await server.ssrLoadModule('/src/core/utils/terminal.util.ts');
 assert.equal(fit(260,800,160,120),260);assert.equal(fit(999,800,160,120),680);assert.equal(fit(20,800,160,120),160);assert.equal(fit(260,100,160,120),100);assert.equal(fit(260,0,160,120),0);
});
test('terminal panel exposes interactive input, read-only output and real shell profiles',async()=>{
 const React=await import('react'),{renderToStaticMarkup}=await import('react-dom/server');
 const {TerminalPanel}=await server.ssrLoadModule('/src/components/shared/TerminalPanel.tsx');
 const {TerminalShellMenu}=await server.ssrLoadModule('/src/components/shared/TerminalShellMenu.tsx');
 const {TERMINAL_EMPTY}=await server.ssrLoadModule('/src/config/terminal.config.ts');
 const noop=()=>{},session={id:'test',title:'Bash 1',cwd:'/home/project',shell:'bash',exitCode:null};
 const controller={state:{...TERMINAL_EMPTY,sessions:[session]},active:session,open:true,mode:'terminal',available:true,read:noop,write:noop,resize:noop,reportError:noop};
 const html=renderToStaticMarkup(React.createElement(TerminalPanel,{controller}));
 for(const text of ['Terminal','Output','Terminal input','Hide terminal','Resize terminal','Open in separate window'])assert.ok(html.includes(text),text);
 const output=renderToStaticMarkup(React.createElement(TerminalPanel,{controller:{...controller,mode:'output'}}));assert.ok(output.includes('Terminal output'));assert.ok(output.includes('is-output'));
 const menu=renderToStaticMarkup(React.createElement(TerminalShellMenu,{shells:[{id:'bash',label:'Bash',available:true},{id:'powershell',label:'PowerShell',available:true}],onCreate:noop,onRefresh:noop}));
 assert.ok(menu.includes('data-shell="bash"'));assert.ok(menu.includes('data-shell="powershell"'));assert.ok(!menu.includes('Not installed'));
});

test('the SSH workspace shows the selected session without a duplicate toolbar', async () => {
  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { TerminalPanel } = await server.ssrLoadModule('/src/components/shared/TerminalPanel.tsx');
  const { TERMINAL_EMPTY } = await server.ssrLoadModule('/src/config/terminal.config.ts');
  const session = { id: 'remote', title: 'SSH 1', shell: 'ssh', exitCode: null, cwd: '/home/local' };
  const controller = {
    state: { ...TERMINAL_EMPTY, sessions: [session] },
    active: session,
    open: true,
    available: true,
    mode: 'terminal',
  };
  const html = renderToStaticMarkup(createElement(TerminalPanel, {
    controller,
    standalone: true,
    ssh: true,
  }));
  assert.match(html, /id="ssh-panel"/);
  assert.doesNotMatch(html, /Add SSH server|terminal-heading|terminal-modes/);
  assert.match(html, /SSH 1/);
  assert.doesNotMatch(html, /Bash|PowerShell|Return to app|\/home\/local/);
});

test('SSH tab strip uses stable numbers and displays only tabs of the selected server', async () => {
  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { SshTerminalTabs } = await server.ssrLoadModule('/src/components/shared/SshTerminalTabs.tsx');
  const first = { id: 'first', ssh: { tabNumber: 1 }, exitCode: null };
  const second = { id: 'second', ssh: { tabNumber: 3 }, exitCode: null };
  const other = { id: 'other', ssh: { tabNumber: 9 }, exitCode: null };
  const controller = {
    active: second,
    activeSshRow: { tabs: [first, second] },
    state: { sessions: [first, second, other] },
  };
  const html = renderToStaticMarkup(createElement(SshTerminalTabs, { controller }));
  assert.match(html, /Terminal 1/);
  assert.match(html, /Terminal 3/);
  assert.match(html, /New terminal/);
  assert.doesNotMatch(html, /Terminal 9/);
});

test('SSH file previews render as escaped code and keep file tabs in a separate strip', async () => {
  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { SshFileWorkspace, SshFileTabs } = await server.ssrLoadModule('/src/components/shared/SshFileWorkspace.tsx');
  const file = {
    id: 'saved-file', name: 'note.txt', path: 'src/note.txt', status: 'ready',
    content: '<script>remote()</script>', language: 'text',
  };
  const html = renderToStaticMarkup(createElement(SshFileWorkspace, {
    files: [file], activeId: file.id, canRead: true,
  }));
  const tabs = renderToStaticMarkup(createElement(SshFileTabs, { files: [file], activeId: file.id }));
  assert.match(tabs, /ssh-file-tabs/);
  assert.doesNotMatch(html, /ssh-file-tabs/);
  assert.match(html, /&lt;script&gt;remote\(\)&lt;\/script&gt;/);
  assert.doesNotMatch(html, /<textarea|<script>/);
  const edited = renderToStaticMarkup(createElement(SshFileWorkspace, {
    files: [{ ...file, draft: 'my unsaved draft', saveError: 'Remote file changed on the server. Your draft was kept.' }],
    activeId: file.id, canRead: true, canSave: true, modes: { [file.id]: 'edit' },
    edit() {}, save() {}, setMode() {},
  }));
  assert.match(edited, /aria-pressed="true">Edit/);
  assert.match(edited, /<textarea[^>]*>my unsaved draft<\/textarea>/);
  assert.match(edited, /Remote file changed on the server/);
});
