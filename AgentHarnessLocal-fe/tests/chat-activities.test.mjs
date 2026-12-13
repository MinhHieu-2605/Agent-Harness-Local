import assert from 'node:assert/strict';
import {before,after,test} from 'node:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';
let server;
before(async()=>{server=await createServer({server:{middlewareMode:true,ws:false,hmr:false},appType:'custom'});});
after(async()=>server?.close());
const activity=(overrides={})=>({id:'operation',toolCallId:'tool',sessionId:'s',requestId:'r',status:'pending',preview:{name:'write_file',path:'src/file.ts',diff:'--- before\n+++ after\n@@ -1,1 +1,1 @@\n-old\n+<script>alert(1)</script>'},output:'',...overrides});
const session=()=>({id:'s',title:'Chat',draft:'Change file',modelId:'m',messages:[],attachments:[],approvalMode:'ask'});
async function fixture(){
 const {ChatCoordinator}=await server.ssrLoadModule('/src/core/services/chatCoordinator.service.ts');
 let current=session(),request,complete,started;const ready=new Promise(r=>started=r),decisions=[];
 const api={begin:async r=>{request=r.requestId;},generate:()=>{started();return new Promise(r=>complete=r);},cancel:async()=>({...partial(),sequence:2,activities:[activity({requestId:request,status:'cancelled'})]}),release:async()=>{},respondApproval:async(...args)=>{decisions.push(args);}};
 const partial=()=>({sessionId:'s',requestId:request,sequence:1,content:'',thinking:'',modelId:'m',modelName:'Model',activities:[activity({requestId:request})]});
 const controller=new ChatCoordinator(api,{get:()=>current,model:()=>({id:'m'}),flush:async()=>{},commit:async v=>{current=v;}});
 const pending=controller.send('s');await ready;controller.acceptDelta(partial());
 return {controller,api,decisions,partial,pending,get:()=>current,complete};
}
test('activity-only live partial shows escaped diff and decisions; history and remote partial remain read-only',async()=>{
 const {ChatWindow}=await server.ssrLoadModule('/src/components/shared/ChatWindow.tsx');const noop=()=>{};
 const partial={sessionId:'s',requestId:'r',sequence:1,content:'',thinking:'',modelId:'m',modelName:'Model',activities:[activity()]};
 const props={session:session(),sending:true,partial,models:[],onDraftChange:noop,onApprovalChange:noop,onModelChange:noop,onThinkingChange:noop,onSend:noop,onAddAttachments:noop,onRemoveAttachment:noop};
 const live=renderToStaticMarkup(createElement(ChatWindow,{...props,onRespondApproval:async()=>{},onStop:noop}));
 assert.match(live,/src\/file.ts/);assert.match(live,/Write file/);assert.match(live,/icon--check/);assert.match(live,/icon--close/);assert.match(live,/Waiting for your approval/);assert.doesNotMatch(live,/Receiving response…/);assert.match(live,/Approve once/);assert.match(live,/Reject/);assert.match(live,/&lt;script&gt;/);assert.doesNotMatch(live,/<script>/);assert.match(live,/agent-diff-add/);assert.match(live,/agent-diff-remove/);
 const foreign=renderToStaticMarkup(createElement(ChatWindow,{...props,onRespondApproval:async()=>{},onStop:noop,partial:{...partial,activities:[activity({sessionId:'different'})]}}));assert.doesNotMatch(foreign,/aria-label="Approve once"/);
 const remote=renderToStaticMarkup(createElement(ChatWindow,props));assert.match(remote,/src\/file.ts/);assert.doesNotMatch(remote,/aria-label="Approve once"/);
 const saved=renderToStaticMarkup(createElement(ChatWindow,{...props,sending:false,partial:undefined,onRespondApproval:async()=>{},session:{...session(),messages:[{id:'history',role:'assistant',content:'',activities:[activity()]}]}}));assert.match(saved,/src\/file.ts/);assert.doesNotMatch(saved,/aria-label="Approve once"/);
});
test('decisions bind original request and activity IDs, reject stale/foreign requests and prevent duplicate submission',async()=>{
 const f=await fixture();const request=f.partial().requestId;
 await assert.rejects(f.controller.respondApproval('s','old','operation',true));await assert.rejects(f.controller.respondApproval('s',request,'foreign',true));assert.equal(f.decisions.length,0);
 await f.controller.respondApproval('s',request,'operation',false);assert.deepEqual(f.decisions,[['s',request,'operation',false]]);
 await assert.rejects(f.controller.respondApproval('s',request,'operation',true));assert.equal(f.decisions.length,1);
 await f.controller.cancel('s');await assert.rejects(f.controller.respondApproval('s',request,'operation',true));f.complete(f.partial());await f.pending;
});
test('failed approval can be retried and tool-only interrupted response survives storage roundtrip',async()=>{
 const f=await fixture();let calls=0;f.api.respondApproval=async()=>{if(!calls++)throw {code:'stale_approval'};};const request=f.partial().requestId;
 await assert.rejects(f.controller.respondApproval('s',request,'operation',true));await f.controller.respondApproval('s',request,'operation',false);assert.equal(calls,2);
 await f.controller.cancel('s');f.complete(f.partial());await f.pending;const reply=f.get().messages.at(-1);assert.equal(reply.role,'assistant');assert.equal(reply.content,'');assert.equal(reply.interrupted,true);assert.equal(reply.activities[0].status,'cancelled');
 const {serializeSession,deserializeSession}=await server.ssrLoadModule('/src/core/services/sessionPersistence.service.ts');const saved=JSON.parse(JSON.stringify(await serializeSession(f.get())));assert.deepEqual(deserializeSession(saved).messages.at(-1).activities,reply.activities);
});
test('successful tool-only response is committed with activity output and exit status',async()=>{
 const f=await fixture();f.complete({...f.partial(),activities:[activity({status:'succeeded',output:'actual output',exitCode:0})]});assert.equal(await f.pending,true);assert.equal(f.get().messages.at(-1).activities[0].output,'actual output');assert.equal(f.get().messages.at(-1).activities[0].exitCode,0);
});
test('retry retains interrupted tool operations as historical records',async()=>{
 const f=await fixture();await f.controller.cancel('s');f.complete(f.partial());await f.pending;const interrupted=f.get().messages.at(-1);
 f.api.generate=async()=>({content:'Retried',modelId:'m',modelName:'Model'});assert.equal(await f.controller.send('s',true),true);assert.ok(f.get().messages.includes(interrupted));assert.equal(f.get().messages.at(-1).content,'Retried');
});
test('stopped regeneration retains both original answer and new tool-only partial',async()=>{
 const f=await fixture();f.complete({content:'Original',modelId:'m',modelName:'Model'});await f.pending;const original=f.get().messages.at(-1);let complete,started;const ready=new Promise(r=>started=r);let request;
 f.api.begin=async r=>{request=r.requestId;};f.api.generate=()=>{started();return new Promise(r=>complete=r);};f.api.cancel=async()=>({sessionId:'s',requestId:request,sequence:2,content:'',thinking:'',modelId:'m',modelName:'Model',activities:[activity({requestId:request,status:'cancelled'})]});
 const pending=f.controller.send('s',true);await ready;await f.controller.cancel('s');complete({content:'late',modelId:'m',modelName:'Model'});await pending;
 assert.ok(f.get().messages.includes(original));assert.equal(f.get().messages.at(-1).interrupted,true);assert.equal(f.get().messages.at(-1).activities[0].status,'cancelled');
});
test('card buttons dispatch their own operation and decision only on click, locking double clicks',async()=>{
 const {AgentActivityCard}=await server.ssrLoadModule('/src/components/shared/AgentActivityCard.tsx');const calls=[];let buttons;
 function Capture({onRespondApproval}){
  const tree=AgentActivityCard({activity:activity(),onRespondApproval});buttons=[];
  function visit(node){if(!node||typeof node!=='object')return;if(node.type==='button')buttons.push(node);for(const child of [node.props?.children].flat())visit(child);}
  visit(tree);return tree;
 }
 let resolve;
 renderToStaticMarkup(createElement(Capture,{onRespondApproval:(...args)=>{calls.push(args);return new Promise(r=>resolve=r);}}));assert.deepEqual(calls,[]);
 buttons.find(button=>button.props['aria-label']==='Approve once').props.onClick();buttons.find(button=>button.props['aria-label']==='Reject').props.onClick();assert.deepEqual(calls,[['operation',true]]);resolve();await new Promise(setImmediate);
 renderToStaticMarkup(createElement(Capture,{onRespondApproval:async(...args)=>calls.push(args)}));buttons.find(button=>button.props['aria-label']==='Reject').props.onClick();await new Promise(setImmediate);assert.deepEqual(calls,[['operation',true],['operation',false]]);
});
test('activity card renders command, cwd, real output and exit status safely',async()=>{
 const {AgentActivityCard}=await server.ssrLoadModule('/src/components/shared/AgentActivityCard.tsx');const html=renderToStaticMarkup(createElement(AgentActivityCard,{activity:activity({status:'succeeded',preview:{name:'run_command',command:'printf "<unsafe>"',shell:'bash',workingDirectory:'/workspace'},output:'<img src=x onerror=alert(1)>',exitCode:7,error:'<failure>'})}));
 for(const text of ['Run command','bash','/workspace','&lt;unsafe&gt;','&lt;img','Exit code','7','&lt;failure&gt;'])assert.ok(html.includes(text),text);assert.doesNotMatch(html,/<img|aria-label="Approve once"/);
});
test('successful regeneration retains prior real tool operations as immutable history',async()=>{
 const f=await fixture();f.complete({...f.partial(),content:'Original answer',activities:[activity({status:'succeeded',output:'File written.'})]});await f.pending;const original=f.get().messages.at(-1);
 f.api.generate=async()=>({content:'Regenerated answer',modelId:'m',modelName:'Model'});assert.equal(await f.controller.send('s',true),true);
 assert.ok(f.get().messages.includes(original));assert.equal(original.activities[0].output,'File written.');assert.equal(f.get().messages.at(-1).content,'Regenerated answer');assert.equal(f.get().messages.length,3);
});

