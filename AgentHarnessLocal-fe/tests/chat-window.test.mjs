import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createElement, useState } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { createServer } from 'vite';

let server;
let ChatComposer;
let ChatPermissionMenu;
let useChatSessions;
let MainLayout;
let HomePage;
let LibraryPage;
before(async () => {
  server = await createServer({ server: { middlewareMode: true, ws: false, hmr: false }, appType: 'custom' });
  ({ ChatComposer } = await server.ssrLoadModule('/src/components/shared/ChatComposer.tsx'));
  ({ ChatPermissionMenu } = await server.ssrLoadModule('/src/components/shared/ChatPermissionMenu.tsx'));
  ({ useChatSessions } = await server.ssrLoadModule('/src/core/hooks/useChatSessions.hook.ts'));
  ({ MainLayout } = await server.ssrLoadModule('/src/layouts/MainLayout.tsx'));
  ({ HomePage } = await server.ssrLoadModule('/src/pages/home/HomePage.tsx'));
  ({ LibraryPage } = await server.ssrLoadModule('/src/pages/library/LibraryPage.tsx'));
});
after(async () => { await server?.close(); });
const noop = () => {};

test('a disconnected Colab chat shows the shared reconnect dialog instead of an inline error', async () => {
  const { ChatRequestStatus } = await server.ssrLoadModule('/src/components/shared/ChatRequestStatus.tsx');
  const html = renderToStaticMarkup(createElement(ChatRequestStatus, {
    pending: false, canRetry: false, error: 'Connect a Colab notebook in Settings → Models.',
    errorCode: 'colab_disconnected', onReconnect: noop, onDismissError: noop,
  }));
  assert.match(html, /<dialog[^>]*role="alertdialog"/);
  assert.match(html, /Connection lost/);
  assert.match(html, />Later<\/button>/);
  assert.match(html, />Reconnect<\/button>/);
  assert.doesNotMatch(html, /Connect a Colab notebook in Settings/);
});

test('chưa có mô hình: ô chọn trống, nút gửi khóa, vẫn nhập bản nháp được', () => {
  const html = renderToStaticMarkup(createElement(ChatComposer, {
    draft: 'Yêu cầu chưa gửi', approvalMode: 'ask', modelId: null, models: [],
    onDraftChange: noop, onApprovalChange: noop, onModelChange: noop, onSend: noop,
  }));
  assert.match(html, /Yêu cầu chưa gửi/);
  assert.match(html, /class="chat-model-menu-trigger"[^>]*aria-label="Model"/);
  assert.match(html, /Add model/);
  assert.match(html, /icon--plus/);
  assert.match(html, /aria-label="Send message"[^>]*disabled=""/);
  assert.doesNotMatch(html, /<option\b/);
});

test('Code Mode toggles without editing the draft and still requires a message', () => {
  const drafts = [];
  const selections = [];
  let sends = 0;
  let toggle;
  let input;
  function Capture({ draft, codeMode, sending }) {
    const form = ChatComposer({
      draft, codeMode, sending, approvalMode: 'ask', modelId: 'test', models: [{ id: 'test', name: 'Test' }],
      onDraftChange: value => drafts.push(value), onCodeModeChange: value => selections.push(value),
      onApprovalChange: noop, onModelChange: noop, onSend: () => sends++,
    });
    const visit = node => {
      if (!node?.props) return;
      if (node.props.role === 'switch' && node.props.children?.[1]?.props?.children === 'Code Mode') toggle = node;
      if (node.type === 'textarea') input = node;
      for (const child of [node.props.children].flat()) visit(child);
    };
    visit(form);
    return form;
  }

  const render = (draft, codeMode, sending) => renderToStaticMarkup(createElement(Capture, { draft, codeMode, sending }));
  render('Summarize this project', false);
  toggle.props.onClick();
  assert.deepEqual(drafts, []);
  assert.deepEqual(selections, [true]);

  const selected = render('Summarize this project', true);
  assert.equal(toggle.props['aria-checked'], true);
  assert.equal(input.props.value, 'Summarize this project');
  assert.doesNotMatch(selected, /\/code/);
  toggle.props.onClick();
  assert.deepEqual(selections, [true, false]);

  const empty = render('', true);
  assert.match(empty, /aria-label="Send message"[^>]*disabled=""/);
  input.props.onKeyDown({ key: 'Enter', nativeEvent: {}, preventDefault: noop });
  assert.equal(sends, 0);

  render('/code is literal text', false);
  assert.equal(toggle.props['aria-checked'], false);
  assert.equal(input.props.value, '/code is literal text');
  input.props.onKeyDown({ key: 'Enter', nativeEvent: {}, preventDefault: noop });
  assert.equal(sends, 1);

  render('', true, true);
  assert.equal(toggle.props.disabled, true);
});

