import assert from 'node:assert/strict';
import {before,after,test} from 'node:test';
import {createServer} from 'vite';
let server;
before(async()=>{server=await createServer({server:{middlewareMode:true,ws:false,hmr:false}});});after(async()=>server.close());
test('model catalog validates remote endpoints and never invents configured models',async()=>{
 const {normalizeCatalog,connectionError}=await server.ssrLoadModule('/src/core/utils/models.util.ts');
 assert.deepEqual(normalizeCatalog(null),{connections:[],models:[],defaultModelId:null});
 const c={id:'c1',name:'LAN',protocol:'openai',location:'self-hosted',baseUrl:'http://192.168.1.10:1234/v1/',auth:'bearer',apiKey:'test-only'};
 assert.equal(connectionError(c),'');assert.ok(connectionError({...c,baseUrl:'file:///tmp/a'}));assert.ok(connectionError({...c,baseUrl:'http://user:pass@localhost'}));
 const result=normalizeCatalog({connections:[c],models:[{id:'m1',connectionId:'c1',modelId:'qwen',name:'Qwen',thinking:true},{id:'orphan',connectionId:'missing',modelId:'x',name:'X'}],defaultModelId:'missing'});
 assert.equal(result.connections[0].baseUrl,'http://192.168.1.10:1234/v1');assert.equal(result.models.length,1);assert.equal(result.defaultModelId,'m1');
});
test('deleting connection also removes its models and repairs default without affecting other servers',async()=>{
 const {removeConnection,normalizeCatalog,chatModels}=await server.ssrLoadModule('/src/core/utils/models.util.ts');
 const connections=['a','b'].map(id=>({id,name:id,protocol:'ollama',location:'self-hosted',auth:'none',apiKey:'',baseUrl:'http://localhost:11434'}));
 const catalog=normalizeCatalog({connections,models:connections.map(c=>({id:'m'+c.id,name:'Qwen',modelId:'qwen',connectionId:c.id,thinking:c.id==='a'})),defaultModelId:'ma'});
 const next=removeConnection(catalog,'a');assert.equal(next.defaultModelId,'mb');assert.deepEqual(next.models.map(m=>m.id),['mb']);
 assert.equal(chatModels(catalog)[0].name,'Qwen · a');assert.equal(chatModels(catalog)[0].thinking,true);assert.ok(!('apiKey' in chatModels(catalog)[0]));
});
test('model actions keep selection per chat and clear Thinking when switching to a standard model',async()=>{
 const {createChatModelActions}=await server.ssrLoadModule('/src/core/services/chatModels.service.ts');
 let session={id:'s',modelId:'think',thinking:true,draft:'Hello',attachments:[],messages:[]};
 const context={sessions:[session],models:[{id:'think',thinking:true},{id:'plain',thinking:false}],defaultModelId:'plain',activeId:()=>session.id,createSession:()=>{throw Error('should reuse the session');},updateSession:(_id,change)=>{session=change(session);context.sessions=[session];}};
 createChatModelActions(context).setModel('plain');assert.equal(session.thinking,false);assert.equal(session.modelId,'plain');
 createChatModelActions(context).setThinking(true,'s');assert.equal(session.thinking,false);
 createChatModelActions(context).setModel('think');createChatModelActions(context).setThinking(true,'s');assert.equal(session.thinking,true);
 assert.equal(session.modelId,'think');assert.equal(session.draft,'Hello');
});
test('model save participates in the close barrier and reloads the final native value',async()=>{
 const {updateModelCatalog,getModelCatalog}=await server.ssrLoadModule('/src/core/stores/models.store.ts');
 const {flushPendingStorage}=await server.ssrLoadModule('/src/core/services/sessionPersistence.service.ts');
 let release;const gate=new Promise(resolve=>{release=resolve;});let native={connections:[],models:[],defaultModelId:null};
 const previous=globalThis.window;globalThis.window={desktop:{saveState:async()=>{await gate;},storageBootstrap:async()=>({settings:{modelCatalog:native}})}};
 try{const saved=updateModelCatalog(native);let closed=false;const closing=flushPendingStorage().then(()=>{closed=true;});await new Promise(resolve=>setTimeout(resolve,10));assert.equal(closed,false);
 native={connections:[{id:'remote',name:'Newer window',location:'self-hosted',protocol:'ollama',baseUrl:'http://localhost:11434',auth:'none',apiKey:''}],models:[],defaultModelId:null};release();await Promise.all([saved,closing]);assert.equal(getModelCatalog().catalog.connections[0].name,'Newer window');
 }finally{globalThis.window=previous;}
});
test('chat model menu offers Add model with a plus for empty and populated catalogs',async()=>{
 const {createElement}=await import('react');const {renderToStaticMarkup}=await import('react-dom/server');
 const {ChatModelMenu}=await server.ssrLoadModule('/src/components/shared/ChatModelMenu.tsx');
 for(const models of [[],[{id:'m',name:'Local model'}]]){
  const html=renderToStaticMarkup(createElement(ChatModelMenu,{models,value:null,onChange:()=>{},onManageModels:()=>{}}));
  assert.match(html,/role="menuitem"[^>]*class="ui-menu-item model-menu-settings"/);assert.match(html,/icon--plus/);assert.match(html,/>Add model</);assert.doesNotMatch(html,/Add models in Settings/);
 }
});
test('Colab GPU uses the Colab icon in chat and exposes connection controls in Models',async()=>{
 const {createElement}=await import('react');
 const {renderToStaticMarkup}=await import('react-dom/server');
 const {ChatModelMenu}=await server.ssrLoadModule('/src/components/shared/ChatModelMenu.tsx');
 const {ColabModelsSettings}=await server.ssrLoadModule('/src/components/shared/ColabModelsSettings.tsx');
 const {COLAB_GPU_MODEL}=await server.ssrLoadModule('/src/config/colab.config.ts');
 assert.equal(COLAB_GPU_MODEL.thinking,true);
 const menu=renderToStaticMarkup(createElement(ChatModelMenu,{models:[COLAB_GPU_MODEL],value:COLAB_GPU_MODEL.id,onChange:()=>{}}));
 assert.match(menu,/icon--colab[\s\S]*Qwen3 1\.7B · Colab GPU/);
 const disconnected = renderToStaticMarkup(createElement(ChatModelMenu,{
  models:[COLAB_GPU_MODEL,{id:'external',name:'Unavailable external model',unavailableReason:'Not ready'}],
  value:null,onChange:()=>{},onReconnectColab:()=>{},
 }));
 const option = disconnected.match(/<button[^>]+data-reconnect="true"[^>]*>/)?.[0];
 assert.ok(option?.includes('aria-haspopup="dialog"'));
 assert.doesNotMatch(option,/ disabled/);
 assert.match(disconnected,/<button[^>]* disabled=""[^>]*>[\s\S]*Unavailable external model/);

 const {UiLanguageContext}=await server.ssrLoadModule('/src/effects/useTranslation.effect.ts');
 const onAction=async()=>{};
 const render=(status,operation=null,language='en')=>renderToStaticMarkup(
  createElement(UiLanguageContext.Provider,{value:language},createElement(ColabModelsSettings,{status,operation,error:'',onAction}))
 );
 const html=render({phase:'idle'});
 assert.match(html,/Google Colab.*>Model<.*>Check connection<.*>Status<.*>Connect<\/span>/s);
 assert.doesNotMatch(html,/Colab GPU|API key|Base URL/);
 const vi=render({phase:'idle'},null,'vi');
 assert.doesNotMatch(vi,/colab-models-footer|Tích mô hình, bấm Kết nối/);
 assert.deepEqual([...vi.matchAll(/<th scope="col">([^<]+)/g)].map(m=>m[1]),['Mô hình','Kiểm tra kết nối','Trạng thái']);
 assert.equal([...vi.matchAll(/data-state="disconnected">Chưa kết nối/g)].length,4);
 for(const phase of ['idle','starting','waiting','connected','disconnected','error']){
  const row=render({phase},null,'vi');
  assert.equal([...row.matchAll(/<button\b/g)].length,2);
  assert.match(row,/rowspan="4"/i);
  if(phase==='error') assert.equal([...row.matchAll(/data-state="error">Lỗi kết nối/g)].length,4);
 }
 const loaded=render({phase:'connected',model:'ready',loadedModels:['Qwen/Qwen3-0.6B','Qwen/Qwen3-4B']});
 assert.deepEqual([...loaded.matchAll(/data-state="(\w+)"/g)].map(m=>m[1]),['disconnected','connected','connected','disconnected']);
 assert.match(render({phase:'connected',loadedModels:['Qwen/Qwen3-4B']},null,'vi'),/data-state="connected">Đã kết nối/);
 assert.match(render({phase:'connected',model:'timeout'}),/data-state="error"[^>]*>Connection error/);
 assert.equal([...loaded.matchAll(/checked=""/g)].length,2);
 assert.doesNotMatch(html,/Load models/);
 assert.match(html,/>Add model<\/button>/);
 assert.match(loaded,/>Update<\/span>/);
 assert.match(render({phase:'connected',loadedModels:['Qwen/Qwen3-1.7B','Qwen/Qwen3-0.6B']}),/>Check<\/span>/);
 for(const view of [html, loaded, render({phase:'connected'},'load','vi'),render({phase:'connected',model:'error'}),render({phase:'connected',notebook:'loading'})]){
  assert.doesNotMatch(view,/colab-models-footer|Tích các mô hình muốn dùng|Loading will remove unchecked models/);
  assert.match(view,/<\/table><\/div><\/div><\/section>$/);
 }
 assert.match(render({phase:'connected'},'load','vi'),/Đang nạp mô hình…/);
 assert.match(render({phase:'connected'},'check','vi'),/disabled=""[^]*>Đang kiểm tra<\/span>/);
});
test('Models opens the add flow even without connections and permits a handwritten API format',async()=>{
 const {createElement}=await import('react');const {renderToStaticMarkup}=await import('react-dom/server');
 const {ModelsSettings}=await server.ssrLoadModule('/src/components/shared/ModelsSettings.tsx');
 const html=renderToStaticMarkup(createElement(ModelsSettings,{catalog:{connections:[],models:[],defaultModelId:null},ready:true,saving:false,error:'',onChange:async()=>{}}));
 assert.match(html,/<button[^>]*(?<!disabled="")>[^]*?Add model<\/button>/);
 const addButton=html.match(/<button\b[^>]*>[^]*?<\/button>/g).find(b=>b.includes('Add model'));assert.ok(!addButton.includes('disabled='));
 const {normalizeCatalog}=await server.ssrLoadModule('/src/core/utils/models.util.ts');assert.equal(normalizeCatalog({connections:[{id:'c',name:'Server',protocol:'My API format',location:'self-hosted',baseUrl:'http://localhost:1234',auth:'none',apiKey:''}]}).connections[0]?.protocol,'My API format');
});
test('shared model settings render together without a Colab connection',async()=>{
 const {createElement}=await import('react');
 const {renderToStaticMarkup}=await import('react-dom/server');
 const {ModelsSettings}=await server.ssrLoadModule('/src/components/shared/ModelsSettings.tsx');
 const modelTimeout={draft:'240',ready:true,saving:false,canSave:false,error:'',onChange:()=>{},onSave:async()=>{}};
 const toolCallLimit={...modelTimeout,draft:null};
 const html=renderToStaticMarkup(createElement(ModelsSettings,{catalog:{connections:[],models:[],defaultModelId:null},ready:true,saving:false,error:'',onChange:async()=>{},modelTimeout,toolCallLimit}));
 const settings = html.match(/<section[^>]*aria-label="Execution settings"[\s\S]*?<\/section>/)?.[0];
 assert.ok(settings, 'expected a labeled execution settings section');
 assert.doesNotMatch(settings,/<table\b/);
 const timeoutForm = settings.match(/<form[^>]*aria-label="Model wait time"[\s\S]*?<\/form>/)?.[0];
 assert.ok(timeoutForm);
 assert.match(timeoutForm,/<button[^>]*aria-haspopup="menu"[^>]*><span>Set a limit<\/span>/);
 assert.match(timeoutForm,/<input[^>]*type="number"[^>]*aria-label="Seconds per call"[^>]*value="240"/);
 const limitForm = settings.match(/<form[^>]*aria-label="Tool call limit"[\s\S]*?<\/form>/)?.[0];
 assert.ok(limitForm);
 assert.match(limitForm,/<button[^>]*aria-haspopup="menu"[^>]*><span>Unlimited<\/span>/);
 assert.match(limitForm,/role="menuitemradio"[^>]*>[\s\S]*Set a limit/);
 assert.doesNotMatch(limitForm,/type="(?:number|checkbox)"|>Save<\/button>/);
 assert.doesNotMatch(html,/Seconds per model call/);
 assert.doesNotMatch(html,/Colab model wait time|colab-models-table/);
});
test('model forms use app dropdowns and keep provider, API format and model IDs as text inputs',async()=>{
 const {createElement}=await import('react');const {renderToStaticMarkup}=await import('react-dom/server');
 const {ModelConnectionDialog}=await server.ssrLoadModule('/src/components/shared/ModelConnectionDialog.tsx');
 const connection=renderToStaticMarkup(createElement(ModelConnectionDialog,{busy:false,error:'',onSave:async()=>{},onClose:()=>{}}));
 assert.match(connection,/name="connection-name"/);assert.match(connection,/name="api-format"/);assert.match(connection,/class="ui-input option-menu-trigger"/);assert.doesNotMatch(connection,/<select\b/);
 const {ModelEntryDialog}=await server.ssrLoadModule('/src/components/shared/ModelEntryDialog.tsx');
 const model=renderToStaticMarkup(createElement(ModelEntryDialog,{catalog:{connections:[],models:[],defaultModelId:null},busy:false,error:'',onSave:async()=>{},onClose:()=>{},onAddConnection:()=>{}}));
 assert.match(model,/name="model-name"/);assert.match(model,/name="model-id"/);assert.match(model,/model-add-connection/);assert.match(model,/Add a connection before saving a model/);
});

