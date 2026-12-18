import assert from 'node:assert/strict';import {before,after,test} from 'node:test';import {createServer} from 'vite';let server;
before(async()=>{server=await createServer({server:{middlewareMode:true}})});after(async()=>server?.close());
test('Browser URL accepts real web and localhost without granting app/file schemes',async()=>{
 const {normalizeBrowserUrl}=await server.ssrLoadModule('/src/core/utils/browser.util.ts');
 assert.equal(normalizeBrowserUrl('example.com'),'https://example.com/');
 assert.equal(normalizeBrowserUrl('localhost:3000/ui'),'http://localhost:3000/ui');
 assert.equal(normalizeBrowserUrl('http://127.0.0.1:5173'),'http://127.0.0.1:5173/');
 for(const url of ['javascript:alert(1)','file:///etc/passwd','tauri://localhost','https://tauri.localhost','http://ipc.localhost','https://user:pass@example.com'])assert.throws(()=>normalizeBrowserUrl(url),undefined,url);
});
test('Browser address accepts search terms and domain ports while blocking unsafe schemes',async()=>{
 const {resolveBrowserAddress}=await server.ssrLoadModule('/src/core/utils/browser.util.ts');
 assert.equal(resolveBrowserAddress('example.com:8080/ui'),'https://example.com:8080/ui');
 assert.equal(resolveBrowserAddress('localhost:3000'),'http://localhost:3000/');
 for(const query of ['react components','React.js tutorial','hướng dẫn Rust'])assert.equal(new URL(resolveBrowserAddress(query)).searchParams.get('q'),query);
 for(const value of ['file:///etc/passwd','javascript:alert(1)','http://ipc.localhost'])assert.throws(()=>resolveBrowserAddress(value));
});

test('Standalone chrome exposes persistent window controls and bookmark actions',async()=>{
 const React=await import('react'),{renderToStaticMarkup}=await import('react-dom/server');
 const {BrowserWindow}=await server.ssrLoadModule('/src/components/shared/BrowserWindow.tsx');
 const {EMPTY_BROWSER}=await server.ssrLoadModule('/src/config/browser.config.ts');
 const noop=()=>{};
 const browser={state:{...EMPTY_BROWSER,url:'https://example.com/',hasPage:true},address:'https://example.com/',opened:true,available:true,viewportReady:true,navigate:noop,editAddress:noop,close:noop,action:noop,updateViewport:noop,detach:noop,dock:noop,focus:noop,windowAction:noop,newTab:noop,selectTab:noop,closeTab:noop,toggleBookmark:noop};
 const html=renderToStaticMarkup(React.createElement(BrowserWindow,{active:true,browser,standalone:true}));
 assert.match(html,/class="window-controls"/);
 assert.match(html,/<input[^>]+inputMode="url"[^>]+autoComplete="off"/i);
 for(const label of ['Minimize window','Maximize window','Close window','Site information','Bookmark this page','Bookmarks'])assert.ok(html.includes('aria-label="'+label+'"'),label);
 assert.ok(!html.includes('class="browser-traffic-lights"'));
});

test('Browser tab uses the website favicon instead of the generic globe',async()=>{
 const React=await import('react'),{renderToStaticMarkup}=await import('react-dom/server');
 const {BrowserTabs}=await server.ssrLoadModule('/src/components/shared/BrowserTabs.tsx');
 const icon='data:image/png;base64,iVBORw0KGgo=';
 const html=renderToStaticMarkup(React.createElement(BrowserTabs,{disabled:false,browser:{available:true,state:{activeTabId:'gemini',tabs:[{id:'gemini',title:'Google Gemini',url:'https://gemini.google.com/',favicon:icon}]},newTab:()=>{},selectTab:()=>{},closeTab:()=>{}}}));
 assert.ok(html.includes('src="'+icon+'"'));assert.ok(!html.includes('icon--language'));
});

test('Device preview scales display uniformly without changing its logical viewport',async()=>{
 const {browserViewportScale}=await server.ssrLoadModule('/src/core/utils/browser.util.ts');
 for(const requested of [{width:390,height:844},{width:768,height:1024}]){
  const copy={...requested},scale=browserViewportScale(requested,{width:400,height:500},0.76);
  assert.ok(scale>0&&scale<1);assert.deepEqual(requested,copy);
  assert.ok(requested.width*scale<=304&&requested.height*scale<=380);
  assert.ok(Math.abs((requested.width*scale)/(requested.height*scale)-requested.width/requested.height)<1e-9);
 }
});

test('Embedded browser keeps its toolbar outside the device viewport',async()=>{
 const React=await import('react'),{renderToStaticMarkup}=await import('react-dom/server');
 const {BrowserWindow}=await server.ssrLoadModule('/src/components/shared/BrowserWindow.tsx');
 const {EMPTY_BROWSER}=await server.ssrLoadModule('/src/config/browser.config.ts');
 const noop=()=>{},browser={state:EMPTY_BROWSER,address:'',available:true,opened:false,viewportReady:true,navigate:noop,editAddress:noop,close:noop,action:noop,updateViewport:noop,detach:noop,dock:noop,focus:noop,windowAction:noop,newTab:noop,selectTab:noop,closeTab:noop,toggleBookmark:noop};
 const html=renderToStaticMarkup(React.createElement(BrowserWindow,{active:true,browser}));
 assert.match(html,/is-embedded/);assert.ok(html.indexOf('browser-frame-chrome')<html.indexOf('browser-canvas'));
 assert.ok(!html.includes('browser-traffic-lights'));assert.ok(!html.includes('browser-resize-handle'));
 assert.ok(html.includes('browser-detach'));assert.ok(html.includes('icon--open-window'));assert.ok(html.includes('icon--bookmark'));assert.ok(!html.includes('icon--library'));
 assert.ok(html.indexOf('browser-detach')>html.indexOf('browser-addressbar'));
 assert.equal((html.match(/aria-label="Open in separate window"/g)||[]).length,1);
});