test('Code Mode selection follows the chat when switching and can start an empty chat', () => {
  let firstId;
  function Scenario() {
    const chat = useChatSessions();
    const [step, setStep] = useState(0);
    const context = chat.sessionContext(chat.activeSessionId);
    if (step === 0) {
      context.onCodeModeChange?.(true);
    } else if (step === 1) {
      assert.equal(context.session?.codeMode, true);
      assert.equal(context.session.draft, '');
      firstId = context.session.id;
      context.onDraftChange('Summarize this project');
      chat.createSession();
    } else if (step === 2) {
      assert.equal(context.session.codeMode, false);
      chat.selectSession(firstId);
    } else if (step === 3) {
      assert.equal(context.session.codeMode, true);
      assert.equal(context.session.draft, 'Summarize this project');
      context.onCodeModeChange(false);
    } else {
      assert.equal(context.session.codeMode, false);
      assert.equal(context.session.draft, 'Summarize this project');
      return createElement('span', null, 'verified');
    }
    setStep(step + 1);
    return null;
  }
  assert.equal(renderToStaticMarkup(createElement(Scenario)), '<span>verified</span>');
});

test('menu có đúng ba chế độ và đánh dấu lựa chọn hiện tại', () => {
  const html = renderToStaticMarkup(createElement(ChatPermissionMenu, { value: 'assisted', onChange: noop }));
  for (const label of ['Ask for approval', 'Approve for me', 'Full access']) assert.ok(html.includes(label));
  assert.match(html, /aria-pressed="true"/);
});

test('bản nháp và chế độ riêng từng phiên; không có model thì không gửi hoặc mất draft', () => {
  let firstId;
  let secondId;
  function Scenario() {
    const chat = useChatSessions();
    const [step, setStep] = useState(0);
    if (step === 0) {
      chat.setDraft('Bản nháp thứ nhất');
      setStep(1);
    } else if (step === 1) {
      assert.equal(chat.sessions.length, 1);
      firstId = chat.activeSessionId;
      assert.equal(chat.sessions[0].approvalMode, 'ask');
      chat.setApprovalMode('full');
      setStep(2);
    } else if (step === 2) {
      assert.equal(chat.sessions[0].approvalMode, 'full');
      chat.createSession();
      setStep(3);
    } else if (step === 3) {
      secondId = chat.activeSessionId;
      assert.notEqual(secondId, firstId);
      assert.equal(chat.sessions[0].draft, '');
      assert.equal(chat.sessions[0].approvalMode, 'ask');
      chat.setDraft('Bản nháp thứ hai');
      chat.setApprovalMode('assisted');
      setStep(4);
    } else if (step === 4) {
      chat.selectSession(firstId);
      setStep(5);
    } else {
      const first = chat.sessions.find(session => session.id === firstId);
      const second = chat.sessions.find(session => session.id === secondId);
      assert.equal(first.draft, 'Bản nháp thứ nhất');
      assert.equal(first.approvalMode, 'full');
      assert.equal(second.draft, 'Bản nháp thứ hai');
      assert.equal(second.approvalMode, 'assisted');
      assert.equal(chat.sendMessage(), false);
      assert.equal(first.messages.length, 0);
      assert.equal(first.modelId, null);
    }
    return createElement('span', null, step === 5 ? 'verified' : 'pending');
  }
  assert.equal(renderToStaticMarkup(createElement(Scenario)), '<span>verified</span>');
});

