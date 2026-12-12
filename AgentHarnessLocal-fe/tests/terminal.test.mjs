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
