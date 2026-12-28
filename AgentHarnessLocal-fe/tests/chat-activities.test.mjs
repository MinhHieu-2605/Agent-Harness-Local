import assert from 'node:assert/strict';
import {before,after,test} from 'node:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';
let server;
const withoutSyntax = html => html.replace(/<pre[^>]*\bagent-xml-source\b[^>]*>[\s\S]*?<\/pre>/g, block => block.replace(/<\/?span(?: [^>]*)?>/g, ""));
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
 assert.match(live,/src\/file.ts/);assert.match(live,/write_file/);assert.match(live,/icon--check/);assert.match(live,/icon--close/);assert.match(live,/Waiting for your approval/);assert.doesNotMatch(live,/Receiving response…/);assert.match(live,/Approve once/);assert.match(live,/Reject/);assert.match(live,/&lt;script&gt;/);assert.doesNotMatch(live,/<script>/);assert.match(live,/agent-diff-add/);assert.match(live,/agent-diff-remove/);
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
 for(const text of ['run_command','bash','/workspace','&lt;unsafe&gt;','&lt;img','exitCode: 7','&lt;failure&gt;'])assert.ok(html.includes(text),text);assert.doesNotMatch(html,/<img|aria-label="Approve once"/);
});
test('Vietnamese activity cards keep tool output and diagnostics verbatim',async()=>{
 const {AgentActivityCard}=await server.ssrLoadModule('/src/components/shared/AgentActivityCard.tsx');
 const {UiLanguageContext}=await server.ssrLoadModule('/src/effects/useTranslation.effect.ts');
 const render=record=>renderToStaticMarkup(createElement(UiLanguageContext.Provider,{value:'vi'},
  createElement(AgentActivityCard,{activity:activity(record)})));
 const folder=render({status:'succeeded',preview:{name:'create_directory'},output:'Folder already exists.'});
 assert.match(folder,/<pre[^>]*><code>Folder already exists\.<\/code><\/pre>/);
 const failed=render({status:'error',preview:{name:'edit_file'},output:'  stdout\n\n',error:'old_string does not match any text in the file.'});
 assert.match(failed,/>Thất bại</);
 assert.match(failed,/old_string does not match any text in the file\./);
 assert.doesNotMatch(failed,/Không tìm thấy đoạn văn bản cũ/);
 assert.match(failed,/<pre[^>]*><code>  stdout\n\n<\/code><\/pre>/);
 const message='Read the current file before changing it again. Use edit_file for a targeted change.';
 const readRequired=render({status:'blocked',preview:{name:'write_file'},error:message});
 assert.match(readRequired,/data-status="error"/);
 assert.ok(readRequired.includes(message));
 const accessDenied=render({status:'blocked',preview:{name:'write_file'},error:'outside_or_protected_scope'});
 assert.match(accessDenied,/data-status="blocked"/);
 const exited=render({status:'succeeded',preview:{name:'run_command'},exitCode:7,output:'failed command\n'});
 assert.match(exited,/data-status="error"/);
 assert.match(exited,/>Thất bại</);
});
test('Code Mode activity puts the actual Python source above the status footer', async () => {
 const {AgentActivityCard} = await server.ssrLoadModule('/src/components/shared/AgentActivityCard.tsx');
 const {UiLanguageContext} = await server.ssrLoadModule('/src/effects/useTranslation.effect.ts');
 const preview = {name:'code_mode',shell:'python',command:'def report():\n    return "<done>"'};
 const html = renderToStaticMarkup(createElement(UiLanguageContext.Provider, {value:'vi'},
  createElement(AgentActivityCard, {activity:activity({status:'succeeded',preview})})));
 assert.match(html, /<code>code_mode/);
 assert.match(html, /hljs-keyword[\s\S]*<footer>[\s\S]*Thành công/);
 assert.doesNotMatch(html, /Đã lưu tệp/);
 assert.match(html, /class="hljs-keyword">def<\/span>/);
 assert.match(html, /class="hljs-keyword">return<\/span>/);
 assert.match(html, /&lt;done&gt;/);
});
test('Code Mode activity shows ordered, escaped tool steps with localized results and draft status', async () => {
 const {AgentActivityCard} = await server.ssrLoadModule('/src/components/shared/AgentActivityCard.tsx');
 const {UiLanguageContext} = await server.ssrLoadModule('/src/effects/useTranslation.effect.ts');
 const steps = [
  {sequence:5,tool:'replace_text',status:'error',path:'src/other.py'},
  {sequence:1,tool:'list_files',status:'succeeded',path:'.',count:3},
  {sequence:2,tool:'search_files',status:'succeeded',path:'src',query:'<script>find()</script>',count:0},
  {sequence:3,tool:'read_file',status:'succeeded',path:'src/<draft>.py',startLine:3,endLine:7,count:5},
  {sequence:4,tool:'write_file',status:'staged',path:'src/<draft>.py'},
 ];
 const render = (value, items) => renderToStaticMarkup(createElement(UiLanguageContext.Provider, {value},
  createElement(AgentActivityCard, {activity:activity({status:'succeeded',preview:{name:'code_mode',steps:items}})})));
 const html = render('en', steps);
 const labels = ['List files', 'Search files', 'Read file', 'Write file', 'Replace text'];
 const positions = labels.map(label => html.indexOf(label));
 assert.ok(positions.every((position, index) => position > (positions[index - 1] ?? -1)));
 for (const text of ['Tool steps', 'icon--folder', 'icon--search', 'icon--file', 'icon--edit', '3 entries', '0 matches',
  'Lines 3–7', '5 lines returned', 'Staged', 'Failed', 'src/&lt;draft&gt;.py', '&lt;script&gt;find()&lt;/script&gt;']) assert.ok(html.includes(text), text);
 assert.doesNotMatch(html, /<script>|<draft>|File saved|<button/);
 const vi = render('vi', steps);
 for (const text of [...labels, 'Các bước công cụ', 'Đã tạo bản nháp', 'Thất bại', 'Dòng 3–7']) assert.ok(vi.includes(text), text);
 assert.doesNotMatch(render('en', undefined), /Tool steps/);
});
test('ordinary search activity shows its escaped query in context', async () => {
 const {AgentActivityCard} = await server.ssrLoadModule('/src/components/shared/AgentActivityCard.tsx');
 const html = renderToStaticMarkup(createElement(AgentActivityCard, {activity:activity({
  status:'succeeded',preview:{name:'search_files',path:'src',query:'<needle>'},
 })}));
 assert.match(html, /query: &quot;&lt;needle&gt;&quot;/);
 assert.match(html, /&lt;needle&gt;/);
 assert.doesNotMatch(html, /<needle>|Tool steps/);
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

test('file actions show verbatim backend output in a visible code block before the success footer',async()=>{
 const {AgentActivityCard}=await server.ssrLoadModule('/src/components/shared/AgentActivityCard.tsx');
 for (const [name,output] of [['write_file','File written.'],['edit_file','File edited and verified.'],['delete_file','File deleted.']]) {
  const html=renderToStaticMarkup(createElement(AgentActivityCard,{activity:activity({status:'succeeded',preview:{name,path:'file.py'},output})}));
  assert.ok(html.includes(`<code>${output}</code>`));
  assert.ok(html.includes(name));
  assert.match(html, /<\/code><\/pre><footer>[\s\S]*Succeeded/);
  assert.doesNotMatch(html, /<details|File saved/);
 }
});

test('a rejected file edit shows the model source, raw error and failure footer without opening a panel', async () => {
 const {AgentActivityCard}=await server.ssrLoadModule('/src/components/shared/AgentActivityCard.tsx');
 const html=renderToStaticMarkup(createElement(AgentActivityCard,{activity:activity({
  status:'error',preview:{name:'edit_file',path:'sensor.py',requestSource:'  print("<reading>")\n'},
  error:'old_string does not match any text in the file.',
 })}));
 assert.match(html,/aria-label="Received source"><code>  print\(&quot;&lt;reading&gt;&quot;\)\n<\/code>/);
 assert.match(html,/old_string does not match[\s\S]*<footer>[\s\S]*Failed/);
 assert.doesNotMatch(html,/<details|<reading>/);
});

test('each deleted-file card keeps undo on the frame and enables it only with a backup', async () => {
 const {AgentActivityCard} = await server.ssrLoadModule('/src/components/shared/AgentActivityCard.tsx');
 const deleted = activity({status:'succeeded', preview:{name:'delete_file', path:'a.txt'}, output:'File deleted.'});
 const render = props => renderToStaticMarkup(createElement(AgentActivityCard, {activity:deleted, ...props}));
 const historical = render({});
 assert.match(historical, /File deleted\.[\s\S]*<button[^>]*class="agent-undo-button"[^>]*aria-disabled="true"[^>]*data-tooltip="The backup for this deletion is unavailable\."/);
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

test('tool names stay in English when the chat language is Vietnamese', async () => {
 const {AgentActivityCard} = await server.ssrLoadModule('/src/components/shared/AgentActivityCard.tsx');
 const {UiLanguageContext} = await server.ssrLoadModule('/src/effects/useTranslation.effect.ts');
 const html = renderToStaticMarkup(createElement(UiLanguageContext.Provider, {value:'vi'},
  createElement(AgentActivityCard, {activity:activity({status:'succeeded',preview:{name:'list_files',path:'.'},output:'package.json'})})));
 assert.match(html, /<code>list_files/);
 assert.doesNotMatch(html, /Liệt kê tệp/);
 assert.match(html, /Thành công/);
});

test('change review groups successful file edits and preserves real old and new line numbers',async()=>{
 const {collectChatChanges}=await server.ssrLoadModule('/src/core/utils/chatChanges.util.ts');
 const full='--- a/f.ts\n+++ b/f.ts\n@@ -1,4 +1,5 @@\n-same\n-old\n-keep\n-last\n+same\n+new\n+keep\n+extra\n+last\n';
 const edit=activity({id:'edit',status:'succeeded',preview:{name:'write_file',path:'f.ts',diff:full}});
 const changes=collectChatChanges([edit,{...edit,id:'denied',status:'denied'},{...edit,id:'read',preview:{...edit.preview,name:'read_file'}},{...edit,id:'again'}]);
 assert.equal(changes.length,1);
 assert.deepEqual([changes[0].added,changes[0].removed,changes[0].operations.length],[4,2,2]);
 assert.deepEqual(changes[0].operations[0].rows.map(({before,after})=>[before?.oldLine,after?.newLine]),[[1,1],[2,2],[3,3],[undefined,4],[4,5]]);
});

test('assistant shows a change summary beside non-file tool history, with a read-only comparison',async()=>{
 const {ChatMessageItem}=await server.ssrLoadModule('/src/components/shared/ChatMessageItem.tsx');
 const {ChatChangesPanel}=await server.ssrLoadModule('/src/components/shared/ChatChangesPanel.tsx');
 const edit=activity({status:'succeeded',output:'File written.'});
 const message={id:'r',role:'assistant',content:'Done',activities:[edit,activity({id:'cmd',preview:{name:'run_command',command:'npm test'},status:'succeeded'})]};
 const markup=renderToStaticMarkup(createElement(ChatMessageItem,{message,onReviewChanges:()=>{}}));
 assert.match(markup,/View changes/);
 assert.match(markup,/src\/file.ts/);
 assert.match(markup,/run_command/);
 const fileDisclosure=/<button[^>]*class="chat-change-file"[^>]*aria-expanded="false"[^>]*aria-controls="([^"]+)"/.exec(markup);
 assert.ok(fileDisclosure,'The file row expands the inline code');
 assert.ok(markup.includes(`id="${fileDisclosure[1]}"`),'The code container belongs to the same card');
 assert.doesNotMatch(markup,/File operations|chat-change-operations/);
 assert.match(markup,/<code>write_file[\s\S]*src\/file.ts/);
 const panel=renderToStaticMarkup(createElement(ChatChangesPanel,{messages:[message],selection:{messageId:'r',path:'src/file.ts'},onSelect:()=>{},onClose:()=>{}}));
 assert.match(panel,/Before/);
 assert.match(panel,/After/);
 assert.match(panel,/&lt;script&gt;/);
 assert.doesNotMatch(panel,/<script>|Approve once/);
});

test('tool history stays open after completion and exposes script sources and write paths', async () => {
 const {ChatMessageItem}=await server.ssrLoadModule('/src/components/shared/ChatMessageItem.tsx');
 const activities=[
  activity({id:'inspection',status:'succeeded',preview:{name:'code_mode',shell:'python',command:"print('one')\nprint('two')",steps:[{sequence:1,tool:'list_files',status:'succeeded',path:'.',count:2}]}}),
  activity({id:'create',status:'succeeded',output:'Folder created.',preview:{name:'create_directory',path:'src'}}),
  activity({id:'write'}),
 ];
 const live=renderToStaticMarkup(createElement(ChatMessageItem,{message:{id:'r',role:'assistant',content:'',activities},streaming:true,approvalSessionId:'s',onRespondApproval:async()=>{}}));
 assert.equal((live.match(/<details[^>]*class="agent-activity-group"/g)??[]).length,1);
 assert.match(live,/<details[^>]*class="agent-activity-group"[^>]*open/);
 assert.match(live,/Tool activity/);
 assert.match(live,/<pre[^>]*aria-label="Source code"/);
 assert.match(live,/agent-activity-command[\s\S]*Tool steps/);
 assert.match(live,/<code>create_directory[\s\S]*Folder created\./);
 assert.match(live,/write_file[\s\S]*src\/file.ts[\s\S]*Approve once/);
 const saved=renderToStaticMarkup(createElement(ChatMessageItem,{message:{id:'r',role:'assistant',content:'Done',activities:activities.map(a=>({...a,status:'succeeded'}))},onReviewChanges:()=>{}}));
 assert.match(saved,/<details class="agent-activity-group" open="">/);
 assert.match(saved,/<code>write_file[\s\S]*src\/file.ts/);
 assert.match(saved,/View changes/);
 assert.doesNotMatch(saved,/aria-label="Approve once"/);
});

test('existing folders display their result instead of a permission block', async () => {
 const {AgentActivityCard}=await server.ssrLoadModule('/src/components/shared/AgentActivityCard.tsx');
 const preview={name:'create_directory',path:'frontend/layouts'};
 const render=(fields)=>renderToStaticMarkup(createElement(AgentActivityCard,{activity:activity({...fields,preview})}));
 const existing=render({status:'succeeded',output:'Folder already exists.'});
 assert.match(existing,/Output[\s\S]*Folder already exists/);
 assert.match(existing,/agent-activity-source[^>]*><code>Folder already exists\./);
 assert.doesNotMatch(existing,/Blocked/);
 const saved=render({status:'blocked',error:'Directory target already exists'});
 assert.match(saved,/Directory target already exists[\s\S]*Failed/);
 assert.doesNotMatch(saved,/>Blocked</);
 assert.match(render({status:'blocked',error:'outside_or_protected_scope'}),/Blocked/);
});

test('a reviewed deletion exposes undo on its file row only when its backup is available',async()=>{
 const {ChatMessageItem}=await server.ssrLoadModule('/src/components/shared/ChatMessageItem.tsx');
 const deletion=activity({status:'succeeded',output:'File deleted.',preview:{name:'delete_file',path:'src/file.ts',diff:'--- before\n+++ after\n@@ -1 +0,0 @@\n-old\n'}});
 const message={id:'r',role:'assistant',content:'Done',activities:[deletion]};
 const render=(available,restored=[])=>renderToStaticMarkup(createElement(ChatMessageItem,{message,onReviewChanges:()=>{},undo:{available:new Set(available),restored:new Set(restored),restore:async()=>{}}}));
 const withBackup=render([deletion.id]);
 assert.match(withBackup,/class="chat-change-undo"[^>]*>Undo<\/button>/);
 assert.doesNotMatch(withBackup,/agent-undo-button|File operations/);
 assert.doesNotMatch(render([]),/chat-change-undo/);
 assert.match(render([],[deletion.id]),/File restored/);
});

test('copy_file approval shows the source and destination and review shows copied bytes', async()=>{
 const {AgentActivityCard}=await server.ssrLoadModule('/src/components/shared/AgentActivityCard.tsx');
 const {ChatMessageItem}=await server.ssrLoadModule('/src/components/shared/ChatMessageItem.tsx');
 const pending=activity({preview:{name:'copy_file',sourcePath:'src/source.ts',path:'src/copy.ts',diff:'--- before\n+++ after\n@@ -0,0 +1 @@\n+example\n'}});
 const approval=renderToStaticMarkup(createElement(AgentActivityCard,{activity:pending,onRespondApproval:async()=>{}}));
 assert.match(approval,/copy_file/);
 assert.match(approval,/sourcePath: &quot;src\/source\.ts&quot;/);
 assert.match(approval,/path: &quot;src\/copy\.ts&quot;/);
 assert.match(approval,/Approve once/);
 const copied={...pending,status:'succeeded',output:JSON.stringify({destination:'src/copy.ts',bytesCopied:8})};
 const settled=renderToStaticMarkup(createElement(AgentActivityCard,{activity:copied}));
 assert.match(settled,/&quot;bytesCopied&quot;:8/);
 assert.doesNotMatch(settled,/Approve once/);
 const summary=renderToStaticMarkup(createElement(ChatMessageItem,{message:{id:'r',role:'assistant',content:'Done',activities:[copied]},onReviewChanges:()=>{}}));
 assert.match(summary,/View changes/);
 assert.match(summary,/class="chat-change-file"[^>]*data-tooltip="src\/copy.ts"/);
});

test('finished tool cards stop the thinking indicator until native reasoning resumes', async () => {
 const {ChatWindow} = await server.ssrLoadModule('/src/components/shared/ChatWindow.tsx');
 const partial = {sessionId:'s',requestId:'r',sequence:1,content:'',thinking:'Earlier plan',thinkingMs:3000,modelId:'m',modelName:'Model'};
 const render = (thinkingActive, status) => renderToStaticMarkup(createElement(ChatWindow, {
  session:session(), sending:true, models:[],
  partial:{...partial,thinkingActive,activities:[activity({status})]},
 }));
 const running = render(false, 'running');
 assert.match(running, /Running tool…/);
 assert.doesNotMatch(running, /class="chat-thinking is-thinking"/);
 const waiting = render(false, 'succeeded');
 assert.match(waiting, /Waiting for model…/);
 assert.doesNotMatch(waiting, /class="chat-thinking is-thinking"/);
 assert.match(render(true, 'succeeded'), /class="chat-thinking is-thinking"/);
});

test('raw prompt documents distinguish automatic loads from catalog calls and escape XML',async()=>{
 const {ChatMessageItem}=await server.ssrLoadModule('/src/components/shared/ChatMessageItem.tsx');
 const message={role:'assistant',id:'r',content:'',promptDocuments:[{path:'query-analysis.md',output:'<system_prompt>\n  raw & text\n</system_prompt>'}],
  activities:[activity({status:'succeeded',preview:{name:'tool_catalog',path:'web/tools/web-fetch.md',query:'{"level":3}'},output:'<tool_guide>\n<script>unsafe</script>\n</tool_guide>'})]};
 for(const streaming of [true,false]){
  const html=renderToStaticMarkup(createElement(ChatMessageItem,{message,streaming}));
  assert.match(html,/Apex[^<]*<\/span>.*query-analysis\.md/s);
  assert.match(html,/Model[^<]*<\/span>.*tool_catalog.*web\/tools\/web-fetch\.md/s);
  assert.ok(withoutSyntax(html).includes('&lt;system_prompt&gt;\n  raw &amp; text\n&lt;/system_prompt&gt;'));
  assert.ok(withoutSyntax(html).includes('&lt;script&gt;unsafe&lt;/script&gt;\n&lt;/tool_guide&gt;'));
  assert.match(html, /class="hljs-name">system_prompt<\/span>/);
  assert.doesNotMatch(html,/<script>/);
  assert.equal((html.match(/<details class="agent-prompt-document"/g)??[]).length,2);
 }
});

test('chat keeps the exact XML across save and restore without synthesizing missing guides',async()=>{
 const {serializeSession,deserializeSession}=await server.ssrLoadModule('/src/core/services/sessionPersistence.service.ts');
 const {ChatMessageItem}=await server.ssrLoadModule('/src/components/shared/ChatMessageItem.tsx');
 const f=await fixture();
 const documents=[{path:'query-analysis.md',output:'<system_prompt>\n A\n</system_prompt>'},{path:'modes/standard-mode.md',output:'<mode id="standard">\n B\n</mode>'}];
 f.complete({content:'ok',modelId:'m',modelName:'Model',promptDocuments:documents,activities:[]});
 await f.pending;
 const message=deserializeSession(await serializeSession(f.get())).messages.at(-1);
 assert.deepEqual(message.promptDocuments,documents);
 const html=renderToStaticMarkup(createElement(ChatMessageItem,{message}));
 assert.doesNotMatch(html,/tool_catalog|Model called/);
 assert.ok(html.includes('modes/standard-mode.md'));
});

test('Vietnamese labels leave raw XML intact and show Standard Mode after the actual fallback',async()=>{
 const {ChatMessageItem}=await server.ssrLoadModule('/src/components/shared/ChatMessageItem.tsx');
 const {UiLanguageContext}=await server.ssrLoadModule('/src/effects/useTranslation.effect.ts');
 const promptDocuments=['query-analysis.md','modes/code-mode.md','modes/standard-mode.md'].map(path=>({path,output:'<mode>Tool activity</mode>'}));
 const message={role:'assistant',id:'r',content:'',promptDocuments,activities:[
  activity({id:'first',status:'succeeded',preview:{name:'tool_catalog',path:'code/tools/code-mode.md',query:'{"level":3}'},output:'<tool_guide>Task goal</tool_guide>'}),
  activity({id:'next',status:'succeeded',preview:{name:'code_mode_fallback'},output:'fallback'}),
 ]};
 const html=renderToStaticMarkup(createElement(UiLanguageContext.Provider,{value:'vi'},createElement(ChatMessageItem,{message})));
 assert.match(html,/Apex tự nạp.*modes\/code-mode.md.*Model gọi.*tool_catalog.*code_mode_fallback.*modes\/standard-mode.md/s);
 assert.ok(withoutSyntax(html).includes('&lt;mode&gt;Tool activity&lt;/mode&gt;'));
 assert.ok(withoutSyntax(html).includes('&lt;tool_guide&gt;Task goal&lt;/tool_guide&gt;'));
});

test('environment lookup logs raw JSON from the model and Apex without a fake document path',async()=>{
 const {ChatMessageItem}=await server.ssrLoadModule('/src/components/shared/ChatMessageItem.tsx');
 const query='{"action":"get_environment"}',output='{"approval_mode":"ask","mode":"code","project_selected":false}';
 const message={role:'assistant',id:'r',content:'',promptDocuments:[{path:'query-analysis.md',output:'<system_prompt/>'}],
  activities:[activity({status:'succeeded',preview:{name:'tool_catalog',query},output})]};
 const html=renderToStaticMarkup(createElement(ChatMessageItem,{message}));
 assert.equal((html.match(/<details class="agent-prompt-document"/g)??[]).length,2);
 assert.match(html,/<summary>[^]*?<span>Model called<\/span><code>tool_catalog<\/code><code>succeeded<\/code><\/summary>/);
 assert.match(html,/Model called.*tool_catalog.*get_environment/s);
 assert.ok(html.includes(query.replaceAll('"','&quot;')));
 assert.ok(html.includes(output.replaceAll('"','&quot;')));
 assert.doesNotMatch(html,/standard-mode.md|code-mode.md|\\&quot;/);
});

test('model diagnostics display escaped raw response and parser details outside the tool count',async()=>{
 const {ChatMessageItem}=await server.ssrLoadModule('/src/components/shared/ChatMessageItem.tsx');
 const message={role:'assistant',id:'r',content:'',activities:[activity({status:'error',preview:{name:'model_diagnostic',query:'{"finish_reason":"length","parser_error":"invalid_response","retrying":true}'},output:'data: <script>unsafe</script>\n'})]};
 const html=renderToStaticMarkup(createElement(ChatMessageItem,{message}));
 assert.match(html,/Model response.*finish_reason.*parser_error.*data: &lt;script&gt;/s);
 assert.doesNotMatch(html,/<script>|agent-activity-group/);
});

test('model HTTP errors show real status in chat and connection tests',async()=>{
 const {ModelDiagnostic}=await server.ssrLoadModule('/src/components/shared/ModelDiagnostic.tsx');
 const {chatApiError}=await server.ssrLoadModule('/src/core/utils/chatApi.util.ts');
 const {modelProbeError}=await server.ssrLoadModule('/src/core/utils/models.util.ts');
 const {translate}=await server.ssrLoadModule('/src/core/utils/translate.util.ts');
 for(const [status,code] of [[402,'payment_required'],[503,'service_unavailable'],[599,'http'],[200,'invalid_response']]){
  const query=JSON.stringify({http_status:status,error:status===200?code:'http'});
  const html=renderToStaticMarkup(createElement(ModelDiagnostic,{activity:activity({preview:{name:'model_diagnostic',query}})}));
  assert.ok(html.includes('HTTP '+status+' · '+code));
  if(status===200) continue;
  for(const display of [chatApiError,modelProbeError]){
   const text=display({status,code,message:'untrusted'});
   assert.ok(text.startsWith('HTTP '+status));
   assert.ok(!text.includes('untrusted'));
   if(status!==599) assert.notEqual(translate(text,'vi'),text);
  }
 }
});

test('tool activity precedes the answer in streaming and saved messages',async()=>{
 const {ChatMessageItem}=await server.ssrLoadModule('/src/components/shared/ChatMessageItem.tsx');
 const promptDocuments=[{path:'query-analysis.md',output:'<system_prompt/>'}];
 const activities=[activity({status:'succeeded',preview:{name:'web_search',query:'lookup'},output:'result'})];
 for(const streaming of [true,false]){
  for(const logs of [{promptDocuments},{activities},{promptDocuments,activities}]){
   const message={role:'assistant',id:'r',content:'Assistant answer',...logs};
   const html=renderToStaticMarkup(createElement(ChatMessageItem,{message,streaming,onCopy:async()=>{}}));
   const answer=html.indexOf('Assistant answer');
   for(const label of [logs.promptDocuments&&'query-analysis.md',logs.activities&&'web_search'].filter(Boolean)){
    assert.ok(html.indexOf(label)>=0 && html.indexOf(label)<answer,label);
   }
   assert.ok(html.indexOf('chat-message-footer')>answer);
  }
 }
});

test('model diagnostics keep the attempt and status in separate header groups', async () => {
 const {ModelDiagnostic}=await server.ssrLoadModule('/src/components/shared/ModelDiagnostic.tsx');
 const query=JSON.stringify({http_status:200,error:'invalid_response',retry_count:0,retry_limit:3,retrying:true});
 const html=renderToStaticMarkup(createElement(ModelDiagnostic,{activity:activity({preview:{name:'model_diagnostic',query}})}));
 assert.match(html, /class="model-diagnostic-identity".*Model response.*Initial response.*class="model-diagnostic-status".*HTTP 200 · invalid_response.*Automatic retry/);
 assert.doesNotMatch(html, /class="ui-field-error"/);
});

test('raw model response has a separate collapsible frame and preserves both ends of a long stream',async()=>{
 const {ModelDiagnostic}=await server.ssrLoadModule('/src/components/shared/ModelDiagnostic.tsx');
 const output='begin <think>fixture</think>\n'+'ế'.repeat(40000)+'\nend';
 const html=renderToStaticMarkup(createElement(ModelDiagnostic,{activity:activity({preview:{name:'model_diagnostic',query:'{}'},output})}));
 assert.ok(/<\/details><details class="agent-prompt-document ui-result-branch model-raw-response"[^>]*><summary>.*Raw response.*<\/summary><pre/s.test(html));
 assert.ok(html.includes(output.replaceAll('<','&lt;').replaceAll('>','&gt;')));
});

test('tool rows distinguish search, file reads, commands and the root system prompt',async()=>{
 const {AgentActivityCard}=await server.ssrLoadModule('/src/components/shared/AgentActivityCard.tsx');
 const {PromptDocumentRow}=await server.ssrLoadModule('/src/components/shared/PromptDocumentRow.tsx');
 for(const [name,icon] of [['web_search','search'],['search_files','search'],['read_file','file'],['run_command','terminal']]){
  const html=renderToStaticMarkup(createElement(AgentActivityCard,{activity:activity({preview:{name}})}));
  assert.ok(html.includes('icon--'+icon),name);
  assert.ok(html.includes('<code>'+name));
 }
 const root=renderToStaticMarkup(createElement(PromptDocumentRow,{document:{path:'query-analysis.md',output:'test'}}));
 assert.match(root,/icon--notebook.*query-analysis\.md/s);
});

test('Colab shows tool error, failed fields, exact retry feedback and raw call separately',async()=>{
 const {ModelDiagnostic}=await server.ssrLoadModule('/src/components/shared/ModelDiagnostic.tsx');
 const query=JSON.stringify({error:'invalid_tool_arguments',tool_error:{code:'INVALID_TOOL_ARGUMENTS',tool:'web_search',issues:[{field:'limit',expected:'unexpected field'}]},retry_feedback:'Read the guide before retrying.'});
 const html=renderToStaticMarkup(createElement(ModelDiagnostic,{activity:activity({preview:{name:'model_diagnostic',query},output:'<tool_call>fixture</tool_call>'})}));
 assert.match(html,/<summary class="model-diagnostic-summary">.*INVALID_TOOL_ARGUMENTS · web_search · limit<\/code>.*?<\/summary>/s);
 assert.match(html,/Read the guide before retrying\..*Raw response.*&lt;tool_call&gt;fixture&lt;\/tool_call&gt;/s);
});

test('raw recovery logs distinguish each retry, accepted responses and repeated calls',async()=>{
 const {ModelDiagnostic}=await server.ssrLoadModule('/src/components/shared/ModelDiagnostic.tsx');
 for(const [outcome,label] of [['repeated_call','Repeated call'],['retry_limit','Retry limit reached'],['accepted','Response accepted']]){
  const query=JSON.stringify({retry_count:2,retry_limit:3,stop_reason:outcome});
  const html=renderToStaticMarkup(createElement(ModelDiagnostic,{activity:activity({preview:{name:'model_diagnostic',query},output:'<tool_call>fixture</tool_call>'})}));
  assert.ok(html.includes('Retry 2/3') && html.includes(label) && html.includes('&lt;tool_call&gt;fixture&lt;/tool_call&gt;'));
 }
});

test('blocked search shows DuckDuckGo status, manual link and earlier sources guidance', async()=>{
 const {AgentActivityResult}=await server.ssrLoadModule('/src/components/shared/AgentActivityResult.tsx');
 const html=renderToStaticMarkup(createElement(AgentActivityResult,{activity:activity({
  status:'error',preview:{name:'web_search',query:'Hanoi'},output:'Open search in browser\nhttps://duckduckgo.com/?q=Hanoi',
  error:'403 SEARCH_BLOCKED · DuckDuckGo HTTP 202 · Search requires manual verification.'
 })}));
 assert.match(html,/DuckDuckGo HTTP 202/);
 assert.match(html,/duckduckgo.com/);
 assert.match(html,/earlier results/);
});

test('web_api and web_browser expose their source and escaped response in the activity log',async()=>{
 const {AgentActivityResult}=await server.ssrLoadModule('/src/components/shared/AgentActivityResult.tsx');
 for(const name of ['web_api','web_browser']){
  const html=renderToStaticMarkup(createElement(AgentActivityResult,{activity:activity({
   status:'succeeded',preview:{name,query:'https://example.org/data'},output:'Source\nhttps://example.org/data\n\n{"amount":"19.20","title":"<script>"}'
  })}));
  assert.match(html,/href="https:\/\/example.org\/data"/);
  assert.match(html,/19\.20/);
  assert.match(html,/&lt;script&gt;/);
 }
});

test('web_fetch shows saved page text as plain text and identifies older logs',async()=>{
 const {AgentActivityResult}=await server.ssrLoadModule('/src/components/shared/AgentActivityResult.tsx');
 const {UiLanguageContext}=await server.ssrLoadModule('/src/effects/useTranslation.effect.ts');
 const render=(preview, status='succeeded')=>renderToStaticMarkup(createElement(UiLanguageContext.Provider,{value:'vi'},
  createElement(AgentActivityResult,{activity:activity({status,preview:{name:'web_fetch',...preview},
   output:'Report\nhttps://example.org/report\n\nRelated article\nhttps://example.org/related'})})));
 const html=render({webExcerpt:{text:'19.20 EUR\n<img src=x onerror=alert(1)>',truncated:true}});
 assert.match(html,/href="https:\/\/example.org\/report"/);
 assert.match(html,/href="https:\/\/example.org\/related"/);
 assert.match(html,/<section class="agent-web-log-block" aria-label="Nội dung đã trích xuất">.*icon--file /s);
 assert.doesNotMatch(html,/<details|<summary/);
 assert.doesNotMatch(html,/Nội dung trích xuất chỉ gồm một phần của trang/);
 assert.match(html,/19\.20 EUR\n&lt;img src=x onerror=alert\(1\)&gt;/);
 assert.doesNotMatch(html,/<img/);
 const older=render({});
 assert.match(older,/Nhật ký này chưa lưu nội dung trang/);
 assert.doesNotMatch(older,/aria-label="Nội dung đã trích xuất"/);
 assert.doesNotMatch(render({webExcerpt:{text:'unexpected data',truncated:false}},'error'),/unexpected data|chưa lưu nội dung/);
});

test('web activity shows recorded input, HTTP body and model result as safe raw text',async()=>{
 const {AgentActivityResult}=await server.ssrLoadModule('/src/components/shared/AgentActivityResult.tsx');
 const html=renderToStaticMarkup(createElement(AgentActivityResult,{activity:activity({
  status:'error',preview:{name:'web_api',webTrace:{
   input:{text:'{"url":"https://example.org/feed"}',truncated:false},
   responses:[{url:'https://example.org/feed',status:200,contentType:'application/rss+xml',
    body:{text:'<rss><title>Source</title></rss>',truncated:true}}],
   result:{text:'{"status":"error","code":"INVALID_API_DATA"}',truncated:false},
  }},error:'422 INVALID_API_DATA · Unrecognized feed',
 })}));
 assert.match(html,/Tool input.*https:\/\/example.org\/feed/s);
 assert.match(html,/HTTP response.*application\/rss\+xml/s);
 assert.doesNotMatch(html,/Log text was truncated/);
 for (const [label, icon] of [['Tool input','terminal'],['HTTP response 1','http-response'],['Response body','response-body'],['Tool result for model','tool-output']]) {
  const block=html.split('aria-label="'+label+'"')[1]?.split('</section>')[0];
  assert.ok(block?.includes('icon--'+icon+' '),label);
 }
 assert.match(html,/&lt;rss&gt;&lt;title&gt;Source&lt;\/title&gt;/);
 assert.match(html,/Tool result for model.*INVALID_API_DATA/s);
 assert.match(html,/<section class="agent-web-log-block" aria-label="Response body">.*<\/section><\/div><section class="agent-web-log-block" aria-label="Tool result for model">/s);
 assert.equal((html.match(/class="agent-web-log-block"/g) ?? []).length,4);
 assert.doesNotMatch(html,/<rss|<details/);
});

test('routing operations show their actual name and raw response in chat',async()=>{
 const {ChatMessageItem}=await server.ssrLoadModule('/src/components/shared/ChatMessageItem.tsx');
 for(const name of ['get_environment','read_mode','read_tool_catalog','read_skill','read_tool_guide']){
  const message={role:'assistant',id:'r',content:'',promptDocuments:[{path:'query-analysis.md',output:'<system_prompt/>'}],
   activities:[activity({status:'succeeded',preview:{name,query:'{}'},output:'{"status":"success"}'})]};
  const html=renderToStaticMarkup(createElement(ChatMessageItem,{message}));
  assert.ok(html.includes('<code>'+name+'</code>'));
  assert.ok(html.includes('{&quot;status&quot;:&quot;success&quot;}'));
  assert.doesNotMatch(html,/<code>tool_catalog<\/code>/);
 }
});

test('prompt tool logs use the XML tag theme and preserve the original JSON', async () => {
 const {ChatMessageItem} = await server.ssrLoadModule('/src/components/shared/ChatMessageItem.tsx');
 const output = JSON.stringify({
  document:{path:'query-analysis.md', content:'<query_analysis>\n  <reference term="scope" />\n</query_analysis>'},
  researchGuide:{content:'<web_research>Read a source & cite it</web_research>'},
  status:'succeeded',
 });
 const escaped = output.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
 const render = name => renderToStaticMarkup(createElement(ChatMessageItem, {message:{
  role:'assistant', id:'r', content:'', modelSteps:[{activityStart:0}],
  activities:[activity({status:'succeeded', preview:{name, query:'{"item":"analysis"}'}, output})],
 }}));
 for (const name of ['read_prompt_document', 'read_tool_catalog', 'read_tool_guide', 'read_skill']) {
  const html = render(name);
  assert.match(html, /agent-xml-source.*hljs-name">query_analysis<.*hljs-name">reference<.*hljs-name">web_research</s);
  assert.ok(withoutSyntax(html).includes('<code>' + escaped + '</code>'));
 }
 const unrelated = render('read_file');
 assert.doesNotMatch(unrelated, /agent-xml-source/);
 assert.ok(unrelated.includes('<code>' + escaped + '</code>'));
});

test('runtime and prompt stay separate from model read_mode in live and saved chat',async()=>{
 const {ChatMessageItem}=await server.ssrLoadModule('/src/components/shared/ChatMessageItem.tsx');
 const raw='<runtime_environment>\n  <mode>code</mode>\n  <project_name>A&amp;B</project_name>\n</runtime_environment>';
 const message={role:'assistant',id:'r',content:'',promptDocuments:[
  {path:'query-analysis.md',output:'<system_prompt>raw</system_prompt>'},
  {path:'runtime_environment',output:raw}],
  activities:[activity({status:'succeeded',preview:{name:'read_mode',path:'modes/code-mode.md',query:'{"mode":"code"}'},output:'{"status":"success"}'})]};
 for(const streaming of [true,false]){
  const html=renderToStaticMarkup(createElement(ChatMessageItem,{message,streaming}));
  assert.equal((html.match(/<details class="agent-prompt-document"/g)??[]).length,3);
  assert.match(html,/Apex[^<]*<\/span>.*query-analysis\.md.*icon--settings.*Apex[^<]*<\/span>.*runtime_environment.*Model[^<]*<\/span>.*read_mode/s);
  assert.ok(withoutSyntax(html).includes(raw.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')));
 }
});


test('prompt snapshots use the fallback activity ID and keep lookup results visible', async () => {
 const {ChatMessageItem} = await server.ssrLoadModule('/src/components/shared/ChatMessageItem.tsx');
 const message = {
  id:'r', role:'assistant', content:'',
  promptDocuments:[
   {id:'root',path:'system-root.md',output:'<system_prompt/>'},
   {id:'approval',path:'modes/approval/ask.md',output:'<document/>',status:'error',code:'UNKNOWN_DOCUMENT'},
   {id:'switch:environment',activityId:'switch',path:'runtime_environment',output:'<mode>standard</mode>'},
   {id:'switch:mode',activityId:'switch',path:'modes/standard-mode.md',output:'<document/>',status:'ok'},
  ],
  activities:[
   activity({id:'check',status:'succeeded',preview:{name:'check_environment',query:'{}'},output:'{"loaded":[{"item":"approval","ok":false}]}'}),
   activity({id:'switch',status:'succeeded',preview:{name:'code_mode_fallback'},output:'Fallback applied'}),
   activity({id:'catalog',status:'already_read',preview:{name:'read_tool_catalog',query:'{"branch":"code"}'},output:'{"status":"already_read"}'}),
  ],
 };
 const html = renderToStaticMarkup(createElement(ChatMessageItem,{message}));
 assert.match(html,/system-root\.md.*UNKNOWN_DOCUMENT.*check_environment.*Fallback applied.*runtime_environment.*standard-mode\.md.*read_tool_catalog.*already_read/s);
});

test('Web progress follows one interrupted question and checks exact Markdown destinations', async () => {
 const {ChatWindow} = await server.ssrLoadModule('/src/components/shared/ChatWindow.tsx');
 const {UiLanguageContext} = await server.ssrLoadModule('/src/effects/useTranslation.effect.ts');
 const url='https://example.org/guide?id=7';
 const webSource={url,title:'Example <script>'};
 const found=activity({status:'succeeded',preview:{name:'web_search',query:'Guide',webSource}});
 const read=activity({id:'read',requestId:'next',status:'succeeded',preview:{name:'web_fetch',query:url,webSource}});
 const user={role:'user',id:'user',content:'Look it up'};
 const paused={role:'assistant',id:'paused',content:'',interrupted:true,activities:[found]};
 const finished={role:'assistant',id:'done',content:'[Guide]('+url+')',activities:[read]};
 const render=(messages,partial)=>renderToStaticMarkup(createElement(UiLanguageContext.Provider,{value:'vi'},
  createElement(ChatWindow,{session:{...session(),draft:'',messages},models:[],partial,sending:!!partial,onContinue:()=>{}})));
 const raw=(html)=>JSON.parse(html.match(/<pre class="agent-activity-source web-progress-json"[^>]*><code>([\s\S]*?)<\/code><\/pre>/)[1]
  .replaceAll('&quot;','"').replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&'));
 const saved=render([user,paused]);
 assert.match(saved,/data-web-stage="found"/);
 assert.match(saved,/chat-continue-button/);
 assert.equal(raw(saved).status,'paused');
 assert.equal(raw(saved).nextStep,'read');
 assert.equal(raw(render([user,{...paused,interrupted:false}])).nextStep,undefined);
 assert.doesNotMatch(saved,/<script>/);
 const waitingToRead=render([user],{sessionId:'s',requestId:'r',sequence:1,activities:[found],content:''});
 assert.equal(raw(waitingToRead).nextStep,'read');
 const preparingAnswer=render([user,paused],{sessionId:'s',requestId:'next',sequence:2,activities:[read],content:''});
 assert.equal(raw(preparingAnswer).nextStep,'cite');
 const live=render([user,paused],{sessionId:'s',requestId:'next',sequence:1,activities:[{...read,status:'running'}],content:''});
 assert.match(live,/data-web-stage="reading"/);
 assert.equal(raw(live).steps.read,'running');
 const html=render([user,paused,finished]);
 assert.equal(html.match(/class="web-progress"/g).length,1);
 for (const view of [saved,live,html]) {
  const header=view.match(/<details class="web-progress"[^>]*><summary>(.*?)<\/summary>/s)?.[1]??'';
  assert.match(header,/icon--language.*<circle.*Tra cứu web/s);
  assert.doesNotMatch(header,/icon--web-layout/);
 }
 assert.match(html,/data-web-stage="cited"/);
 assert.deepEqual(raw(html),{status:'cited',goal:'Look it up',query:'Guide',steps:{search:'succeeded',read:'succeeded',cite:'succeeded'},source:webSource});
 assert.doesNotMatch(html,/<ol class="web-progress-steps"|<footer class="web-progress-source"/);
 for(const content of ['[Guide]('+url+'0)','`'+url+'`','[Guide]('+url+'/other)','[Guide]('+url+'#other)']){
  const mismatch=render([user,paused,{...finished,content}]);
  assert.match(mismatch,/data-web-stage="read"/);
  assert.doesNotMatch(mismatch,/data-web-stage="cited"/);
 }
 const otherRead={...read,id:'other-read',preview:{...read.preview,webSource:{url:'https://example.org/second',title:'Second'}}};
 assert.match(render([user,paused,{...finished,activities:[read,otherRead]}]),/data-web-stage="cited"/);
 assert.doesNotMatch(render([user,paused,{...finished,content:finished.content+' [other](https://example.org/other)'}]),/data-web-stage="cited"/);
 const next=render([user,paused,{...user,id:'user2'},{...finished,activities:[]}]);
 assert.doesNotMatch(next,/data-web-stage="cited"/);
 const failed=render([user,paused,{...finished,activities:[{...read,status:'error'}]}]);
 assert.match(failed,/data-web-stage="failed"/);
 assert.doesNotMatch(failed,/data-web-stage="cited"/);
});

test('only Continue sends the last interrupted message ID to the web checkpoint lookup', async()=>{
 const {ChatCoordinator}=await server.ssrLoadModule('/src/core/services/chatCoordinator.service.ts');
 const calls=[];
 const start={...session(),draft:'',messages:[{role:'user',id:'q',content:'Research'}, {role:'assistant',id:'stopped',content:'',interrupted:true,activities:[activity()]}]};
 for(const action of ['resume','retry','send']){
  let current={...start,draft:action==='send'?'A new question':''};
  const controller=new ChatCoordinator({begin:async()=>{},generate:async(...args)=>{calls.push(args);return {content:'answer',modelId:'m',modelName:'Qwen'};},release:async()=>{}},
   {get:()=>current,model:()=>({id:'m'}),flush:async()=>{},commit:async value=>{current=value;}});
  assert.equal(await (action==='resume'?controller.resume('s'):controller.send('s',action==='retry')),true);
 }
 assert.deepEqual(calls.map(call=>call[3]),['stopped',undefined,undefined]);
});

test('Web task cards use the user request and observed steps, including before search and after reading',async()=>{
 const {ChatWindow}=await server.ssrLoadModule('/src/components/shared/ChatWindow.tsx');
 const {webProgressByMessage}=await server.ssrLoadModule('/src/core/utils/webProgress.util.ts');
 const user={role:'user',id:'user',content:'Check the guide'};
 const catalog=activity({status:'succeeded',preview:{name:'read_tool_catalog',path:'tools/web-tool-index.md'}});
 const plan={id:'plan',role:'assistant',content:'',thinking:'fixture-marker',interrupted:true,activities:[catalog]};
 const url='https://example.org/report';
 const read=activity({id:'read',status:'succeeded',preview:{name:'web_fetch',query:url,webSource:{url,title:'Report'}}});
 const paused={id:'read-message',role:'assistant',content:'',interrupted:true,activities:[read]};
 const render=messages=>renderToStaticMarkup(createElement(ChatWindow,{session:{...session(),messages},models:[],onContinue:()=>{}}));
 const legacy={...catalog,preview:{...catalog.preview,path:'web/web-tool-index.md'}};
 assert.match(render([user,{...plan,activities:[legacy]}]),/data-web-stage="planning"/);
 const planned=render([user,plan]);
 assert.match(planned,/data-web-stage="planning"/);
 assert.match(planned,/&quot;nextStep&quot;: &quot;search&quot;/);
 assert.doesNotMatch(planned,/Source found/);
 const html=render([user,plan,paused]);
 assert.match(html,/&quot;nextStep&quot;: &quot;cite&quot;/);
 assert.match(html,/&quot;goal&quot;: &quot;Check the guide&quot;/);
 assert.equal(html.match(/class="web-progress"/g).length,1);
 const cards=webProgressByMessage([user,plan,paused]);
 assert.doesNotMatch(JSON.stringify([...cards.values()]),/fixture-marker/);
 const next=webProgressByMessage([user,plan,paused,{...user,id:'other',content:'New task'},{...plan,id:'new-plan'}]);
 assert.equal(next.get('new-plan').goal,'New task');
 assert.equal(next.get('new-plan').steps.length,1);
});

test('Web Continue respects the session switch and model capability on each separate attempt',async()=>{
 const {ChatCoordinator}=await server.ssrLoadModule('/src/core/services/chatCoordinator.service.ts');
 const found=activity({status:'succeeded',preview:{name:'web_search',query:'Rust'}});
 const read=activity({status:'succeeded',preview:{name:'web_fetch',query:'https://example.org/' }});
 const user={role:'user',id:'u',content:'Research'};
 const paused={role:'assistant',id:'p',interrupted:true,content:'',activities:[found]};
 const flags=[];
 for(const [thinking,supported,tail] of [[true,true,[]],[true,true,[{...paused,id:'p2',activities:[read]}]],[false,true,[]],[true,false,[]],[true,true,[{...user,id:'u2'}]]]){
  let current={...session(),thinking,messages:[user,paused,...tail]};
  const controller=new ChatCoordinator({
   begin:async r=>{flags.push(r.thinking);},generate:async()=>({content:'Done',modelId:'m',modelName:'Qwen'}),release:async()=>{},
  },{get:()=>current,model:()=>({id:'m',thinking:supported}),flush:async()=>{},commit:async v=>{current=v;}});
  assert.equal(await controller.resume('s'),true);
 }
 assert.deepEqual(flags,[true,true,false,false,false]);
});

test('chat shows the current retry step and count, then clears it on success or cancellation', async () => {
 const {ChatWindow} = await server.ssrLoadModule('/src/components/shared/ChatWindow.tsx');
 const {UiLanguageContext} = await server.ssrLoadModule('/src/effects/useTranslation.effect.ts');
 const diagnostic = (fields, status='error') => activity({status, preview: {
  name:'model_diagnostic', query: JSON.stringify({error:'invalid_response',retry_count:0,retry_limit:3,retrying:true,retry_step:'web_fetch_guide',...fields})
 }});
 const render = (events, pending=true, errorCode) => {
  const messages = [{id:'u',role:'user',content:'Find a report'}];
  const partial = {sessionId:'s',requestId:'r',sequence:1,content:'',thinking:'',activities:events};
  if (!pending) messages.push({...partial,id:'a',role:'assistant',interrupted:true});
  return renderToStaticMarkup(createElement(UiLanguageContext.Provider,{value:'vi'}, createElement(ChatWindow,{
   session:{...session(),draft:'',messages},models:[],sending:pending,partial:pending ? partial : undefined,
   requestErrorCode:errorCode,requestError:errorCode && 'Original error',
  })));
 };
 const start = diagnostic({});
 assert.match(render([start]), /data-retry-count="1">Đang thử lại 1\/3 · Mở hướng dẫn đọc trang/);
 assert.match(render([diagnostic({retry_count:1,retry_step:'web_fetch'})]), /Đang thử lại 2\/3 · Đọc trang đã lưu/);
 assert.match(render([diagnostic({retry_count:2,retry_step:'web_cite'})]), /Đang thử lại 3\/3 · Đối chiếu nội dung và dẫn nguồn/);
 const exhausted = diagnostic({retrying:false,retry_count:3,stop_reason:'retry_limit'});
 assert.match(render([exhausted],false,'invalid_response'), /Đã thử lại 3\/3 lần<\/span> · Original error/);
 assert.doesNotMatch(render([exhausted],false,'cancelled'), /data-retry-count/);
 assert.doesNotMatch(render([start,diagnostic({retrying:false,retry_count:1,stop_reason:'accepted'},'succeeded')]), /data-retry-count/);
 assert.doesNotMatch(render([activity({status:'error',preview:{name:'model_diagnostic',query:'broken'}})]), /data-retry-count/);
 assert.doesNotMatch(render([diagnostic({retry_count:-1})]), /data-retry-count/);
 const repeated = diagnostic({retrying:false,retry_count:1,stop_reason:'repeated_call'});
 assert.match(render([repeated],false,'invalid_response'), /data-retry-count="1">[^<]*1\/3/);
});

test('model steps keep their own thinking, tool batches, silent calls and last answer', async () => {
 const {ChatWindow} = await server.ssrLoadModule('/src/components/shared/ChatWindow.tsx');
 const {UiLanguageContext} = await server.ssrLoadModule('/src/effects/useTranslation.effect.ts');
 const modelSteps = [
  {activityStart:0,thinking:'marker-a',thinkingMs:1400},
  {activityStart:2},
  {activityStart:3,thinking:'marker-b',thinkingMs:3900},
  {activityStart:3,thinking:'marker-c',thinkingMs:5000},
 ];
 const activities=['first.ts','second.ts','third.ts'].map((path,i)=>activity({
  id:String(i),status:'succeeded',preview:{name:'read_file',path}
 }));
 const partial={sessionId:'s',requestId:'r',sequence:9,modelId:'m',modelName:'Model',
  content:'',thinking:'obsolete-aggregate',thinkingActive:true,modelSteps,activities,
  promptDocuments:[{id:'root',path:'system-root.md',output:'initial'}]};
 for(const live of [true,false]){
  const messages=live?[]:[{...partial,id:'m',role:'assistant',content:'final-marker'}];
  const html=renderToStaticMarkup(createElement(UiLanguageContext.Provider,{value:'vi'},
    createElement(ChatWindow,{session:{...session(),messages},models:[],sending:live,partial:live?partial:undefined})));
  const parts=html.split(/data-model-step="\d+"/);
  assert.equal(parts.length,5);
  assert.match(parts[0],/system-root\.md/);
  assert.match(parts[1],/Suy nghĩ.*1 s.*marker-a.*first\.ts.*second\.ts/s);
  assert.doesNotMatch(parts[1],/third\.ts/);
  assert.match(parts[2],/third\.ts/);
  assert.doesNotMatch(parts[2],/chat-thinking/);
  assert.match(parts[3],/Suy nghĩ.*3 s.*marker-b/s);
  assert.match(parts[4],/suy nghĩ.*5 s.*marker-c/is);
  assert.doesNotMatch(html, />Bước \d+\s*</);
  assert.equal((html.match(/class="chat-thinking(?: is-thinking)?"/g)||[]).length,3);
  assert.equal((html.match(/class="chat-thinking is-thinking"/g)||[]).length,live?1:0);
  assert.doesNotMatch(html,/obsolete-aggregate/);
  if(!live)assert.match(parts[4],/marker-c.*final-marker/s);
 }
});

test('coordinator preserves step boundaries on completion and on interruption',async()=>{
 const modelSteps=[{activityStart:0,thinking:'first'},{activityStart:1,thinking:'second'}];
 for(const cancel of [false,true]){
  const f=await fixture();
  const reply={...f.partial(),modelSteps,sequence:5};
  if(cancel){
   f.api.cancel=async()=>reply;
   await f.controller.cancel('s');
  }
  f.complete(reply);
  await f.pending;
  const message=f.get().messages.at(-1);
  assert.deepEqual(message.modelSteps, modelSteps);
  assert.equal(message.interrupted, cancel);
 }
});

test('step frames start closed and preserve recorded text, markup, JSON tokens and errors',async()=>{
 const {ChatMessageItem}=await server.ssrLoadModule('/src/components/shared/ChatMessageItem.tsx');
 const thinking='\n  **verbatim**\t[raw](https://example.org)\n<script>x</script>\n  ';
 const input='{ "n" : 9007199254740993, "n": 1.00 }';
 const result='\n{"exact":1e+04, "z":-0}\t';
 const body='\n<rss>\tA & B</rss>  ';
 const error='502 SEARCH_BLOCKED · No repeat request. Original text.';
 const message={id:'r',role:'assistant',content:'**answer**',modelSteps:[{activityStart:0,thinking}],
  activities:[activity({status:'error',preview:{name:'web_fetch',query:'  abc\tdef  ',executionInput:{query:'duplicate-journal-input'},
   executionAction:{result:'duplicate-journal-action'},finishedAt:1798360976997,webTrace:{
   input:{text:input,truncated:false},responses:[{url:'https://example.org',status:502,body:{text:body,truncated:false}}],
   result:{text:result,truncated:false}}},output:'  title\nhttps://example.org\n',error})]};
 const html=renderToStaticMarkup(createElement(ChatMessageItem,{message}));
 const plain=html.replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&').replaceAll('&quot;','"');
 for(const value of [thinking,input,result,body,error,'  abc\tdef  ',message.activities[0].output]){
  assert.ok(plain.includes('<code>'+value+'</code>'),'Missing verbatim field: '+value);
 }
 assert.doesNotMatch(html,/<script>|<strong>verbatim|<details[^>]+ open/);
 assert.doesNotMatch(html,/executionInput|executionAction|duplicate-journal-|1798360976997/);
 assert.match(html,/<strong>answer<\/strong>/);
 assert.equal((html.match(/<details class="chat-activity-summary"/g)??[]).length,1);
 assert.equal((html.match(/<details/g)??[]).length,3);
});

test('a pending tool still exposes approval after step logs are collapsed',async()=>{
 const {ChatMessageItem}=await server.ssrLoadModule('/src/components/shared/ChatMessageItem.tsx');
 const message={id:'r',role:'assistant',content:'',modelSteps:[{activityStart:0}],activities:[activity()]};
 const html=renderToStaticMarkup(createElement(ChatMessageItem,{message,streaming:true,approvalSessionId:'s',onRespondApproval:async()=>{}}));
 assert.match(html,/<details[^>]* open.*write_file.*Approve once/s);
 assert.ok(html.includes('--- before\n+++ after\n@@ -1,1 +1,1 @@\n-old\n+&lt;script&gt;'));
});

test('web steps keep article links outside live and saved logs with the exact tool output', async()=>{
 const {ChatMessageItem}=await server.ssrLoadModule('/src/components/shared/ChatMessageItem.tsx');
 const one='https://news.example.org/story?a=1&b=2';
 const two='https://other.example.org/book';
 const output='News <script>\n'+one+'\n\nAnother story\n'+two;
 const search=activity({status:'succeeded',preview:{name:'web_search',webSource:{title:'News',url:one}},output});
 const read=activity({id:'read',status:'succeeded',preview:{name:'web_fetch',webSource:{title:'Another story',url:two}},output:'Another story\n'+two});
 const message={id:'m',role:'assistant',content:'',modelSteps:[{activityStart:0},{activityStart:1}],activities:[search,read]};
 for(const streaming of [true,false]){
  const html=renderToStaticMarkup(createElement(ChatMessageItem,{message,streaming}));
  const [,a,b]=html.split(/data-model-step="\d+"/);
  assert.ok(a.includes('<code>News &lt;script&gt;\nhttps://news.example.org/story?a=1&amp;b=2\n\nAnother story\n'+two+'</code>'));
  for (const [step,n] of [[a,2],[b,1]]) {
   const [raw,links]=step.split('</details>');
   assert.equal(/<details[^>]* open/.test(raw),streaming);
   assert.doesNotMatch(raw,/<a |<script>/);
   assert.equal((links.match(/<a href=/g)??[]).length,n);
   assert.ok(links.includes('href="'+two+'"'));
   assert.ok(links.includes('other.example.org</'));
  }
  assert.match(a,/href="https:\/\/news.example.org\/story\?a=1&amp;b=2"/);
  assert.doesNotMatch(b,/news\.example\.org/);
 }
});

test('web link display respects source boundaries, manual links and saved source metadata',async()=>{
 const {AgentActivityCard}=await server.ssrLoadModule('/src/components/shared/AgentActivityCard.tsx');
 const render=(name,output,status='succeeded',saved)=>renderToStaticMarkup(createElement(AgentActivityCard,{
  activity:activity({status,preview:{name,webSource:saved},output}),raw:true}));
 const good='https://example.org/read';
 const entry='Article\n'+good;
 const unsafe='Invalid\njavascript:alert(1)\n\nHidden\nhttps://u:p@example.org/secret';
 for(const name of ['web_api','web_browser']){
  const html=render(name,entry+'\n\nPayload\nhttps://example.org/not-a-source');
  assert.ok(html.includes('href="'+good+'"'));
  assert.doesNotMatch(html,/href="https:\/\/example.org\/not-a-source"/);
 }
 assert.ok(render('web_fetch','Open page in browser\n'+good,'error').includes('href="'+good+'"'));
 assert.ok(render('web_fetch','','succeeded',{title:'Saved',url:good}).includes('href="'+good+'"'));
 assert.equal((render('web_inspect',entry+'\n\n'+entry+'\n\n'+unsafe).match(/<a href=/g)??[]).length,1);
 assert.doesNotMatch(render('web_search',unsafe),/<a href=/);
 assert.doesNotMatch(render('read_file',entry),/<a href=/);
});

test('AI activity folds the entire finished log, leaving the answer and actions visible',async()=>{
 const {ChatMessageItem}=await server.ssrLoadModule('/src/components/shared/ChatMessageItem.tsx');
 const {UiLanguageContext}=await server.ssrLoadModule('/src/effects/useTranslation.effect.ts');
 const read=activity({status:'succeeded',preview:{name:'web_fetch',webSource:{title:'Article',url:'https://example.org/post'}},output:'Article\nhttps://example.org/post'});
 const message={id:'r',role:'assistant',content:'**final-answer**',activityMs:146900,
  promptDocuments:[{path:'system-root.md',output:'initial-log'}],
  modelSteps:[{activityStart:0,thinking:'step-one',thinkingMs:1000},{activityStart:1,thinking:'step-two'}],
  activities:[read]};
 const render=(streaming,interrupted=false)=>renderToStaticMarkup(createElement(UiLanguageContext.Provider,{value:'vi'},
  createElement(ChatMessageItem,{message:{...message,interrupted},streaming,webSteps:{goal:'web',steps:[read]},onCopy:async()=>{}})));
 const live=render(true);
 assert.doesNotMatch(live,/chat-activity-summary/);
 assert.match(live,/initial-log.*step-one.*web_fetch.*step-two.*web-progress-json/s);
 const html=render(false);
 assert.equal((html.match(/class="chat-activity-summary"/g)??[]).length,1);
 assert.match(html,/<details class="chat-activity-summary"><summary>.*Hoạt động của AI.*<time dateTime="PT146S">2 phút 26 giây<\/time>.*<\/summary>/s);
 const end=html.lastIndexOf('</details>');
 const logs=html.slice(0,end);
 assert.match(logs,/initial-log.*step-one.*web_fetch.*href="https:\/\/example.org\/post".*step-two.*web-progress-json/s);
 assert.doesNotMatch(logs,/final-answer|chat-message-footer/);
 assert.match(html.slice(end),/<strong>final-answer<\/strong>.*chat-message-footer/s);
 assert.match(render(false,true),/<details class="chat-activity-summary" open=""/);
});

test('activity time belongs to the request, including tools, and does not sum thinking times',async()=>{
 const f=await fixture();
 f.complete({...f.partial(),content:'done',thinking:'text',thinkingMs:600000,activities:[activity({status:'succeeded'})]});
 assert.equal(await f.pending,true);
 const saved=JSON.parse(JSON.stringify(f.get())).messages.at(-1);
 assert.ok(Number.isSafeInteger(saved.activityMs)&&saved.activityMs>=0&&saved.activityMs<600000);
});

test('no empty button, and old logs only show an estimate when both timestamps are available',async()=>{
 const {ChatWindow}=await server.ssrLoadModule('/src/components/shared/ChatWindow.tsx');
 const render=(fields,createdAt=2000)=>renderToStaticMarkup(createElement(ChatWindow,{models:[],session:{...session(),messages:[
  {id:'u',role:'user',content:'question',createdAt},
  {id:'a',role:'assistant',content:'answer',createdAt:12500,...fields}
 ]}}));
 assert.doesNotMatch(render({modelSteps:[{activityStart:0}],activityMs:4000}),/chat-activity-summary/);
 assert.match(render({thinking:'old'}),/AI activity.*≈ 10 s/s);
 assert.match(render({thinking:'old',activityMs:4000}),/AI activity.*<time dateTime="PT4S">4 s<\/time>/s);
 assert.match(render({thinking:'old',createdAt:undefined}),/AI activity/);
 assert.doesNotMatch(render({thinking:'old',createdAt:undefined}),/dateTime="PT/);
 assert.doesNotMatch(render({thinking:'old'},14000),/dateTime="PT/);
});

test('web correction is visible at the model request, including silent, stopped and saved steps', async()=>{
 const {ChatMessageItem}=await server.ssrLoadModule('/src/components/shared/ChatMessageItem.tsx');
 const {UiLanguageContext}=await server.ssrLoadModule('/src/effects/useTranslation.effect.ts');
 const instruction='  Read <the page> & cite [title](URL).\nDo not rewrite.  ';
 const steps=[{activityStart:0,thinking:'earlier'},
  {activityStart:0,webReminder:{reason:'missing_source',instruction}},
  {activityStart:1,webReminder:{reason:'invalid_citation',instruction:'Use the exact readUrls entry.'}}];
 const render=(streaming,interrupted,modelSteps=steps,activities=[activity({status:'succeeded',preview:{name:'web_fetch'},output:'result'})])=>
  renderToStaticMarkup(createElement(UiLanguageContext.Provider,{value:'vi'},createElement(ChatMessageItem,{
   streaming,message:{role:'assistant',id:'m',content:'answer',modelSteps,activities,interrupted}})));
 for(const [live,interrupted] of [[true,false],[false,true],[false,false]]) {
  const html=render(live,interrupted);
  const parts=html.split(/data-model-step="\d+"/);
  assert.equal(parts.length,4);
  assert.doesNotMatch(parts[1],/web-reminder/);
  assert.equal((html.match(/class="agent-prompt-document web-reminder"/g)??[]).length,2);
  assert.match(parts[2],/Yêu cầu đọc nguồn.*<code>  Read &lt;the page&gt; &amp; cite \[title\]\(URL\).\nDo not rewrite.  <\/code>.*web_fetch/s);
  assert.match(parts[3],/Yêu cầu sửa trích dẫn.*<code>Use the exact readUrls entry\.<\/code>/s);
  assert.doesNotMatch(html,/<the page>|<a href="URL"|class="model-diagnostic"/);
  assert.doesNotMatch(parts[3],/web_fetch/);
 }
 assert.match(render(false,false,[steps[2]],[]),/chat-activity-summary.*web-reminder/s);
 assert.doesNotMatch(render(false,false,[{activityStart:0}],[]),/web-reminder|chat-activity-summary/);
});

test('a reminder received before the first token survives Stop',async()=>{
 const f=await fixture();
 const modelSteps=[{activityStart:0,webReminder:{reason:'missing_source',instruction:'Read first.'}}];
 const partial={...f.partial(),activities:[],sequence:3,modelSteps};
 f.controller.acceptDelta(partial);
 f.api.cancel=async()=>partial;
 await f.controller.cancel('s');
 f.complete(partial);
 await f.pending;
 const saved=f.get().messages.at(-1);
 assert.equal(saved.interrupted,true);
 assert.deepEqual(saved.modelSteps,modelSteps);
});

test('all log panels open during a live turn, including earlier steps and quiet periods, then collapse on completion',async()=>{
 const {ChatMessageItem}=await server.ssrLoadModule('/src/components/shared/ChatMessageItem.tsx');
 const read=activity({id:'source',status:'succeeded',preview:{name:'web_fetch',webSource:{title:'Article',url:'https://example.org/story'}},output:'test data'});
 const message={id:'m',role:'assistant',content:'final answer',
  promptDocuments:[{path:'system-root.md',output:'root'},{path:'runtime_environment',output:'runtime'},
    {id:'linked',activityId:'guide',path:'query-analysis.md',output:'analysis'}],
  activities:[activity({id:'guide',status:'succeeded',preview:{name:'read_prompt_document'},output:'document'}),
    activity({id:'diag',status:'error',preview:{name:'model_diagnostic',query:'{}'},output:'raw'}),read],
  modelSteps:[{activityStart:0,thinking:'phase one'},{activityStart:1,webReminder:{reason:'missing_source',instruction:'Read first.'},thinking:'phase two'}]};
 const render=(streaming,thinkingActive=false)=>renderToStaticMarkup(createElement(ChatMessageItem,{
  message,streaming,thinkingActive,webSteps:{goal:'question',steps:[read]}}));
 for(const active of [true,false]){
  const live=render(true,active);
  const panels=live.match(/<details[^>]*>/g)??[];
  assert.equal(panels.length,11);
  for(const panel of panels) assert.match(panel,/ open=""/,panel);
  assert.doesNotMatch(live,/chat-activity-summary/);
  assert.match(live,/system-root\.md.*runtime_environment.*phase one.*read_prompt_document.*query-analysis\.md.*phase two/s);
 }
 const saved=render(false);
 assert.match(saved,/<details class="chat-activity-summary"><summary>/);
 assert.doesNotMatch(saved,/<details[^>]* open/);
 assert.ok(saved.indexOf('final answer')>saved.lastIndexOf('</details>'));
});

test('step logs show the exact routing instruction, retry snapshot and Colab receipt even without thinking',async()=>{
 const {ChatMessageItem}=await server.ssrLoadModule('/src/components/shared/ChatMessageItem.tsx');
 const {UiLanguageContext}=await server.ssrLoadModule('/src/effects/useTranslation.effect.ts');
 const modelSteps=[
  {activityStart:0,webReminder:{reason:'route',instruction:'Open <guide> & keep spacing.'},
   webRetry:{stage:'route',attempt:1,limit:1,totalAttempt:1,totalLimit:6,progress:{analysis:true}}},
  {activityStart:0,colabTrace:{status:'matched',sent:{tools:['web_search']},received:{receipt:true},template:{systemPresent:true},generation:{outputTokens:12}}},
  {activityStart:0,colabTrace:{status:'unconfirmed'}},
  {activityStart:0,colabTrace:{status:'mismatch'}},
  {activityStart:0,webReminder:{reason:'continue_read',instruction:'Call web_fetch on the saved URL.'}}
 ];
 const html=renderToStaticMarkup(createElement(UiLanguageContext.Provider,{value:'vi'},createElement(ChatMessageItem,{
   streaming:false,message:{role:'assistant',id:'test',content:'answer',modelSteps,activities:[]}})));
 const rows=html.split(/data-model-step="\d+"/);
 assert.equal(rows.length,6);
 assert.match(rows[1],/Xem lại yêu cầu.*Thử lại 1\/1.*Open &lt;guide&gt; &amp; keep spacing.*Bộ nhớ tạm khi thử lại.*totalAttempt/s);
 assert.match(rows[2],/BE → Colab.*Đã xác nhận payload Colab.*web_search.*outputTokens/s);
 assert.match(rows[3],/Chưa có xác nhận/);
 assert.match(rows[4],/Dữ liệu chưa khớp/);
 assert.match(rows[5],/Đọc URL đã lưu.*Lệnh BE gửi cho model ở bước này.*Call web_fetch on the saved URL\./s);
 assert.doesNotMatch(rows[2],/Open &lt;guide&gt;|<details[^>]* open/);
});

test('Working card reflects the chosen source without changing the search log',async()=>{
 const {webProgressByMessage}=await server.ssrLoadModule('/src/core/utils/webProgress.util.ts');
 const first={url:'https://example.org/first',title:'First'};
 const second={url:'https://example.org/second',title:'Second'};
 const search=activity({status:'succeeded',preview:{name:'web_search',query:'articles',webSource:first}});
 const card=activity({id:'card',status:'succeeded',preview:{name:'update_memory',webSource:second},
  output:JSON.stringify({step:1,card:{summary:'Picked second',refs:['S2'],next_action:'Read article'}})});
 function displayed(item) {
  const data=webProgressByMessage([{role:'user',id:'u',content:'News'},
    {id:'paused',role:'assistant',content:'',interrupted:true,activities:[search,item]}]).get('paused');
  return (data.steps??data).at(-1).preview.webSource;
 }
 assert.deepEqual(displayed(card),second);
 assert.deepEqual(displayed({...card,requestId:'other'}),first);
 assert.deepEqual(displayed({...card,status:'error'}),first);
 assert.deepEqual(search.preview.webSource,first);
});

test('large raw HTML is rendered one part at a time without splitting Unicode', async () => {
 const { AgentActivityResult } = await server.ssrLoadModule('/src/components/shared/AgentActivityResult.tsx');
 const text = '<' + 'a'.repeat(16382) + '😀' + 'b'.repeat(20000) + 'LAST';
 const html = renderToStaticMarkup(createElement(AgentActivityResult, { activity: activity({
  status: 'succeeded', preview: { name: 'web_fetch', webTrace: {
   input: { text: '{}', truncated: false },
   responses: [{ url: 'https://example.org/', status: 200, contentType: 'text/html', body: { text, truncated: false } }],
  }},
 })}));
 const body = html.split('aria-label="Response body"')[1].split('</section>')[0];
 assert.match(body, /1 \/ 3/);
 assert.match(body, /aria-label="Copy full log"/);
 assert.match(body, /aria-label="Next log part"/);
 assert.match(body, /<code>&lt;a+<\/code>/);
 assert.doesNotMatch(body, /😀|LAST|\uD83D/);
});