test('khung chat chỉ hiện ở Trang chủ, không lẫn sang Thư viện', () => {
  function renderRoute(path) {
    return renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: [path] },
      createElement(Routes, null, createElement(Route, { element: createElement(MainLayout) },
        createElement(Route, { path: '/', element: createElement(HomePage) }),
        createElement(Route, { path: '/library', element: createElement(LibraryPage) }),
      )),
    ));
  }
  assert.match(renderRoute('/'), /aria-label="Message"/);
  assert.doesNotMatch(renderRoute('/library'), /aria-label="Message"/);
});

test('mỗi chế độ dùng icon riêng, toàn quyền cảnh báo đỏ ở menu và trigger', () => {
  const icons = { ask: 'shield', assisted: 'sparkles', full: 'warning' };
  for (const [mode, icon] of Object.entries(icons)) {
    const html = renderToStaticMarkup(createElement(ChatPermissionMenu, { value: mode, onChange: noop }));
    const trigger = html.slice(0, html.indexOf('</button>'));
    assert.ok(trigger.includes(`icon--${icon}`));
    assert.equal(trigger.includes('is-danger'), mode === 'full');
    assert.match(html, /class="ui-menu-item is-danger[^\"]*"[^>]*>[\s\S]*?icon--warning[\s\S]*?Full access/);
  }
});


test('icon cây thư mục nằm trong header chat, không còn trên File/Folder', () => {
  const html = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(Routes, null, createElement(Route, { element: createElement(MainLayout) }, createElement(Route, { path: '/', element: createElement(HomePage) })))));
  const topbar = html.slice(html.indexOf('class="topbar"'), html.indexOf('</header>'));
  assert.doesNotMatch(topbar, /Open folder window|icon--panel-right/);
  const chatHeader = html.match(/<header class="chat-window-heading">[\s\S]*?<\/header>/)?.[0];
  assert.ok(chatHeader);
  assert.match(chatHeader, /New chat/);
  assert.match(chatHeader, /aria-label="Open folder window"[^>]*aria-expanded="false"[^>]*aria-controls="folder-window"/);
});

test('chat trống có lời gợi ý tiếng Anh theo dự án; có tin nhắn thì ẩn lớp chào',async()=>{
 const {ChatWindow}=await server.ssrLoadModule('/src/components/shared/ChatWindow.tsx');
 const props={session:null,models:[],onDraftChange:noop,onApprovalChange:noop,onModelChange:noop,onSend:noop,onAddAttachments:noop,onRemoveAttachment:noop};
 const empty=renderToStaticMarkup(createElement(ChatWindow,props));assert.match(empty,/chat-empty-state/);assert.match(empty,/What would you like to build\?/);
 const project=renderToStaticMarkup(createElement(ChatWindow,{...props,projectName:'Local Model Lab'}));assert.match(project,/What would you like to build in/);assert.match(project,/Local Model Lab/);
 const messages=renderToStaticMarkup(createElement(ChatWindow,{...props,session:{id:'test',title:'Test',draft:'',messages:[{id:'m1',role:'user',content:'Build a web app'}],attachments:[],approvalMode:'ask',modelId:null}}));assert.doesNotMatch(messages,/chat-empty-state/);assert.match(messages,/Build a web app/);
});

test('chat mới độc lập không lấy tên dự án từ workspace cũ',()=>{
 let projectId;function Scenario(){const chat=useChatSessions();const [step,next]=useState(0);
 if(step===0){projectId=chat.createFolder('Workspace Project');next(1);}else if(step===1){chat.setDraft('Start building');next(2);}else{assert.equal(chat.sessionContext(chat.activeSessionId,projectId).projectName,undefined);}
 return createElement('span',null,'ok');}
 renderToStaticMarkup(createElement(Scenario));
});

test('lời chào có ba câu tiếng Anh dùng chung, tên dự án chỉ thay vào câu liên quan',async()=>{
 const {ChatEmptyState}=await server.ssrLoadModule('/src/components/shared/ChatEmptyState.tsx');const html=renderToStaticMarkup(createElement(ChatEmptyState,{projectName:'Web Studio'}));
 assert.equal((html.match(/class="chat-welcome-phrase"/g)??[]).length,3);assert.match(html,/What would you like to build in Web Studio\?/);assert.match(html,/turn your ideas into code/);assert.match(html,/Ready to build something together\?/);assert.doesNotMatch(html,/\{project\}/);
});

