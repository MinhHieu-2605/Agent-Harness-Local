import assert from 'node:assert/strict';import {after,before,test} from 'node:test';import {createServer} from 'vite';
let server,reducer,initial,readFilePreview,getCodeLanguage;
before(async()=>{server=await createServer({server:{middlewareMode:true,ws:false,hmr:false},appType:'custom'});({fileViewerReducer:reducer,INITIAL_FILE_VIEWER:initial,getCodeLanguage}=await server.ssrLoadModule('/src/core/utils/fileViewer.util.ts'));({readFilePreview}=await server.ssrLoadModule('/src/api/filePreview.api.ts'));});after(async()=>{await server?.close();});
const file=(id,ticket)=>({id,name:'index.ts',path:`${id}/index.ts`,requestId:ticket,status:'loading',content:'',size:0,encoding:'',language:'typescript',error:null});
test('file trùng tên độc lập; đọc chậm không đổi tab, không hồi sinh tab đã đóng',()=>{
 let state=reducer(initial,{type:'open',file:file('one',1)});state=reducer(state,{type:'open',file:file('two',2)});
 state=reducer(state,{type:'loaded',id:'one',requestId:1,result:{content:'first',size:5,encoding:'utf-8'}});assert.equal(state.activeId,'two');assert.equal(state.files[0].content,'first');
 state=reducer(state,{type:'view',view:'chat'});state=reducer(state,{type:'loaded',id:'two',requestId:2,result:{content:'second',size:6,encoding:'utf-8'}});assert.equal(state.view,'chat');
 state=reducer(state,{type:'close',id:'one'});state=reducer(state,{type:'open',file:file('one',3)});state=reducer(state,{type:'loaded',id:'one',requestId:1,result:{content:'stale',size:5,encoding:'utf-8'}});assert.equal(state.files.find(f=>f.id==='one').content,'');
 state=reducer(state,{type:'close',id:'one'});state=reducer(state,{type:'loaded',id:'one',requestId:3,result:{content:'late',size:4,encoding:'utf-8'}});assert.equal(state.files.length,1);
 state=reducer(state,{type:'close',id:'two'});assert.equal(state.view,'chat');assert.equal(state.activeId,null);
});
test('browser file giữ nguyên code, file rỗng đọc được; chặn binary/size và nhận diện cú pháp',async()=>{
 const source={id:'one',name:'App.tsx',path:'App.tsx',browserFile:new File(['<script>alert("text only")</script>'],'App.tsx')};assert.equal((await readFilePreview(source)).content,'<script>alert("text only")</script>');
 assert.equal((await readFilePreview({...source,browserFile:new File([],'empty.ts')})).content,'');
 await assert.rejects(()=>readFilePreview({...source,browserFile:new File([new Uint8Array([0,1])],'bin')}),/binary/i);
 await assert.rejects(()=>readFilePreview({...source,browserFile:new File([new Uint8Array(1048577)],'large')}),/large/i);
 assert.equal(getCodeLanguage('App.TSX'),'typescript');assert.equal(getCodeLanguage('Dockerfile.dev'),'dockerfile');assert.equal(getCodeLanguage('unknown'),'plaintext');
});

test('Code View có số dòng, cú pháp, escape HTML và không còn nhãn thừa',async()=>{
 const {createElement}=await import('react');const {renderToStaticMarkup}=await import('react-dom/server');
 const {CodeWindow}=await server.ssrLoadModule('/src/components/shared/CodeWindow.tsx');
 const noop=()=>{};
 const ready={...file('code',1),status:'ready',content:'const answer = 42;\n',size:19,encoding:'utf-8'};
 const html=renderToStaticMarkup(createElement(CodeWindow,{files:[ready],activeId:'code',onSelect:noop,onClose:noop,onReload:noop}));
 assert.doesNotMatch(html,/Read only|code-file-status|code-readonly/);assert.match(html,/>View</);assert.match(html,/>Edit</);assert.match(html,/icon--refresh/);assert.match(html,/code-line-numbers/);assert.match(html,/hljs-keyword/);assert.match(html,/class="code-edit-document"[^>]*hidden/);
 const escaped=renderToStaticMarkup(createElement(CodeWindow,{files:[{...ready,language:'plaintext',content:'<script>alert("not executable")</script>'}],activeId:'code',onSelect:noop,onClose:noop,onReload:noop}));
 assert.doesNotMatch(escaped,/<script>/);assert.match(escaped,/&lt;script&gt;/);
 const failed=renderToStaticMarkup(createElement(CodeWindow,{files:[{...ready,status:'error',error:'Temporary read failure'}],activeId:'code',onSelect:noop,onClose:noop,onReload:noop}));
 assert.match(failed,/<button[^>]*aria-label="Reload file"[^>]*>/);assert.doesNotMatch(failed.match(/<button[^>]*aria-label="Reload file"[^>]*>/)[0],/disabled/);
});