test('diff view preserves line numbers, newline markers and literal header-like code',async()=>{
 const {parseAgentDiff}=await server.ssrLoadModule('/src/core/utils/agentDiff.util.ts');
 const parsed=parseAgentDiff('--- a/a.ts\n+++ b/a.ts\n@@ -1,2 +1,2 @@\n-old\n+new\r\n --- literal code\n\\ No newline at end of file\n');
 assert.equal(parsed.added,1);assert.equal(parsed.removed,1);
 assert.deepEqual(parsed.rows.filter(row=>row.kind==='remove'||row.kind==='add').map(row=>[row.oldLine,row.newLine,row.text,row.crlf]),[[1,undefined,'old',false],[undefined,1,'new',true]]);
 assert.ok(parsed.rows.some(row=>row.text==='--- literal code'));assert.ok(parsed.rows.some(row=>row.kind==='note'));
 assert.equal(parseAgentDiff('not a unified diff'),null);
});
test('approval card separates diff rows, result footer and accessible decisions',async()=>{
 const {AgentActivityCard}=await server.ssrLoadModule('/src/components/shared/AgentActivityCard.tsx');
 const html=renderToStaticMarkup(createElement(AgentActivityCard,{activity:activity({preview:{name:'write_file',path:'sort_words.py',diff:'--- a/sort_words.py\n+++ b/sort_words.py\n@@ -0,0 +1,1 @@\n+print("hi")\n\\ No newline at end of file\n'}}),onRespondApproval:async()=>{}}));
 assert.match(html,/agent-diff-row/);assert.match(html,/agent-activity-footer/);assert.match(html,/data-tooltip="No newline at end of file"/);assert.doesNotMatch(html,/agent-diff-note|>No newline at end of file</);assert.doesNotMatch(html,/@@ -0,0|--- a\/sort_words/);assert.match(html,/aria-label="Approve once"/);
});