test('message actions use common copy/regenerate icons and only show real saved timestamps',async()=>{
 const {ChatMessageItem}=await server.ssrLoadModule('/src/components/shared/ChatMessageItem.tsx');
 const message={id:'a',role:'assistant',content:'Answer',modelName:'Qwen',createdAt:Date.UTC(2026,11,12,12,34)};
 const html=renderToStaticMarkup(createElement(ChatMessageItem,{message,onCopy:async()=>{},onRegenerate:noop}));
 assert.match(html,/aria-label="Copy message"/);assert.match(html,/aria-label="Regenerate response"/);assert.match(html,/icon--copy/);assert.match(html,/icon--refresh/);assert.match(html,/<time[^>]+dateTime="2026-12-12T12:34:00.000Z"/i);
 const legacy=renderToStaticMarkup(createElement(ChatMessageItem,{message:{...message,createdAt:undefined},onCopy:async()=>{}}));assert.doesNotMatch(legacy,/<time\b/);
});
test('regeneration replaces the prior bubble and tool log while waiting, streaming and after reload',async()=>{
 const {ChatWindow}=await server.ssrLoadModule('/src/components/shared/ChatWindow.tsx');
 const question={id:'u',role:'user',content:'Question'};
 const old={id:'old',role:'assistant',content:'Previous answer',requestId:'r1',activities:[{id:'op',status:'succeeded',preview:{name:'web_search',query:'previous search'},output:'Old result'}]};
 const next={id:'new',role:'assistant',content:'New answer',requestId:'r2'};
 const render=(messages,props={})=>renderToStaticMarkup(createElement(ChatWindow,{session:{id:'s',title:'Chat',draft:'',messages,attachments:[]},models:[],onDraftChange:noop,onApprovalChange:noop,onModelChange:noop,onSend:noop,onAddAttachments:noop,onRemoveAttachment:noop,...props}));
 const saved=[question,old];
 const partial={sessionId:'s',requestId:'r2',sequence:1,content:'New streaming answer',thinking:'',modelId:'m',modelName:'Model'};
 for(const html of [render(saved,{sending:true,replacingId:'old'}),render(saved,{sending:true,partial}),render([...saved,next])]){
  assert.doesNotMatch(html,/Previous answer|previous search|Old result/);
  assert.match(html,/Question/);
 }
 assert.match(render(saved,{sending:true,partial}),/New streaming answer/);
 assert.match(render([...saved,next]),/New answer/);
 assert.match(render(saved,{requestError:'failed'}),/Previous answer/);
 assert.match(render(saved,{sending:true}),/Previous answer/);
 assert.match(render([...saved,{...next,interrupted:true}]),/Previous answer/);
 assert.match(render([...saved,{...question,id:'u2'},next]),/Previous answer/);
});
test('message time is below the content at the footer; interrupted label is omitted',async()=>{
 const {ChatMessageItem}=await server.ssrLoadModule('/src/components/shared/ChatMessageItem.tsx');
 for(const role of ['user','assistant']){
  const html=renderToStaticMarkup(createElement(ChatMessageItem,{message:{id:role,role,content:'Body text',modelName:'Qwen',createdAt:Date.UTC(2026,11,12,12,34),interrupted:true},onCopy:async()=>{}}));
  assert.ok(html.indexOf('Body text')<html.indexOf('<footer'));assert.match(html,/<footer class="chat-message-footer"><time/);assert.doesNotMatch(html,/Response interrupted|chat-partial-note/);
 }
});