test('Edit giữ bản nháp qua View, Save không xóa sửa mới hơn hoặc lỗi lưu',()=>{
 let state=reducer(initial,{type:'open',file:file('edit',1)});
 state=reducer(state,{type:'loaded',id:'edit',requestId:1,result:{content:'old',size:3,encoding:'utf-8',version:'v1'}});
 state=reducer(state,{type:'mode',scopeId:'project-edit',mode:'edit'});state=reducer(state,{type:'edit',id:'edit',draft:'new'});
 assert.equal(state.files[0].draft,'new');assert.equal(state.files[0].content,'old');
 state=reducer(state,{type:'saving',id:'edit',saveId:2});state=reducer(state,{type:'edit',id:'edit',draft:'newer'});
 state=reducer(state,{type:'saved',id:'edit',saveId:2,snapshot:'new',result:{content:'new',size:3,encoding:'utf-8',version:'v2'}});
 assert.equal(state.files[0].draft,'newer');assert.equal(state.files[0].content,'new');assert.equal(state.files[0].version,'v2');
 state=reducer(state,{type:'mode',scopeId:'project-edit',mode:'view'});assert.equal(state.files[0].draft,'newer');
 state=reducer(state,{type:'saving',id:'edit',saveId:3});state=reducer(state,{type:'save-failed',id:'edit',saveId:3,error:'File changed on disk.'});
 assert.equal(state.files[0].draft,'newer');assert.match(state.files[0].saveError,/changed/);assert.equal(state.files[0].saving,false);
});


test('Tab/Shift+Tab giữ code được chọn và căn dòng đúng',async()=>{
 const {indentCode}=await server.ssrLoadModule('/src/core/utils/indentCode.util.ts');
 assert.deepEqual(indentCode('abc',1,1,false),{value:'a  bc',start:3,end:3});
 assert.deepEqual(indentCode('one\ntwo\nthree',0,8,false),{value:'  one\n  two\nthree',start:0,end:11});
 assert.deepEqual(indentCode('  one\n  two',0,11,true),{value:'one\ntwo',start:0,end:7});
 assert.deepEqual(indentCode('  abc',4,4,true),{value:'abc',start:2,end:2});
});

test('Edit tô màu bản nháp hiện tại và escape code, không chỉ tô ở View',async()=>{
 const {createElement}=await import('react');const {renderToStaticMarkup}=await import('react-dom/server');const {CodeWindow}=await server.ssrLoadModule('/src/components/shared/CodeWindow.tsx');const noop=()=>{};
 const html=renderToStaticMarkup(createElement(CodeWindow,{files:[{...file('edit',1),status:'ready',mode:'edit',content:'old',draft:'const edited = "<script>";\n',canSave:true}],activeId:'edit',mode:'edit',onSelect:noop,onClose:noop,onReload:noop,onEdit:noop,onMode:noop,onSave:noop}));
 const edit=html.slice(html.indexOf('class="code-edit-document"'));
 assert.match(edit,/code-edit-highlight/);assert.match(edit,/hljs-keyword/);assert.match(edit,/hljs-string/);assert.match(edit,/&lt;script&gt;/);assert.doesNotMatch(edit,/<script>/);assert.match(edit,/<textarea/);
});

