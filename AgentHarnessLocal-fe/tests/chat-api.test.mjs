import assert from 'node:assert/strict';import {test,before,after} from 'node:test';import {createServer} from 'vite';
let server;before(async()=>{server=await createServer({server:{middlewareMode:true,ws:false,hmr:false}});});after(async()=>server.close());
test('dismissing a Colab connection error leaves the draft and permits a new notice on retry', async () => {
 const {ChatCoordinator}=await server.ssrLoadModule('/src/core/services/chatCoordinator.service.ts');
 const session={id:'s',draft:'Keep this draft',modelId:'m',messages:[],attachments:[]};
 const controller=new ChatCoordinator({
  begin:async()=>{throw {code:'colab_disconnected'}}, generate:async()=>{}, cancel:async()=>{}, release:async()=>{},
 },{get:()=>session,model:()=>({id:'m'}),flush:async()=>{},commit:async()=>assert.fail('must keep the original draft')});
 await controller.send('s');
 assert.equal(controller.getState('s').errorCode,'colab_disconnected');
 controller.dismissError('s','colab_disconnected');
 assert.equal(controller.getState('s').error,'');
 assert.equal(session.draft,'Keep this draft');
 await controller.send('s');
 assert.equal(controller.getState('s').errorCode,'colab_disconnected');
});
test('chat coordinator reserves before consuming the draft and saves the real model response',async()=>{
 const {ChatCoordinator}=await server.ssrLoadModule('/src/core/services/chatCoordinator.service.ts');const calls=[];let session={id:'s',title:'Chat',draft:'Hello',modelId:'m',thinking:false,codeMode:true,messages:[],attachments:[]};
 const api={begin:async r=>{calls.push('begin');assert.equal(session.draft,'Hello');assert.equal(r.modelId,'m');},generate:async()=>{calls.push('generate');assert.equal(session.draft,'');assert.equal(session.messages[0].content,'Hello');assert.equal(session.messages[0].codeMode,true);return {content:'Real reply',thinkingMs:2345,modelId:'manual-id',modelName:'My model'};},cancel:async()=>{},release:async()=>{calls.push('release');}};
 const port={get:()=>session,model:()=>({id:'m',name:'Model'}),flush:async()=>calls.push('flush'),commit:async value=>{session=value;calls.push('save');}};
 const controller=new ChatCoordinator(api,port);assert.equal(await controller.send('s'),true);assert.equal(session.messages.at(-1).role,'assistant');assert.equal(session.messages.at(-1).content,'Real reply');assert.equal(session.messages.at(-1).thinkingMs,2345);assert.equal(session.codeMode,true);assert.deepEqual(calls,['flush','begin','save','generate','save','release']);
});
test('API failure keeps user message; retry sends the same history without duplicating it',async()=>{
 const {ChatCoordinator}=await server.ssrLoadModule('/src/core/services/chatCoordinator.service.ts');let session={id:'s',draft:'/code typed literally',modelId:'m',messages:[],attachments:[]},attempts=0;
 const api={begin:async()=>{},generate:async()=>{if(!attempts++)throw {code:'network'};return {content:'Recovered',modelId:'m',modelName:'Model'};},cancel:async()=>{},release:async()=>{}};
 const controller=new ChatCoordinator(api,{get:()=>session,model:()=>({id:'m',name:'Model'}),flush:async()=>{},commit:async value=>{session=value;}});
 assert.equal(await controller.send('s'),false);assert.equal(session.messages.length,1);const original=session.messages[0];assert.equal(original.content,'/code typed literally');assert.equal(original.codeMode,false);session={...session,codeMode:true};assert.ok(controller.getState('s').error);assert.equal(await controller.send('s',true),true);assert.equal(session.messages.filter(m=>m.role==='user').length,1);assert.equal(session.messages[0],original);assert.equal(session.messages.at(-1).content,'Recovered');
});
test('busy lease never consumes the draft, cancellation ignores a late response and double Send is blocked',async()=>{
 const {ChatCoordinator}=await server.ssrLoadModule('/src/core/services/chatCoordinator.service.ts');let session={id:'s',draft:'Hello',modelId:'m',messages:[],attachments:[]};const port={get:()=>session,model:()=>({id:'m'}),flush:async()=>{},commit:async value=>{session=value;}};
 const busy=new ChatCoordinator({begin:async()=>{throw {code:'busy'};},generate:async()=>{},cancel:async()=>{},release:async()=>{}},port);await busy.send('s');assert.equal(session.draft,'Hello');assert.equal(session.messages.length,0);
 let release;const gate=new Promise(r=>{release=r;});const controller=new ChatCoordinator({begin:async()=>{},generate:()=>gate,cancel:async()=>{},release:async()=>{}},port);const pending=controller.send('s');for(let i=0;i<10&&!session.messages.length;i++)await Promise.resolve();assert.equal(await controller.send('s'),false);await controller.cancel('s');release({content:'Too late',modelId:'m',modelName:'Model'});await pending;assert.equal(session.messages.length,1);assert.equal(session.messages[0].role,'user');
});
test('reply goes back to its original session and deletion prevents a late assistant from reviving a chat',async()=>{
 const {ChatCoordinator}=await server.ssrLoadModule('/src/core/services/chatCoordinator.service.ts');let sessions=new Map([['a',{id:'a',draft:'A',modelId:'m',messages:[],attachments:[]}],['b',{id:'b',draft:'B',modelId:'m',messages:[],attachments:[]}]]);let release;
 const api={begin:async()=>{},generate:()=>new Promise(resolve=>{release=resolve;}),cancel:async()=>{},release:async()=>{}};const controller=new ChatCoordinator(api,{get:id=>sessions.get(id),model:()=>({id:'m'}),flush:async()=>{},commit:async value=>{if(!sessions.has(value.id))throw {code:'session'};sessions.set(value.id,value);}});
 const pending=controller.send('a');for(let i=0;i<20&&!release;i++)await Promise.resolve();assert.equal(sessions.get('b').draft,'B');sessions.delete('a');release({content:'Late',modelId:'m',modelName:'Model'});assert.equal(await pending,false);assert.equal(sessions.has('a'),false);assert.equal(sessions.get('b').messages.length,0);
});
test('binary attachments and persistence failure keep the original draft and never call the model',async()=>{
 const {ChatCoordinator}=await server.ssrLoadModule('/src/core/services/chatCoordinator.service.ts');let calls=0,session={id:'s',draft:'Keep me',modelId:'m',messages:[],attachments:[{id:'file',files:[new File([new Uint8Array([0,255])],'binary.png')]}]};
 const controller=new ChatCoordinator({begin:async()=>{calls++;},generate:async()=>{throw Error('must not send');},cancel:async()=>{},release:async()=>{}},{get:()=>session,model:()=>({id:'m'}),flush:async()=>{throw {code:'storage'};},commit:async v=>{session=v;}});assert.equal(await controller.send('s'),false);assert.equal(session.draft,'Keep me');assert.equal(calls,0);session={...session,attachments:[]};assert.equal(await controller.send('s'),false);assert.equal(session.draft,'Keep me');assert.equal(calls,0);
});
test('stream previews arrive before completion, reject stale requests and Stop preserves the authoritative partial before Retry',async()=>{
 const {ChatCoordinator}=await server.ssrLoadModule('/src/core/services/chatCoordinator.service.ts');let session={id:'s',draft:'Hello',modelId:'m',messages:[],attachments:[]},request,complete,started,attempt=0;let ready=new Promise(r=>started=r);
 const partial=sequence=>({sessionId:'s',requestId:request,sequence,content:sequence===1?'Xin':'Xin chào 🌍',thinking:'Reasoning',modelId:'m',modelName:'Model'});
 const api={begin:async r=>{request=r.requestId;},generate:async()=>{if(attempt++)return {content:'Complete answer',modelId:'m',modelName:'Model'};started();return new Promise(resolve=>complete=resolve);},cancel:async()=>partial(2),release:async()=>{}};
 const controller=new ChatCoordinator(api,{get:()=>session,model:()=>({id:'m'}),flush:async()=>{},commit:async value=>{session=value;}});const pending=controller.send('s');await ready;
 controller.acceptDelta(partial(1));assert.equal(controller.getState('s').partial.content,'Xin');assert.equal(session.messages.length,1);
 controller.acceptDelta({...partial(99),requestId:'old'});controller.acceptDelta(partial(0));assert.equal(controller.getState('s').partial.sequence,1);
 await controller.cancel('s');complete({content:'Late complete must be ignored',modelId:'m',modelName:'Model'});assert.equal(await pending,false);
 assert.equal(session.messages.at(-1).content,'Xin chào 🌍');assert.equal(session.messages.at(-1).thinking,'Reasoning');assert.equal(session.messages.at(-1).interrupted,true);
 controller.acceptDelta(partial(100));assert.equal(controller.getState('s').partial,undefined);
 assert.equal(await controller.send('s',true),true);assert.equal(session.messages.length,3);assert.equal(session.messages[0].role,'user');assert.equal(session.messages[1].content,'Xin chào 🌍');assert.equal(session.messages.at(-1).content,'Complete answer');assert.equal(session.messages.at(-1).interrupted,false);
});
test('regenerate preserves the old answer on failure, replaces it on success and saves message times',async()=>{
 const {ChatCoordinator}=await server.ssrLoadModule('/src/core/services/chatCoordinator.service.ts');let session={id:'s',draft:'Hello',modelId:'m',messages:[],attachments:[]},fail=false,regenerateId;
 const api={begin:async()=>{},generate:async(_s,_r,id)=>{regenerateId=id;if(fail)throw {code:'network'};return {content:id?'New answer':'Original',modelId:'m',modelName:'Model'};},cancel:async()=>{},release:async()=>{}};
 const controller=new ChatCoordinator(api,{get:()=>session,model:()=>({id:'m'}),flush:async()=>{},commit:async value=>{session=value;}});await controller.send('s');assert.ok(session.messages.every(m=>Number.isFinite(m.createdAt)));const original=session.messages.at(-1);fail=true;const retry=controller.send('s',true);assert.equal(controller.getState('s').replacingId,original.id);assert.equal(await retry,false);assert.equal(controller.getState('s').replacingId,undefined);assert.equal(session.messages.at(-1),original);assert.equal(regenerateId,original.id);fail=false;assert.equal(await controller.send('s',true),true);assert.equal(session.messages.length,2);assert.equal(session.messages.at(-1).content,'New answer');
});