test('model preview is inline after the tool limits and needs no launcher or dialog', async () => {
 const {createElement} = await import('react');
 const {renderToStaticMarkup} = await import('react-dom/server');
 const {ModelsSettings} = await server.ssrLoadModule('/src/components/shared/ModelsSettings.tsx');
 const catalog = {
  connections: [],
  models: [],
  defaultModelId: null,
 };
 const optionalSetting={draft:null,ready:true,saving:false,canSave:false,error:'',onChange:()=>{},onSave:async()=>{}};
 const html = renderToStaticMarkup(createElement(ModelsSettings,{
  catalog, ready:true, saving:false, error:'', onChange:async()=>{}, onPreviewReply:async()=> '',
  modelTimeout:optionalSetting,toolCallLimit:optionalSetting,
 }));
 assert.match(html,/Tool call limit[\s\S]*<section class="model-preview-section"[\s\S]*class="model-preview-composer chat-composer"/);
 assert.doesNotMatch(html,/model-preview-launcher|<dialog/);
});

test('test chat reuses the main chat model picker and composer below the transcript', async () => {
 const {createElement} = await import('react');
 const {renderToStaticMarkup} = await import('react-dom/server');
 const {ModelPreviewChat} = await server.ssrLoadModule('/src/components/shared/ModelPreviewChat.tsx');
 const html = renderToStaticMarkup(createElement(ModelPreviewChat,{
  models:[{id:'m',name:'Local model',provider:'Ollama'}], defaultModelId:'m',
  onSend:async()=>'',
 }));
 assert.match(html,/icon--model-preview/);
 assert.match(html,/class="model-preview-messages"[^>]*role="log"[\s\S]*<form class="model-preview-composer chat-composer"[\s\S]*<textarea[^>]*rows="1"[\s\S]*class="model-preview-toolbar chat-composer-controls"[\s\S]*class="chat-model-menu-trigger"[\s\S]*class="chat-send-button"/);
 assert.match(html,/Local model[\s\S]*Ollama/);
});

