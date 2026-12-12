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
test('Models opens the add flow even without connections and permits a handwritten API format',async()=>{
 const {createElement}=await import('react');const {renderToStaticMarkup}=await import('react-dom/server');
 const {ModelsSettings}=await server.ssrLoadModule('/src/components/shared/ModelsSettings.tsx');
 const html=renderToStaticMarkup(createElement(ModelsSettings,{catalog:{connections:[],models:[],defaultModelId:null},ready:true,saving:false,error:'',onChange:async()=>{}}));
 assert.match(html,/<button[^>]*(?<!disabled="")>[^]*?Add model<\/button>/);
 const addButton=html.match(/<button\b[^>]*>[^]*?<\/button>/g).find(b=>b.includes('Add model'));assert.ok(!addButton.includes('disabled='));
 const {normalizeCatalog}=await server.ssrLoadModule('/src/core/utils/models.util.ts');assert.equal(normalizeCatalog({connections:[{id:'c',name:'Server',protocol:'My API format',location:'self-hosted',baseUrl:'http://localhost:1234',auth:'none',apiKey:''}]}).connections[0]?.protocol,'My API format');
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