test('Continue releases the stalled request and keeps its partial before starting a new request', async()=>{
 const {ChatCoordinator}=await server.ssrLoadModule('/src/core/services/chatCoordinator.service.ts');
 let session={id:'s',draft:'Hello',modelId:'m',thinking:true,messages:[],attachments:[]}, endStalled, ready;
 const firstRequest=new Promise(resolve=>{ready=resolve;});
 const events=[], requests=[];
 const api={
  begin:async request=>{requests.push(request);events.push('begin');},
  generate:async()=>requests.length===1?new Promise(resolve=>{endStalled=resolve;ready();}):{content:'Second half',modelId:'m',modelName:'Model'},
  cancel:async()=>{events.push('cancel');endStalled({content:'Late answer',modelId:'m',modelName:'Model'});return {sessionId:'s',requestId:requests[0].requestId,sequence:4,content:'First half',modelId:'m',modelName:'Model'};},
  release:async()=>{events.push('release');},
 };
 const controller=new ChatCoordinator(api,{get:()=>session,model:()=>({id:'m',name:'Model',thinking:true}),flush:async()=>{},commit:async value=>{session=value;}});
 const original=controller.send('s');await firstRequest;
 const continued=controller.resume('s');
 assert.equal(await controller.resume('s'),false);
 assert.equal(await original,false);
 assert.equal(await continued,true);
 assert.deepEqual(events,['begin','cancel','release','begin','release']);
 assert.notEqual(requests[0].requestId,requests[1].requestId);
 assert.deepEqual(requests.map(request=>request.thinking),[true,false]);
 assert.equal(session.thinking,true);
 assert.deepEqual(session.messages.map(message=>message.content),['Hello','First half','Second half']);
 assert.equal(session.messages[1].interrupted,true);
});

