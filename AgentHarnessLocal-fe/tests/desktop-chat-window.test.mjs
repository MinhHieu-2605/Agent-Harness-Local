import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EventEmitter } from 'node:events';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

test('desktop chỉ mở cửa sổ trắng an toàn và dọn listener sau mỗi lần đóng',async()=>{
 const windows=[];
 class FakeWindow extends EventEmitter {
  constructor(options){super();this.options=options;this.webContents=new EventEmitter();this.webContents.setWindowOpenHandler=(fn)=>{this.openHandler=fn;};this.webContents.on=this.webContents.on.bind(this.webContents);windows.push(this);}
  loadFile(){return Promise.resolve();} show(){} isDestroyed(){return false;} close(){this.emit('closed');}
  static getAllWindows(){return windows;}
 }
 const app=new EventEmitter();app.whenReady=()=>Promise.resolve();app.quit=()=>{};
 const electron={app,BrowserWindow:FakeWindow,dialog:{},ipcMain:{handle(){}},Menu:{setApplicationMenu(){}}};
 const dirname=path.resolve('desktop');
 const source=await readFile('desktop/main.cjs','utf8');
 vm.runInNewContext(source,{require:(id)=>id==='electron'?electron:id==='node:path'?path:id==='node:url'?{fileURLToPath}: {},__dirname:dirname,process,console});
 await Promise.resolve();
 const main=windows[0];
 assert.equal(main.options.frame,false);
 assert.equal(main.openHandler({url:'https://example.com'}).action,'deny');
 const allowed=main.openHandler({url:'about:blank'});
 assert.equal(allowed.overrideBrowserWindowOptions.frame,false);
 assert.equal(allowed.action,'allow');assert.equal(allowed.overrideBrowserWindowOptions.webPreferences.nodeIntegration,false);assert.equal(allowed.overrideBrowserWindowOptions.webPreferences.sandbox,true);
 const initial=main.listenerCount('closed');
 for(let i=0;i<15;i++){
  const child=new FakeWindow({});main.webContents.emit('did-create-window',child);
  assert.equal(child.openHandler({url:'about:blank'}).action,'deny');
  let prevented=false;child.webContents.emit('will-navigate',{preventDefault(){prevented=true;}});assert.equal(prevented,true);
  child.close();assert.equal(main.listenerCount('closed'),initial);
 }
});
