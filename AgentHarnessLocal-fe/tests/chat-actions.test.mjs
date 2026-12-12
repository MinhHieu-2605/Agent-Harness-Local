import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createElement, useState } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
let server, useChatSessions;
before(async()=>{server=await createServer({server:{middlewareMode:true,ws:false,hmr:false},appType:'custom'});({useChatSessions}=await server.ssrLoadModule('/src/core/hooks/useChatSessions.hook.ts'));});
after(async()=>{await server?.close();});
test('branch độc lập; archive/restore giữ dữ liệu; thao tác cửa sổ riêng đúng phiên',()=>{
 let original, branch;
 const file=new File(['content'],'notes.txt');
 function Scenario(){
  const chat=useChatSessions(); const [step,next]=useState(0);
  if(step===0){original=chat.createSession();chat.setDraft('Original');chat.addAttachments([file],'file');next(1);}
  else if(step===1){branch=chat.branchSession(original);next(2);}
  else if(step===2){
   assert.notEqual(branch,original);
   const source=chat.sessions.find(s=>s.id===original), copy=chat.sessions.find(s=>s.id===branch);
   assert.equal(copy.draft,'Original'); assert.notEqual(source.attachments,copy.attachments); assert.equal(copy.attachments[0].files[0],file);
   chat.sessionContext(original).onDraftChange('Original edited'); chat.archiveSession(branch); next(3);
  } else if(step===3){
   assert.equal(chat.sessions.find(s=>s.id===original).draft,'Original edited');
   assert.equal(chat.sessions.find(s=>s.id===branch).draft,'Original');
   assert.equal(chat.sessions.find(s=>s.id===branch).archived,true); assert.equal(chat.activeSessionId,null);
   chat.restoreSession(branch);next(4);
  } else {assert.equal(chat.sessions.find(s=>s.id===branch).archived,false);assert.equal(chat.sessions.find(s=>s.id===branch).attachments[0].files[0],file);}
  return createElement('span',null,step===4?'verified':'pending');
 }
 assert.equal(renderToStaticMarkup(createElement(Scenario)),'<span>verified</span>');
});
test('menu đầy đủ có nhóm dự án và các lựa chọn sao chép',async()=>{
 const {ChatActions}=await server.ssrLoadModule('/src/components/shared/ChatActions.tsx');
 const noop=()=>{};
 const html=renderToStaticMarkup(createElement(ChatActions,{session:{id:'a',title:'One',folderId:'p',pinned:false,draft:'',approvalMode:'ask',modelId:null,messages:[],attachments:[]},folders:[{id:'p',title:'My project'}],onRename:noop,onPin:noop,onBranch:noop,onArchive:noop,onDelete:noop,onMove:noop,onOpenWindow:noop}));
 for(const label of ['Rename','Pin chat','Branch from chat','Copy','Plain text','Markdown','Open in new window','Delete chat','My project','Move to project','Remove from project']) assert.ok(html.includes(label),label);
 assert.match(html,/role="separator"/);assert.match(html,/is-danger/);
 assert.doesNotMatch(html,/>Archive</);
 assert.match(html,/chat-actions-menu/);
 assert.match(html,/<kbd[^>]*>R<\/kbd>/);assert.match(html,/<kbd[^>]*>P<\/kbd>/);assert.match(html,/<kbd[^>]*>W<\/kbd>/);
});

test('copy định dạng đúng lịch sử, không chèn bản nháp hoặc đọc nội dung file',async()=>{
 const {formatChat}=await server.ssrLoadModule('/src/core/utils/formatChat.util.ts');
 const session={title:'Demo',draft:'UNSENT',messages:[{role:'user',content:'Hello',attachments:[{name:'notes.txt'}]},{role:'assistant',content:'World'}]};
 assert.equal(formatChat(session),'Demo\n\nYou:\nHello\nAttachment: notes.txt\n\nAgent:\nWorld');
 assert.equal(formatChat(session,true),'# Demo\n\n## You\nHello\nAttachment: notes.txt\n\n## Agent\nWorld');
 assert.doesNotMatch(formatChat(session),/UNSENT/);
});

test('tạm ẩn Archived khỏi sidebar và giữ dữ liệu lưu trữ nguyên vẹn',async()=>{
 const {ChatSidebar}=await server.ssrLoadModule('/src/components/shared/ChatSidebar.tsx');
 const noop=()=>{};
 const session={id:'archived',title:'Saved chat',folderId:'p',pinned:true,archived:true,draft:'keep',approvalMode:'ask',modelId:null,messages:[],attachments:[]};
 const html=renderToStaticMarkup(createElement(ChatSidebar,{sessions:[session],folders:[{id:'p',title:'Project'}],activeSessionId:null,createSession:noop,onCreateProject:noop,onOpenProjectFolder:noop,renameFolder:noop,togglePin:noop,renameSession:noop,moveSession:noop,selectSession:noop,deleteSession:noop,restoreSession:noop}));
 assert.equal((html.match(/title="Saved chat"/g)||[]).length,0);
 assert.doesNotMatch(html,/aria-label="Archived"|Restore chat/);assert.equal(session.archived,true);assert.equal(session.draft,'keep');
});

test('branch sao chép lịch sử và file tin nhắn độc lập, archive giữ ghim/dự án',async()=>{
 const {CHAT_MODELS}=await server.ssrLoadModule('/src/config/chat.config.ts');
 CHAT_MODELS.push({id:'test-model',name:'Test-only model'});
 let original,branch,project; const file=new File(['source'],'source.ts');
 function Scenario(){
  const chat=useChatSessions();const [step,next]=useState(0);
  if(step===0){project=chat.createFolder('Project');original=chat.createSession(project);chat.setDraft('Sent message');chat.setModel('test-model');chat.addAttachments([file],'file');next(1);}
  else if(step===1){assert.equal(chat.sendMessage(),true);next(2);}
  else if(step===2){branch=chat.branchSession(original);next(3);}
  else if(step===3){
   const source=chat.sessions.find(s=>s.id===original),copy=chat.sessions.find(s=>s.id===branch);
   assert.equal(copy.messages[0].content,'Sent message');assert.notEqual(copy.messages,source.messages);assert.notEqual(copy.messages[0],source.messages[0]);assert.notEqual(copy.messages[0].attachments,source.messages[0].attachments);assert.equal(copy.messages[0].attachments[0].files[0],file);
   chat.togglePin(original);chat.archiveSession(original);next(4);
  } else if(step===4){chat.restoreSession(original);next(5);}
  else {const source=chat.sessions.find(s=>s.id===original);assert.equal(source.pinned,true);assert.equal(source.folderId,project);assert.equal(source.messages.length,1);}
  return createElement('span',null,step===5?'verified':'pending');
 }
 try {assert.equal(renderToStaticMarkup(createElement(Scenario)),'<span>verified</span>');}
 finally {CHAT_MODELS.splice(0);}
});