test('an SSH turn keeps the selected server through a tab change and an unavailable server preserves the draft', async () => {
 const {ChatCoordinator}=await server.ssrLoadModule('/src/core/services/chatCoordinator.service.ts');
 let session={id:'s',draft:'Read this server',modelId:'m',messages:[],attachments:[]};
 let selected='server-a',releaseFlush;
 const flushGate=new Promise(resolve=>{releaseFlush=resolve;});
 const begins=[];
 const controller=new ChatCoordinator({
  begin:async request=>{begins.push(request);},generate:async()=>({content:'Read complete',modelId:'m',modelName:'Model'}),
  cancel:async()=>{},release:async()=>{},
 },{get:()=>session,model:()=>({id:'m'}),flush:()=>flushGate,commit:async value=>{session=value;}});

 assert.equal(await controller.send('s',false,null),false);
 assert.equal(controller.getState('s').errorCode,'ssh_unavailable');
 assert.equal(session.draft,'Read this server');
 assert.equal(begins.length,0);
 const first=controller.send('s',false,selected);
 selected='server-b';
 releaseFlush();
 assert.equal(await first,true);
 assert.equal(begins[0].sshSessionId,'server-a');

 session={...session,draft:'Read a different server'};
 assert.equal(await controller.send('s',false,selected),true);
 assert.equal(begins[1].sshSessionId,'server-b');
});
