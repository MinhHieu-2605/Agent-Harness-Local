// Real React lifecycle checks in an isolated renderer; the fixture never writes native storage.
const {app,BrowserWindow}=require('electron');
app.commandLine.appendSwitch('no-sandbox');
let server;
const timeout=setTimeout(()=>{console.error('FAIL: storage hooks timeout');app.exit(1);},30000);
app.whenReady().then(async()=>{
 const {createServer}=await import('vite');server=await createServer({server:{host:'127.0.0.1',port:0,hmr:false}});await server.listen();
 const address=server.httpServer.address();const window=new BrowserWindow({show:false,webPreferences:{contextIsolation:true,nodeIntegration:false}});
 await window.loadURL(`http://127.0.0.1:${address.port}/tests/fixtures/storage-persistence.html`);
 await new Promise(resolve=>setTimeout(resolve,100));
 const result=await window.webContents.executeJavaScript('window.storageTest');console.log(result);clearTimeout(timeout);await server.close();app.exit(0);
}).catch(async error=>{console.error(error);clearTimeout(timeout);await server?.close();app.exit(1);});