test('approval diff highlights complete Python syntax without changing rows or multiline strings',async()=>{
 const {highlightAgentDiff}=await server.ssrLoadModule('/src/core/utils/agentDiffHighlight.util.ts');
 const rows=['def greet():','    text = """first','second"""','    # comment','    return text'].map((text,index)=>({kind:'add',text,newLine:index+1,crlf:false}));
 const tokens=highlightAgentDiff(rows,'src/greet.py');
 const text=items=>items.map(item=>item.type==='text'?item.value:text(item.children)).join('');
 assert.deepEqual(tokens.map(text),rows.map(row=>row.text));
 assert.match(JSON.stringify(tokens[0]),/hljs-keyword/);assert.match(JSON.stringify(tokens[2]),/hljs-string/);assert.match(JSON.stringify(tokens[3]),/hljs-comment/);
});
test('approval diff renders shared syntax colors and hides standalone newline note',async()=>{
 const {AgentActivityCard}=await server.ssrLoadModule('/src/components/shared/AgentActivityCard.tsx');
 const html=renderToStaticMarkup(createElement(AgentActivityCard,{activity:activity({preview:{name:'write_file',path:'sort.py',diff:'--- a/sort.py\n+++ b/sort.py\n@@ -0,0 +1,3 @@\n+def sort_words(value):\n+    # Keep output sorted\n+    return sorted("hello world".split())\n\\ No newline at end of file\n'}})}));
 for(const token of ['agent-syntax','hljs-keyword','hljs-string','hljs-comment'])assert.ok(html.includes(token),token);
 assert.doesNotMatch(html,/agent-diff-note|>No newline at end of file</);
});

