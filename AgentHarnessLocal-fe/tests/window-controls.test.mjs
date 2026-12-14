import assert from 'node:assert/strict';
import {test} from 'node:test';
import {EventEmitter} from 'node:events';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';

test('window IPC điều khiển đúng main/chat, chặn sender và target sai',async()=>{
 const windows=[],handlers=new Map();
 class FakeWindow extends EventEmitter{
  constructor(options){super();this.options=options;this.webContents=new EventEmitter();this.webContents.setWindowOpenHandler=()=>{};this.webContents.send=(...args)=>this.sent=args;windows.push(this);}
  loadFile(){return Promise.resolve();}show(){}isDestroyed(){return false;}isMaximized(){return Boolean(this.maximized);}
  minimize(){this.minimized=true;}maximize(){this.maximized=true;this.emit('maximize');}unmaximize(){this.maximized=false;this.emit('unmaximize');}close(){this.closed=true;this.emit('closed');}
  static getAllWindows(){return windows;}
 }
 const app=new EventEmitter();app.whenReady=()=>Promise.resolve();app.quit=()=>{};
 const opened=[];
 const electron={app,BrowserWindow:FakeWindow,dialog:{showMessageBoxSync:()=>electron.discard ? 1 : 0},ipcMain:{handle:(channel,handler)=>handlers.set(channel,handler)},Menu:{setApplicationMenu(){}},shell:{openExternal:async url=>opened.push(url)}};
 vm.runInNewContext(await readFile('desktop/main.cjs','utf8'),{require:id=>id==='electron'?electron:id==='node:path'?path:id==='node:url'?{fileURLToPath}:{},__dirname:path.resolve('desktop'),process,console});
 await Promise.resolve();
 const main=windows[0],event={sender:main.webContents,senderFrame:{url:pathToFileURL(path.resolve('dist/index.html')).href}};
 assert.ok(handlers.has('window:minimize'));
 let allowed=false; const unload={preventDefault(){allowed=true;}}; main.webContents.emit('will-prevent-unload',unload); assert.equal(allowed,false); electron.discard=true; main.webContents.emit('will-prevent-unload',unload); assert.equal(allowed,true);
 await handlers.get('window:minimize')(event,'main');assert.equal(main.minimized,true);
 await handlers.get('window:toggle-maximize')(event,'main');assert.equal(main.maximized,true);
 assert.equal((await handlers.get('window:get-state')(event,'main')).isMaximized,true);
 await handlers.get('window:toggle-maximize')(event,'main');assert.equal(main.maximized,false);
 const child=new FakeWindow({});main.webContents.emit('did-create-window',child);
 await handlers.get('window:minimize')(event,'chat');assert.equal(child.minimized,true);
 await handlers.get('window:toggle-maximize')(event,'chat');assert.equal(child.maximized,true);assert.equal(main.maximized,false);
 await assert.rejects(async()=>handlers.get('window:close')({...event,sender:{}},'main'));
 await assert.rejects(async()=>handlers.get('window:close')(event,'invalid'));
 await assert.rejects(async()=>handlers.get('window:close')({...event,senderFrame:{url:'https://example.com'}},'main'));
 await handlers.get('window:open-colab')(event);
 await handlers.get('window:open-colab')(event,'1Notebook_ID-42');
 assert.deepEqual(opened,['https://colab.research.google.com/','https://colab.research.google.com/drive/1Notebook_ID-42']);
 await assert.rejects(async()=>handlers.get('window:open-colab')(event,'https://example.com/'));
 await assert.rejects(async()=>handlers.get('window:open-colab')({...event,sender:{}}));
 for(const channel of ['workspace:read-file','workspace:pick-file','workspace:write-file']) await assert.rejects(async()=>handlers.get(channel)({...event,sender:{}},{}),/This page cannot control app windows/);
 await handlers.get('window:close')(event,'chat');assert.equal(child.closed,true);assert.equal(main.closed,undefined);
});

test('bộ nút có minimize/maximize/close và đổi icon khi maximized',async()=>{
 const server=await createServer({server:{middlewareMode:true,ws:false,hmr:false},appType:'custom'});
 try{
  const {WindowControls}=await server.ssrLoadModule('/src/components/shared/WindowControls.tsx');
  const noop=()=>{};
  const props={isMaximized:false,onMinimize:noop,onToggleMaximize:noop,onClose:noop};
  const html=renderToStaticMarkup(createElement(WindowControls,props));
  for(const label of ['Minimize window','Maximize window','Close window'])assert.ok(html.includes(label));
  const maximized=renderToStaticMarkup(createElement(WindowControls,{...props,isMaximized:true}));
  assert.match(maximized,/Restore window/);assert.match(maximized,/icon--window-restore/);
 }finally{await server.close();}
});

test('preload chỉ truyền channel cố định và hủy subscribe không lộ IPC event',async()=>{
 let bridge;const calls=[],events=new EventEmitter();
 const ipcRenderer={invoke:async(...args)=>{calls.push(args);return {};},on:events.on.bind(events),removeListener:events.removeListener.bind(events)};
 vm.runInNewContext(await readFile('desktop/preload.cjs','utf8'),{require:()=>({contextBridge:{exposeInMainWorld:(_name,value)=>{bridge=value;}},ipcRenderer})});
 await bridge.minimizeWindow('main');await bridge.toggleMaximizeWindow('chat');await bridge.closeWindow('chat');await bridge.getWindowState('main');
 assert.deepEqual(calls,[['window:minimize','main'],['window:toggle-maximize','chat'],['window:close','chat'],['window:get-state','main']]);
 let state;const unsubscribe=bridge.onWindowState(value=>{state=value;});
 const value={target:'main',isMaximized:true};events.emit('window:state',{secret:'not exposed'},value);assert.equal(state,value);
 unsubscribe();assert.equal(events.listenerCount('window:state'),0);
 await bridge.writeFile({fileId:'chosen',content:'edited',expectedVersion:'v1'});assert.deepEqual(calls.at(-1),['workspace:write-file',{fileId:'chosen',content:'edited',expectedVersion:'v1'}]);
 await bridge.pickFile();await bridge.readFile({workspaceId:'chosen',relativePath:'src/main.ts'});
 assert.equal(calls.at(-2)[0],'workspace:pick-file');assert.deepEqual(calls.at(-1),['workspace:read-file',{workspaceId:'chosen',relativePath:'src/main.ts'}]);
 await bridge.openColab('1Notebook_ID-42');assert.deepEqual(calls.at(-1),['window:open-colab','1Notebook_ID-42']);
});
