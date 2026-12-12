import assert from 'node:assert/strict';
import {after,before,test} from 'node:test';
import {createElement,useState} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';
let server,useChatSessions,getAutoChatTitle;
before(async()=>{server=await createServer({server:{middlewareMode:true,ws:false,hmr:false},appType:'custom'});({useChatSessions}=await server.ssrLoadModule('/src/core/hooks/useChatSessions.hook.ts'));({getAutoChatTitle}=await server.ssrLoadModule('/src/core/utils/getAutoChatTitle.util.ts'));});
after(async()=>{await server?.close();});
test('tiêu đề dùng nội dung đầu, gọn và giữ Unicode',()=>{
 assert.equal(getAutoChatTitle('  \n Thiết kế   trang đăng nhập\nYêu cầu chi tiết'),'Thiết kế trang đăng nhập');
 assert.equal(getAutoChatTitle('  '),'New chat');
 const title=getAutoChatTitle('🚀'.repeat(90));assert.equal(Array.from(title).length,60);assert.ok(title.endsWith('…'));
});
test('tên tự động đồng bộ theo phiên; tên thủ công và tên nhánh không bị ghi đè',()=>{
 let first,branch;
 function Scenario(){
  const chat=useChatSessions();const [step,next]=useState(0);
  if(step===0){chat.setDraft('Build a login page');next(1);}
  else if(step===1){first=chat.activeSessionId;assert.equal(chat.sessionContext(first).session.title,'Build a login page');chat.renameSession(first,'Authentication UI');chat.setDraft('Updated request');next(2);}
  else if(step===2){assert.equal(chat.sessionContext(first).session.title,'Authentication UI');chat.createSession();chat.setDraft('Design dashboard');next(3);}
  else if(step===3){assert.equal(chat.sessionContext(chat.activeSessionId).session.title,'Design dashboard');chat.selectSession(first);next(4);}
  else if(step===4){assert.equal(chat.sessionContext(chat.activeSessionId).session.title,'Authentication UI');branch=chat.branchSession(first);next(5);}
  else if(step===5){chat.sessionContext(branch).onDraftChange('Branch changes');next(6);}
  else{assert.equal(chat.sessionContext(branch).session.title,'Branch of Authentication UI');assert.equal(chat.sessionContext(first).session.title,'Authentication UI');}
  return createElement('span',null,step===6?'verified':'pending');
 }
 assert.equal(renderToStaticMarkup(createElement(Scenario)),'<span>verified</span>');
});