test('file confirmations stay on the operation header while command output retains its own panel',async()=>{
 const {AgentActivityCard}=await server.ssrLoadModule('/src/components/shared/AgentActivityCard.tsx');
 const render=(name,output,exitCode)=>renderToStaticMarkup(createElement(AgentActivityCard,{activity:activity({status:'succeeded',preview:{name,path:'file.py'},output,exitCode})}));
 for(const [name,output,label] of [['write_file','File written.','File saved'],['delete_file','File deleted.','File deleted']]){
  const html=render(name,output);
  assert.match(html,new RegExp('role="status">.*'+label+'</span>'));
  assert.doesNotMatch(html,/aria-label="Output"/);
 }
 const command=render('run_command','File written.',0);
 assert.match(command,/aria-label="Output"/);
 assert.match(command,/File written\./);
});

test('each deleted-file card keeps undo on the frame and enables it only with a backup', async () => {
 const {AgentActivityCard} = await server.ssrLoadModule('/src/components/shared/AgentActivityCard.tsx');
 const deleted = activity({status:'succeeded', preview:{name:'delete_file', path:'a.txt'}, output:'File deleted.'});
 const render = props => renderToStaticMarkup(createElement(AgentActivityCard, {activity:deleted, ...props}));
 const historical = render({});
 assert.match(historical, /<\/details><\/div><button[^>]*class="agent-undo-button"[^>]*aria-disabled="true"[^>]*data-tooltip="The backup for this deletion is unavailable\."/);
 assert.doesNotMatch(historical, /agent-activity-footer|class="ui-button agent-undo-button"/);
 assert.match(render({onUndo:async()=>{}}), /agent-undo-button[^>]*>.*Undo/);
 assert.match(render({onUndo:async()=>{}, undoDisabled:true}), /agent-undo-button[^>]*aria-disabled="true"/);
 assert.match(render({restored:true}), /File restored/);
 assert.doesNotMatch(render({restored:true,onUndo:async()=>{}}), /agent-undo-button/);
});

test('question rail previews only user messages and jump control is hidden at the bottom', async () => {
 const {ChatMessageNavigation} = await server.ssrLoadModule('/src/components/shared/ChatMessageNavigation.tsx');
 const messages = [
  {id:'question',role:'user',content:'Question\n preview'},
  {id:'answer',role:'assistant',content:'Private answer text'},
 ];
 const render = props => renderToStaticMarkup(createElement(ChatMessageNavigation, {messages, onJump:()=>{},onBottom:()=>{},...props}));
 const atBottom = render({showJump:false,thinkingActive:true});
 assert.match(atBottom, /data-tooltip="Question preview"/);
 assert.doesNotMatch(atBottom, /Private answer text|chat-jump-latest/);
 const idle = render({showJump:true,thinkingActive:false});
 assert.match(idle, /aria-label="Jump to latest".*icon--arrow/);
 assert.doesNotMatch(idle, /chat-request-activity/);
 assert.match(render({showJump:true,thinkingActive:true}), /aria-label="Model is thinking\. Jump to latest".*chat-request-activity/);
});
