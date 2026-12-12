import assert from 'node:assert/strict';
import {before,after,test} from 'node:test';
import {createServer} from 'vite';
let server;
before(async()=>{server=await createServer({server:{middlewareMode:true,ws:false,hmr:false}});});after(async()=>server.close());
test('connection tests cross the native bridge only on an explicit call and preserve the manual model ID',async()=>{
 const previous=globalThis.window,calls=[];globalThis.window={desktop:{testModelConnection:async c=>{calls.push(['connection',c]);return {latencyMs:3};},testModel:async r=>{calls.push(['model',r]);return {latencyMs:4,modelId:r.modelId};}}};
 try{const api=await server.ssrLoadModule('/src/api/models.api.ts');assert.equal(calls.length,0);const connection={id:'c',name:'Any publisher',protocol:'openai-compatible',baseUrl:'http://192.168.1.10:1234/v1',auth:'none',apiKey:''};await api.testConnection(connection);const request={connection,modelId:'Custom publisher / MY-ID:8b'};assert.equal((await api.testModel(request)).modelId,request.modelId);assert.deepEqual(calls,[['connection',connection],['model',request]]);}finally{globalThis.window=previous;}
});
test('browser preview reports missing native connection support instead of attempting CORS workarounds',async()=>{
 const previous=globalThis.window;globalThis.window={};try{const api=await server.ssrLoadModule('/src/api/models.api.ts');await assert.rejects(api.testConnection({}),error=>error.code==='native_only');await assert.rejects(api.testModel({}),error=>error.code==='native_only');}finally{globalThis.window=previous;}
});
test('connection feedback never reflects server bodies, API keys or arbitrary transport errors',async()=>{
 const {modelProbeError}=await server.ssrLoadModule('/src/core/utils/models.util.ts');assert.match(modelProbeError({code:'authentication',message:'SECRET credential'}),/Authentication failed/);for(const value of ['SECRET credential',Error('SECRET credential'),{code:'unknown',message:'SECRET credential'},{code:'constructor'},{code:'__proto__'}]){const message=modelProbeError(value);assert.equal(typeof message,'string');assert.ok(!message.includes('SECRET'));}
});
test('opening model configuration renders test buttons but sends no test request',async()=>{
 const {createElement}=await import('react');const {renderToStaticMarkup}=await import('react-dom/server');const {ModelConnectionDialog}=await server.ssrLoadModule('/src/components/shared/ModelConnectionDialog.tsx');const {ModelEntryDialog}=await server.ssrLoadModule('/src/components/shared/ModelEntryDialog.tsx');let calls=0;const onTest=async()=>{calls++;return {latencyMs:1};};
 const connection={id:'c',name:'LAN',protocol:'openai',baseUrl:'http://localhost:1234',auth:'none',apiKey:''};const base={busy:false,error:'',onSave:async()=>{},onClose:()=>{},onTest};
 assert.match(renderToStaticMarkup(createElement(ModelConnectionDialog,{...base,initial:connection})),/>Test connection</);assert.match(renderToStaticMarkup(createElement(ModelEntryDialog,{...base,catalog:{connections:[connection],models:[],defaultModelId:null},onAddConnection:()=>{}})),/>Test model</);assert.equal(calls,0);
});