test('the default approval mode seeds new sessions and leaves existing sessions unchanged', async () => {
  const {updateDefaultApprovalMode} = await server.ssrLoadModule('/src/core/stores/appearance.store.ts');
  const previousWindow = globalThis.window;
  const previousStorage = globalThis.localStorage;
  globalThis.window = {};
  globalThis.localStorage = {setItem() {}};
  updateDefaultApprovalMode('assisted');
  let existingId;
  function Scenario() {
    const chat = useChatSessions();
    const [step, setStep] = useState(0);
    if (step === 0) {
      existingId = chat.createSession();
      setStep(1);
    } else if (step === 1) {
      assert.equal(chat.sessions[0].approvalMode, 'assisted');
      updateDefaultApprovalMode('full');
      chat.createSession('project');
      setStep(2);
    } else {
      assert.equal(chat.sessions[0].approvalMode, 'full');
      assert.equal(chat.sessions[0].folderId, 'project');
      assert.equal(chat.sessions.find(session => session.id === existingId).approvalMode, 'assisted');
    }
    return createElement('span', null, step === 2 ? 'verified' : 'pending');
  }
  try {
    assert.equal(renderToStaticMarkup(createElement(Scenario)), '<span>verified</span>');
  } finally {
    updateDefaultApprovalMode('ask');
    globalThis.window = previousWindow;
    globalThis.localStorage = previousStorage;
  }
});