test('View/Edit thuộc cả cây thư mục, giữ qua đóng/mở file và độc lập giữa dự án',()=>{
 let state=reducer(initial,{type:'mode',scopeId:'project-a',mode:'edit'});
 assert.equal(state.folderModes['project-a'],'edit');
 state=reducer(state,{type:'open',file:{...file('a1',1),scopeId:'project-a'}});
 state=reducer(state,{type:'open',file:{...file('a2',2),scopeId:'project-a'}});
 state=reducer(state,{type:'loaded',id:'a1',requestId:1,result:{content:'old',size:3,encoding:'utf-8'}});
 state=reducer(state,{type:'edit',id:'a1',draft:'unsaved'});
 state=reducer(state,{type:'mode',scopeId:'project-a',mode:'view'});
 assert.equal(state.folderModes['project-a'],'view');assert.equal(state.files[0].draft,'unsaved');
 state=reducer(state,{type:'mode',scopeId:'project-b',mode:'edit'});
 assert.equal(state.folderModes['project-a'],'view');assert.equal(state.folderModes['project-b'],'edit');
 state=reducer(state,{type:'close',id:'a1'});state=reducer(state,{type:'close',id:'a2'});
 assert.equal(state.folderModes['project-b'],'edit');
 state=reducer(state,{type:'open',file:{...file('a3',3),scopeId:'project-a'}});
 assert.equal(state.folderModes['project-a'],'view');assert.equal(Object.hasOwn(state.files[0],'mode'),false);
});

test('browser PNG và SVG mở được preview, SVG giữ source để Edit',async()=>{
 const png=new File([new Uint8Array([137,80,78,71,0,0])],'icon.PNG',{type:'image/png'});
 const result=await readFilePreview({id:'png',name:png.name,path:png.name,browserFile:png});assert.equal(result.image.mime,'image/png');assert.match(result.image.dataUrl,/^data:image\/png;base64,/);
 const svg=new File(['<svg xmlns="http://www.w3.org/2000/svg"><script>throw 1</script></svg>'],'icon.svg');const vector=await readFilePreview({id:'svg',name:svg.name,path:svg.name,browserFile:svg});assert.equal(vector.image.mime,'image/svg+xml');assert.match(vector.content,/<svg/);
});

test('PNG luôn là ảnh; SVG View là ảnh, Edit là source; không chèn SVG vào DOM',async()=>{
 const {createElement}=await import('react');const {renderToStaticMarkup}=await import('react-dom/server');const {CodeWindow}=await server.ssrLoadModule('/src/components/shared/CodeWindow.tsx');const noop=()=>{};
 const render=(mime,mode)=>renderToStaticMarkup(createElement(CodeWindow,{files:[{...file('img',1),name:mime==='image/png'?'icon.png':'icon.svg',status:'ready',content:'<svg><script>throw 1</script></svg>',image:{mime,dataUrl:`data:${mime};base64,AA==`}}],activeId:'img',mode,onSelect:noop,onClose:noop,onReload:noop,onEdit:noop,onMode:noop,onSave:noop}));
 assert.match(render('image/png','edit'),/<img[^>]+alt="icon.png"/);assert.doesNotMatch(render('image/png','edit'),/<textarea/);
 const vector=render('image/svg+xml','view');assert.match(vector,/<img/);assert.doesNotMatch(vector,/<script>/);assert.match(vector,/data:image\/svg\+xml/);
 assert.match(render('image/svg+xml','edit'),/<textarea/);
});

test('selecting or loading a detached code tab preserves the main chat view', () => {
  const first = { id: 'first', requestId: 1, status: 'loading' };
  const second = { id: 'second', requestId: 2, status: 'loading' };
  let state = reducer(initial, { type: 'open', file: first, reveal: false });
  state = reducer(state, { type: 'open', file: second, reveal: false });
  assert.equal(state.view, 'chat');
  assert.equal(state.activeId, second.id);
  state = reducer(state, { type: 'select', id: first.id, reveal: false });
  assert.equal(state.view, 'chat');
  assert.equal(state.activeId, first.id);
  assert.equal(reducer(state, { type: 'select', id: second.id }).view, 'code');
});
