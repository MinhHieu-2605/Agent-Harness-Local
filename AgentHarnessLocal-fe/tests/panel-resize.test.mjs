import assert from 'node:assert/strict';
import {after,before,test} from 'node:test';
import {createServer} from 'vite';
let server,resolvePanelWidths,resizePanel;
const limits={min:220,max:480,collapse:140,main:320,sidebar:56,compact:720};
before(async()=>{server=await createServer({server:{middlewareMode:true,ws:false,hmr:false},appType:'custom'});({resolvePanelWidths,resizePanel}=await server.ssrLoadModule('/src/core/utils/panelResize.util.ts'));});
after(async()=>{await server?.close();});
test('hai panel giữ vùng chat, đóng không chiếm chiều rộng; cửa sổ hẹp không tràn',()=>{
 assert.deepEqual(resolvePanelWidths({chat:288,folder:320},true,true,1280,limits),{chat:288,folder:320});
 assert.deepEqual(resolvePanelWidths({chat:288,folder:320},false,true,1280,limits),{chat:0,folder:320});
 for(const viewport of [360,720,721,900,1280]){
  const widths=resolvePanelWidths({chat:480,folder:480},true,true,viewport,limits);
  assert.ok(widths.chat+widths.folder<=viewport-limits.sidebar);
  if(viewport<=720)assert.equal(widths.chat,0);
 }
});
test('kéo hai hướng, giới hạn và ngưỡng đóng không ghi chiều rộng lỗi',()=>{
 assert.deepEqual(resizePanel(288,100,'chat',400,limits),{width:388,close:false});
 assert.deepEqual(resizePanel(320,100,'folder',400,limits),{width:220,close:false});
 assert.deepEqual(resizePanel(288,1000,'chat',400,limits),{width:400,close:false});
 assert.equal(resizePanel(288,-148,'chat',400,limits).close,true);
 assert.equal(resizePanel(320,180,'folder',400,limits).close,true);
 assert.equal(resizePanel(288,-147,'chat',400,limits).close,false);
});

test('điểm kéo có ngữ nghĩa separator và liên kết đúng panel',async()=>{
 const {createElement}=await import('react');
 const {renderToStaticMarkup}=await import('react-dom/server');
 const {PanelResizeHandle}=await server.ssrLoadModule('/src/components/ui/PanelResizeHandle.tsx');
 for(const [side,id,label] of [['chat','chat-sidebar','Resize chat panel'],['folder','folder-window','Resize folder panel']]){
  const html=renderToStaticMarkup(createElement(PanelResizeHandle,{handleRef:{current:null},side,controls:id}));
  assert.match(html,/role="separator"/);assert.match(html,/tabindex="0"/);assert.ok(html.includes(`aria-controls="${id}"`));assert.ok(html.includes(label));
 }
});