test('model preview shows disconnected Colab as disabled and enables it when connected', async () => {
 const {createElement} = await import('react');
 const {renderToStaticMarkup} = await import('react-dom/server');
 const {ModelsSettings} = await server.ssrLoadModule('/src/components/shared/ModelsSettings.tsx');
 const render = phase => renderToStaticMarkup(createElement(ModelsSettings,{
  catalog:{connections:[],models:[],defaultModelId:null},ready:true,saving:false,error:'',
  onChange:async()=>{},onPreviewReply:async()=>'',colab:{status:{phase},operation:null,error:'',onAction:async()=>{}},
 }));
 const row = html => html.match(/<button[^>]*role="menuitemradio"[^>]*>(?:(?!<\/button>)[\s\S])*?Colab GPU(?:(?!<\/button>)[\s\S])*?<\/button>/)?.[0];
 assert.match(row(render('idle')) ?? '', /^<button[^>]*disabled=""[\s\S]*Not connected/);
 assert.match(row(render('connected')) ?? '', /^<button(?![^>]*disabled=)[^>]*>[\s\S]*Google Colab/);
});

test('Colab waits for pairing and notebook setup before applying the checked models once',async()=>{
 const {connectSelection,validLimits,validRepo,needsUpdate}=await server.ssrLoadModule('/src/core/services/colabModels.service.ts');
 assert.ok(validRepo('owner/chat_2.0-7B'));
 for(const id of ['owner/../file','https://host','owner/a b','/tmp/model','owner/..']) assert.ok(!validRepo(id));
 assert.ok(validLimits(8192,1024));
 assert.ok(!validLimits(512,512));
 const model={id:'apex-colab-user-test',name:'Example',repo:'owner/chat_2.0-7B',format:'4bit',context:8192,output:1024,thinking:false,tools:false};
 const events=[];
 const status={phase:'connected',loadedModels:[model.repo],appliedModels:[model]};
 let count=0;
 const desktop={connectColab:async()=>({phase:'waiting'}),colabStatus:async()=>({phase:'connected',notebook:++count===1?'loading':'ready'}),
   checkColabModel:async list=>{assert.deepEqual(list,[model]);events.push('apply');return status;}};
 const result=await connectSelection(desktop,'test',[model],s=>events.push(s.notebook??s.phase),()=>events.push('load'));
 assert.deepEqual(events,['waiting','loading','ready','load','apply']);
 assert.equal(needsUpdate([model],result),false);
 assert.equal(needsUpdate([{...model,format:'8bit'}],result),true);
 const failed=await connectSelection({...desktop,connectColab:async()=>({phase:'error'})},undefined,[model],()=>{},()=>{});
 assert.equal(failed.phase,'error');
 assert.equal(events.filter(e=>e==='apply').length,1);
});

test('Colab selection source lists only checked repositories and preserves formats', async()=>{
 const {selectionSource}=await server.ssrLoadModule('/src/core/services/colabModels.service.ts');
 const {COLAB_GPU_MODELS}=await server.ssrLoadModule('/src/config/colab.config.ts');
 const four=COLAB_GPU_MODELS.map(m=>({...m,format:'fp16'}));
 const code=selectionSource(four);
 for(const m of four) assert.ok(code.includes('    "'+m.repo+'",'));
 assert.doesNotMatch(code,/# "Qwen|globals\(\)/);
 const one=selectionSource([{...four[2],format:'4bit'}]);
 assert.match(one,/"Qwen\/Qwen3-4B": "4bit"/);
 assert.doesNotMatch(one,/0\.6B|1\.7B|8B/);
});
