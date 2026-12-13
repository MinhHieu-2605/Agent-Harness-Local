import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createServer } from 'vite';
let server, storage;
before(async () => { server = await createServer({ server: { middlewareMode: true, ws: false, hmr: false }, appType: 'custom' }); storage = await server.ssrLoadModule('/src/core/services/sessionPersistence.service.ts'); });
after(async () => { await server?.close(); });
const session = (id = 'one') => ({id, title:'Saved', folderId:null, pinned:false, draft:'draft', approvalMode:'ask', modelId:null, messages:[{id:'m',role:'user',content:'history'}], attachments:[]});
test('session files round trip real bytes including message attachments', async () => {
 const file = new File([new Uint8Array([0, 255, 10])], 'binary.dat', {type:'application/octet-stream',lastModified:123});
 const value = session(); value.messages[0].attachments = [{id:'a',name:'binary.dat',kind:'file',files:[file]}];
 const encoded = await storage.serializeSession(value); const decoded = storage.deserializeSession(JSON.parse(JSON.stringify(encoded)));
 assert.equal(decoded.messages[0].attachments[0].files[0].name, file.name);
 assert.equal(decoded.messages[0].attachments[0].files[0].lastModified,123);
 assert.deepEqual(new Uint8Array(await decoded.messages[0].attachments[0].files[0].arrayBuffer()),new Uint8Array([0,255,10]));
});
test('legacy saved Code Mode drafts migrate and explicit selections preserve literal text', async () => {
 const migrate = (draft, codeMode) => storage.deserializeSession({...session(), draft, codeMode});
 const legacy = migrate('/code Summarize this project');
 assert.equal(legacy.codeMode, true);
 assert.equal(legacy.draft, 'Summarize this project');
 assert.equal(migrate('/code').draft, '');
 assert.equal(migrate('/code').codeMode, true);
 const literal = migrate('/code literal', false);
 assert.equal(literal.codeMode, false);
 assert.equal(literal.draft, '/code literal');
 const ordinary = migrate('draft');
 assert.equal(ordinary.codeMode, false);
 const saved = await storage.serializeSession({...ordinary, draft:'/code typed later'});
 assert.equal(storage.deserializeSession(saved).draft, '/code typed later');
 assert.equal(storage.deserializeSession(saved).codeMode, false);
});
test('legacy Code Mode markers migrate only on user messages without an explicit mode', async () => {
 const value = session();
 value.messages = [
  {id:'1', role:'user', content:'/code Summarize'},
  {id:'2', role:'assistant', content:'/code Answer'},
  {id:'3', role:'user', content:'/code literal', codeMode:false},
  {id:'4', role:'user', content:'/code typed inside Code Mode', codeMode:true},
  {id:'5', role:'user', content:'/CODE ordinary'},
  {id:'6', role:'user', content:'/code\nordinary'},
 ];
 const decoded = storage.deserializeSession(value);
 const saved = await storage.serializeSession(decoded);
 assert.deepEqual(storage.deserializeSession(saved).messages, [
  {id:'1', role:'user', content:'Summarize', codeMode:true},
  ...value.messages.slice(1),
 ]);
});
test('debounced writes coalesce and deletes cannot be resurrected by late saves', async () => {
 const calls = []; let release; const first = new Promise(resolve => {release=resolve;});
 const queue = new storage.SessionPersistence({saveSession:async value => {calls.push(['save',value.draft]);await first;},deleteSession:async id => {calls.push(['delete',id]);}}, 10000);
 queue.schedule(session()); queue.schedule({...session(),draft:'latest'});
 const flush = queue.flush(); await new Promise(resolve=>setTimeout(resolve,0));
 const deletion = queue.delete('one'); queue.schedule({...session(),draft:'resurrect'}); release();
 await Promise.all([flush,deletion]); await queue.flush();
 assert.deepEqual(calls,[['save','latest'],['delete','one']]);
});
test('failed writes remain dirty and retry on flush', async () => {
 let attempts=0; const queue = new storage.SessionPersistence({saveSession:async()=>{if(++attempts===1)throw new Error('disk full');},deleteSession:async()=>{}},10000);
 queue.schedule(session()); await assert.rejects(queue.flush(),/disk full/); await queue.flush(); assert.equal(attempts,2);
});
test('a failed batch preserves every remaining session for retry', async () => {
 let fail=true; const saved=[];
 const queue = new storage.SessionPersistence({saveSession:async value=>{if(fail)throw new Error('offline');saved.push(value.id);},deleteSession:async()=>{}},10000);
 queue.schedule(session('one'));queue.schedule(session('two'));
 await assert.rejects(queue.flush(),/offline/);fail=false;await queue.flush();
 assert.deepEqual(saved,['one','two']);
});
test('in-flight bodies remain dirty until native save completes', async () => {
 let release;const blocked=new Promise(resolve=>release=resolve);
 const queue = new storage.SessionPersistence({saveSession:async()=>blocked,deleteSession:async()=>{}},10000);
 queue.schedule(session());const saving=queue.flush();await new Promise(resolve=>setTimeout(resolve,0));
 assert.equal(queue.isDirty('one'),true);release();await saving;assert.equal(queue.isDirty('one'),false);
});
test('failed deletes retry during close flush without restoring removed bodies', async () => {
 let attempts=0;const saved=[];
 const queue=new storage.SessionPersistence({saveSession:async value=>saved.push(value.id),deleteSession:async()=>{if(++attempts===1)throw new Error('busy');}},10000);
 queue.schedule(session());await assert.rejects(queue.delete('one'),/busy/);queue.schedule(session());await queue.flush();
 assert.equal(attempts,2);assert.deepEqual(saved,[]);
});
test('bootstrap shares metadata request across chat and workspace hooks without reading bodies', async () => {
 let calls=0; const value={folders:[],sessions:[{id:'metadata-only'}],activeSessionId:null,activeProjectId:null,settings:{}};
 const bridge={storageBootstrap:async()=>{calls++;return value;},loadSession:()=>assert.fail('must stay lazy')};
 const [one,two]=await Promise.all([storage.storageBootstrap(bridge),storage.storageBootstrap(bridge)]);
 assert.equal(calls,1);assert.equal(one,two);assert.equal(one.sessions[0].draft,undefined);
});
test('invalid attachment content rejects hydration instead of making empty placeholder files', () => {
 const value=session(); value.attachments=[{id:'a',name:'missing.txt',kind:'file',files:[{name:'missing.txt',type:'text/plain',lastModified:0}]}];
 assert.throws(()=>storage.deserializeSession(value),/invalid/);
});
test('pending project and selection writes join close flush and retry failures', async () => {
 const calls=[];let fail=true;
 await assert.rejects(storage.persistStorageMutation('project-test',async()=>{if(fail)throw new Error('project disk full');calls.push('project');}),/project disk full/);
 fail=false;await storage.flushPendingStorage();assert.deepEqual(calls,['project']);
});
test('CAS advances baseline after a slow save while newer edits retain original UI revision', async () => {
 const revisions=[];let release;const blocked=new Promise(resolve=>release=resolve);
 const queue=new storage.SessionPersistence({saveSession:async value=>{revisions.push([value.expectedRevision,value.revision]);if(revisions.length===1)await blocked;return {revision:value.revision};},deleteSession:async()=>{}},10000);
 queue.schedule({...session(),revision:4});const first=queue.flush();await new Promise(resolve=>setTimeout(resolve,0));queue.schedule({...session(),revision:4,draft:'newer'});release();await first;await queue.flush();
 assert.deepEqual(revisions,[[4,5],[5,6]]);queue.dispose();
});
test('conflicts retain local draft for recovery and cancelling removes stale retry', async () => {
 const queue=new storage.SessionPersistence({saveSession:async()=>{throw new Error('revision conflict');},deleteSession:async()=>{}},10000);
 queue.schedule({...session(),revision:2});await assert.rejects(queue.flush(),/changed in another window/);
 assert.equal(queue.pendingSession('one').draft,'draft');assert.equal(queue.conflictIds.includes('one'),true);
 queue.discard('one');await queue.flush();assert.equal(queue.isDirty('one'),false);queue.dispose();
});
test('close barrier drains a newer edit arriving during an awaited save', async () => {
 const drafts=[];let release;const blocked=new Promise(resolve=>release=resolve);
 const queue=new storage.SessionPersistence({saveSession:async value=>{drafts.push(value.draft);if(drafts.length===1)await blocked;},deleteSession:async()=>{}},10000);
 queue.schedule(session());const closing=storage.flushPendingStorage();await new Promise(resolve=>setTimeout(resolve,0));queue.schedule({...session(),draft:'arrived during close'});release();await closing;
 assert.deepEqual(drafts,['draft','arrived during close']);assert.equal(queue.isDirty('one'),false);queue.dispose();
});