test('permission settings render the selected default and a comparison of all three modes', async () => {
  const {PermissionsSettings} = await server.ssrLoadModule('/src/components/shared/PermissionsSettings.tsx');
  const policyRows = [
    {id:'delete', action:'Delete files', ask:'approvalRequired', assisted:'approvalRequired', full:'allow'},
    {id:'outsideScope', action:'Access outside the project, host shell or network', ask:'deny', assisted:'deny', full:'deny'},
    {id:'sshCommand', action:'Run commands on the selected SSH server (Code Mode)', ask:'approvalRequired', assisted:'approvalRequired', full:'allow'},
  ];
  const html = renderToStaticMarkup(createElement(PermissionsSettings, {value:'assisted', ready:true, error:'', policyRows, onChange:noop}));
  assert.match(html, /checked="" value="assisted"/);
  assert.doesNotMatch(html, /Existing chats keep their selected approval mode/);
  assert.match(html, /<th scope="col" data-selected="true" aria-label="Approve for me"/);
  const deletion = html.match(/<tr><th scope="row">Delete files<\/th>(.*?)<\/tr>/)?.[1];
  assert.deepEqual([...deletion.matchAll(/data-tone="([^"]+)"/g)].map(match => match[1]), ['approval', 'approval', 'allowed']);
  assert.match(deletion, /<td data-selected="true"><span class="permission-status" data-tone="approval"/);
  const outside = html.match(/<tr><th scope="row">Access outside the project, host shell or network<\/th>(.*?)<\/tr>/)?.[1];
  assert.equal([...outside.matchAll(/data-tone="blocked"/g)].length, 3);
  const ssh = html.match(/<tr><th scope="row">Run commands on the selected SSH server \(Code Mode\)<\/th>(.*?)<\/tr>/)?.[1];
  assert.deepEqual([...ssh.matchAll(/data-tone="([^"]+)"/g)].map(match => match[1]), ['approval', 'approval', 'allowed']);
  const sshMenu = renderToStaticMarkup(createElement(ChatPermissionMenu, {value:'full', sshPolicy:policyRows[2], onChange:noop}));
  assert.match(sshMenu, /data-tooltip="Approval mode: Full access · SSH commands run without per-command approval\."/);
  assert.match(sshMenu, /data-tooltip="Approve for me · SSH commands require approval each time\."/);
});

test('Composer shows one action for a draft, a running response, or a resumable task', () => {
 const props={draft:'',codeMode:false,onCodeModeChange:noop,onAddAttachments:noop,onRemoveAttachment:noop,approvalMode:'ask',modelId:'m',models:[{id:'m',name:'Model'}],thinking:false,onThinkingChange:noop,onDraftChange:noop,onApprovalChange:noop,onModelChange:noop,onSend:noop,onContinue:noop};
 const render=overrides=>renderToStaticMarkup(createElement(ChatComposer,{...props,...overrides}));
 const idle=render({});
 assert.match(idle,/class="chat-send-button chat-continue-button" type="button" aria-label="Continue task"/);
 assert.match(idle,/icon--play/);
 assert.doesNotMatch(idle,/aria-label="Send message"/);
 const draft=render({draft:'New question'});
 assert.match(draft,/aria-label="Send message"/);
 assert.doesNotMatch(draft,/aria-label="Continue task"/);
 const running=render({sending:true,onContinue:undefined,onStop:noop});
 assert.match(running,/aria-label="Stop response"/);
 assert.doesNotMatch(running,/aria-label="Continue task"|aria-label="Send message"/);
 const stalled=render({sending:true,onStop:noop});
 assert.match(stalled,/aria-label="Continue task"/);
 assert.doesNotMatch(stalled,/aria-label="Stop response"|aria-label="Send message"/);
});

test('Google Colab is a main navigation destination with links to Colab and model settings', async()=>{
 const {ColabPage}=await server.ssrLoadModule('/src/pages/colab/ColabPage.tsx');
 const html=renderToStaticMarkup(createElement(MemoryRouter,{initialEntries:['/colab']},
   createElement(Routes,null,createElement(Route,{element:createElement(MainLayout)},
     createElement(Route,{path:'/colab',element:createElement(ColabPage)})))));
 assert.match(html, /aria-label="Google Colab"[^>]*aria-current="page"[^>]*href="\/colab"/);
 assert.match(html, /icon--colab/);
 assert.match(html, /<h1[^>]*>Google Colab<\/h1>/);
 assert.match(html, /href="https:\/\/colab\.research\.google\.com\//);
 assert.match(html, /href="\/settings\?section=models"/);
 assert.match(html, /<header class="colab-heading">[\s\S]*?Open Google Colab[\s\S]*?<\/header><section class="colab-notebook"/);
 const notebook = html.match(/<section class="colab-notebook"[^>]*>[\s\S]*?<\/section>/)?.[0];
 assert.match(notebook, /Download notebook<\/a><button[^>]*class="ui-button"[^>]*>Use my own notebook<\/button>/);
 assert.doesNotMatch(notebook, /Open Google Colab/);
 assert.doesNotMatch(html, /class="colab-mcp-status"/);
 assert.doesNotMatch(html, /class="colab-actions"/);
 assert.doesNotMatch(html, /aria-label="Open Google Colab panel"/);
});

test('Colab connection panel shows progress, success time and a distinct timeout icon', async()=>{
 const {ColabConnectionStatus}=await server.ssrLoadModule('/src/components/shared/ColabNotebook.tsx');
 const render=status=>renderToStaticMarkup(createElement(ColabConnectionStatus,{status}));
 assert.equal(render({phase:'idle'}),'');
 assert.match(render({phase:'waiting'}),/icon--refresh[\s\S]*Connecting to Colab…/);
 assert.match(render({phase:'connected',connectedAt:0}),/icon--check[\s\S]*datetime="1970-01-01T00:00:00.000Z"/i);
 assert.match(render({phase:'error',error:'Colab did not connect within 60 seconds.'}),/icon--close[\s\S]*60 seconds/);
});

test('Colab lists the three Ollama checks and links to configure a model', async()=>{
 const {ColabModelCheck}=await server.ssrLoadModule('/src/components/shared/ColabModelCheck.tsx');
 const html=renderToStaticMarkup(createElement(MemoryRouter,null,
   createElement(ColabModelCheck,{models:[{id:'qwen',name:'Qwen3 8B · Ollama'}],ready:true,onTest:async()=>[]})));
 assert.match(html,/Check model connection/);
 assert.match(html,/Qwen3 8B · Ollama/);
 assert.match(html,/Model ID/);
 assert.match(html,/Streaming response/);
 assert.match(html,/Tool calling/);
 assert.match(html,/href="\/settings\?section=models"/);
 assert.doesNotMatch(html,/Passed/);
});

test('Colab previews all eight notebook cells and offers the same notebook as a download', async()=>{
 const {ColabNotebook}=await server.ssrLoadModule('/src/components/shared/ColabNotebook.tsx');
 const html=renderToStaticMarkup(createElement(ColabNotebook,{status:null,url:'https://colab.research.google.com/',onOpen:()=>undefined,onSaveLink:()=>'',onCopyCode:async()=>{}}));
 assert.match(html,/Check GPU/);
 assert.match(html,/Load the model/);
 assert.match(html,/Test two agents in parallel/);
 assert.match(html,/Install dependencies.*Choose models.*Release unused models.*Prepare the model loader/s);
 assert.match(html,/torch.*cuda.*is_available/);
 assert.match(html,/Qwen\/Qwen3-1\.7B/);
 assert.match(html,/transformers.*5\.21/);
 assert.match(html,/huggingface-hub.*1\.32/);
 assert.doesNotMatch(html,/torch_dtype/);
 assert.match(html,/max_new_tokens/);
 assert.match(html,/download="apex-colab-qwen3\.ipynb"/);
 assert.match(html,/icon--notebook/);
 assert.equal([...html.matchAll(/<details class="colab-cell" open=""/g)].length,8);
 assert.equal([...html.matchAll(/aria-label="Copy code"/g)].length,8);
});

test('Open Google Colab invokes the desktop launcher and leaves the browser link usable', async()=>{
 const {ColabNotebook}=await server.ssrLoadModule('/src/components/shared/ColabNotebook.tsx');
 const {useColabNotebook}=await server.ssrLoadModule('/src/core/hooks/useColabConnection.hook.ts');
 let click;
 function Capture(){
  const notebook=ColabNotebook({...useColabNotebook(),onCopyCode:async()=>{}});
  const header=notebook.props.children[0];
  click=header.props.children[2].props.onClick;
  return notebook;
 }
 renderToStaticMarkup(createElement(Capture));
 assert.equal(typeof click,'function');
 const originalWindow=globalThis.window;
 let launches=0, prevented=0;
 const event={preventDefault(){prevented++;}};
 try {
  globalThis.window={};
  await click(event);
  assert.equal(prevented,0);
  globalThis.window={desktop:{openColab:async()=>{launches++;}}};
  await click(event);
  assert.equal(launches,1);
  assert.equal(prevented,1);
 } finally {
  if(originalWindow===undefined) delete globalThis.window;
  else globalThis.window=originalWindow;
 }
});

test('A saved private Colab notebook opens directly via its validated Drive ID', async()=>{
 const {COLAB_NOTEBOOK_KEY}=await server.ssrLoadModule('/src/config/colab.config.ts');
 const {parseColabNotebookLink, colabUrl}=await server.ssrLoadModule('/src/core/utils/colab.util.ts');
 const {ColabNotebook}=await server.ssrLoadModule('/src/components/shared/ColabNotebook.tsx');
 const {useColabNotebook}=await server.ssrLoadModule('/src/core/hooks/useColabConnection.hook.ts');
 const id='1Notebook_ID-42';
 const url=`https://colab.research.google.com/drive/${id}`;
 assert.equal(parseColabNotebookLink(`${url}?usp=sharing#scrollTo=first`),id);
 assert.equal(colabUrl(id),url);
 for(const invalid of ['http://colab.research.google.com/drive/123','https://colab.research.google.com.evil.test/drive/x','https://alice@colab.research.google.com/drive/x','https://colab.research.google.com/drive/x%2Fy','https://colab.research.google.com/']){
  assert.equal(parseColabNotebookLink(invalid),null);
 }
 let click, opened;
 function Capture(){
  const notebook=ColabNotebook({...useColabNotebook(),onCopyCode:async()=>{}});
  click=notebook.props.children[0].props.children[2].props.onClick;
  return notebook;
 }
 const original=globalThis.window;
 try{
  globalThis.window={
   localStorage:{getItem:key=>key===COLAB_NOTEBOOK_KEY?id:null},
   desktop:{
    openColab:async()=>{assert.fail('The plain launcher bypasses MCP pairing');},
    connectColab:async notebookId=>{opened=notebookId;return {phase:'starting'};},
   },
  };
  assert.ok(renderToStaticMarkup(createElement(Capture)).includes(`href="${url}"`));
  await click({preventDefault(){}});
  assert.equal(opened,id);
 }finally{
  if(original===undefined)delete globalThis.window;
  else globalThis.window=original;
 }
});
