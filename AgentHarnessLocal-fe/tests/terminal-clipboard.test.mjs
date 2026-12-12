import assert from 'node:assert/strict';
import {before,after,test} from 'node:test';
import {createServer} from 'vite';
let server;
before(async()=>{server=await createServer({server:{middlewareMode:true,ws:false,hmr:false},appType:'custom'});});
after(async()=>{await server?.close();});
async function setup(options={}) {
 const module=await server.ssrLoadModule('/src/effects/useTerminalEmulator.effect.ts');
 assert.equal(typeof module.bindTerminalClipboard,'function','terminal needs a clipboard handler independent of the unavailable WebKit navigator clipboard');
 let handler;const pasted=[],copied=[],errors=[];
 const terminal={options:{disableStdin:false},attachCustomKeyEventHandler:value=>{handler=value;},paste:value=>pasted.push(value),getSelection:()=> 'selected 🌏'};
 const dispose=module.bindTerminalClipboard(terminal,{readOnly:false,readClipboard:async()=> 'Xin chào\n🌏',writeClipboard:async value=>copied.push(value),onError:error=>errors.push(error),...options});
 const key=(code,shiftKey=true,extra={})=>{let prevented=false;const handled=handler({type:'keydown',ctrlKey:true,shiftKey,altKey:false,metaKey:false,code,preventDefault:()=>{prevented=true;},...extra});return{handled,prevented};};
 return{key,terminal,pasted,copied,errors,dispose};
}
test('terminal paste shortcuts use the supplied native clipboard and feed text through xterm once',async()=>{
 const s=await setup();
 assert.deepEqual(s.key('KeyV'),{handled:false,prevented:true});await Promise.resolve();assert.deepEqual(s.pasted,['Xin chào\n🌏']);
 assert.deepEqual(s.key('KeyV',false),{handled:false,prevented:true});await Promise.resolve();assert.deepEqual(s.pasted,['Xin chào\n🌏','Xin chào\n🌏']);
});
test('Ctrl+C remains a shell interrupt while Ctrl+Shift+C copies selection',async()=>{
 const s=await setup();assert.deepEqual(s.key('KeyC',false),{handled:true,prevented:false});assert.deepEqual(s.key('KeyC'),{handled:false,prevented:true});await Promise.resolve();assert.deepEqual(s.copied,['selected 🌏']);
});
test('Output and exited sessions never read or paste clipboard contents',async()=>{
 const s=await setup({readOnly:true,readClipboard:()=>{throw Error('read-only clipboard access');}});s.key('KeyV');await Promise.resolve();assert.deepEqual(s.pasted,[]);assert.deepEqual(s.errors,[]);
 const active=await setup();active.terminal.options.disableStdin=true;active.key('KeyV');await Promise.resolve();assert.deepEqual(active.pasted,[]);
});
test('clipboard completion after disposal or process exit does not paste into the old terminal',async()=>{
 let resolve;const s=await setup({readClipboard:()=>new Promise(done=>{resolve=done;})});s.key('KeyV');s.dispose();resolve('stale');await Promise.resolve();assert.deepEqual(s.pasted,[]);
 let resolveExit;const exited=await setup({readClipboard:()=>new Promise(done=>{resolveExit=done;})});exited.key('KeyV');exited.terminal.options.disableStdin=true;resolveExit('late');await Promise.resolve();assert.deepEqual(exited.pasted,[]);
});
test('clipboard rejection is reported without falling through to shell input',async()=>{
 const s=await setup({readClipboard:async()=>{throw Error('clipboard unavailable');}});assert.deepEqual(s.key('KeyV'),{handled:false,prevented:true});await new Promise(setImmediate);assert.equal(s.errors.length,1);assert.deepEqual(s.pasted,[]);
});
