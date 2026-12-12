// Fixture isolée: le bridge ci-dessous garde toutes les écritures dans sa mémoire.
import {createElement} from 'react';
import {createRoot} from 'react-dom/client';
import {useChatSessions} from '../../src/core/hooks/useChatSessions.hook';
import {useWorkspaceFolder} from '../../src/core/hooks/useWorkspaceFolder.hook';
import {flushPendingStorage} from '../../src/core/services/sessionPersistence.service';
import type {DesktopBridge} from '../../src/config/folder.config';
import type {StoredSession} from '../../src/config/storage.config';
const assert = (condition: unknown, message: string) => { if (!condition) throw new Error(message); };
const waitFor = async (condition:()=>boolean) => { for(let count=0;count<200;count++){if(condition())return;await new Promise(resolve=>setTimeout(resolve,10));}throw new Error('Fixture timed out'); };
const body = (id:string):StoredSession => ({id,title:id,folderId:'p',pinned:false,draft:'saved draft',approvalMode:'ask',modelId:null,messages:[{id:'m',role:'user',content:'preserved history'}],attachments:[]});
const metadata = (session:StoredSession) => {const {draft,messages,attachments,expectedRevision,...value}=session;return value;};
const remoteRecords=new Map([['a',body('a')],['b',body('b')]]);
let storageChanged: ((id?:string)=>void)|undefined;
let releaseProject!:()=>void;
let projectPending=false;let aAttempts=0;
const reads:string[]=[];const saved:StoredSession[]=[];const deletes:string[]=[];const reopens:string[]=[];const branches:string[]=[];
let releaseA!:(session:StoredSession)=>void, releaseB!:(session:StoredSession)=>void;
let bAttempts=0;
window.desktop={
 storageBootstrap:async()=>({folders:[{id:'p',title:'Project'},{id:'q',title:'Other project'}],sessions:[...remoteRecords.values()].map(metadata),activeSessionId:'a',activeProjectId:'p',settings:{}}),
 loadSession:async(id:string)=>{reads.push(id);if(id==='a'){if(++aAttempts===1)return new Promise(resolve=>releaseA=resolve);return remoteRecords.get(id)!;}if(++bAttempts===1)throw new Error('corrupt body');return new Promise(resolve=>releaseB=resolve);},
 saveSession:async(session:StoredSession)=>{
  if ((remoteRecords.get(session.id)?.revision??0)!==session.expectedRevision) throw new Error('revision conflict');
  saved.push(session);remoteRecords.set(session.id,session);return {revision:session.revision!};
 },deleteSession:async(id:string)=>{deletes.push(id);remoteRecords.delete(id);},saveState:async()=>{},
 saveProject:async()=>{if(projectPending)await new Promise<void>(resolve=>releaseProject=resolve);},
 onStorageChanged:(callback:(id?:string)=>void)=>{storageChanged=callback;return()=>{storageChanged=undefined;};},
 reopenProject:async(id:string)=>{reopens.push(id);return {name:'root',workspaceId:'capability',entries:[{kind:'directory',relativePath:'child',loaded:false}]};},
 listDirectory:async(request:{relativePath:string})=>{branches.push(request.relativePath);return {entries:[{kind:'file',relativePath:'child/file.ts'}]};},
} as unknown as DesktopBridge;
let chat!:ReturnType<typeof useChatSessions>, workspace!:ReturnType<typeof useWorkspaceFolder>;
function Probe(){chat=useChatSessions();workspace=useWorkspaceFolder();return createElement('span',null,'isolated persistence test');}
createRoot(document.getElementById('root')!).render(createElement(Probe));
(window as unknown as {storageTest:Promise<string>}).storageTest=(async()=>{
 await waitFor(()=>reads.length===1&&!!workspace.root);
 assert(reads.join(',')==='a','startup must hydrate only selected session');assert(saved.length===0,'metadata must never be saved as empty body');
 assert(reopens.join(',')==='p','startup must reopen only active project');assert(branches.length===0,'startup must not recursively scan directory trees');
 chat.setDraft('typed while loading','a');releaseA(body('a'));
 await waitFor(()=>chat.sessions.find(item=>item.id==='a')?.draft==='typed while loading');
 assert(chat.sessions.find(item=>item.id==='a')?.messages[0].content==='preserved history','typing during hydrate must retain saved messages');
 await flushPendingStorage();assert(saved.at(-1)?.draft==='typed while loading','close flush must save latest draft');assert(saved.at(-1)?.messages.length===1,'close flush must retain message history');
 chat.selectSession('b');await waitFor(()=>chat.storageError==='corrupt body');await flushPendingStorage();assert(saved.every(item=>item.id==='a'),'failed hydration must never overwrite body');
 chat.selectSession('b');await waitFor(()=>!!releaseB);chat.deleteSession('b');releaseB(body('b'));await waitFor(()=>deletes.includes('b'));await new Promise(resolve=>setTimeout(resolve,30));
 assert(!chat.sessions.some(item=>item.id==='b'),'late hydration must not resurrect deleted session');
 await workspace.loadBranch('root/child');await waitFor(()=>workspace.root?.children[0]?.kind==='directory'&&workspace.root.children[0].children.length===1);
 assert(branches.join(',')==='child','directory children must load only on explicit expansion');

 chat.setDraft('local conflicting draft','a');await waitFor(()=>chat.sessions.find(item=>item.id==='a')?.draft==='local conflicting draft');
 const remote=remoteRecords.get('a')!;remoteRecords.set('a',{...remote,revision:(remote.revision??0)+1,draft:'other window draft'});
 let conflicted=false;try{await flushPendingStorage();}catch{conflicted=true;}
 assert(conflicted&&chat.storageError!==null,'stale revision must fail rather than overwrite remote content');
 await waitFor(()=>chat.conflictSessionIds.includes('a'));
 const recoveredId=chat.saveAsNewSession('a');await waitFor(()=>chat.activeSessionId===recoveredId);await flushPendingStorage();
 assert(remoteRecords.get('a')?.draft==='other window draft','recovery must preserve remote original');assert(remoteRecords.get(recoveredId!)?.draft==='local conflicting draft','recovery must save local content under new identity');
 chat.selectSession('a');await waitFor(()=>chat.sessionContext('a').session?.draft==='other window draft');
 const branchId=chat.branchSession('a');await waitFor(()=>chat.activeSessionId===branchId);await flushPendingStorage();assert(remoteRecords.has(branchId!),'a branch from a revisioned body must begin at revision zero');
 chat.selectSession('a');await waitFor(()=>chat.activeSessionId==='a');
 chat.setDraft('unsaved before remote delete','a');await waitFor(()=>chat.sessions.find(item=>item.id==='a')?.draft==='unsaved before remote delete');
 remoteRecords.delete('a');storageChanged?.();await waitFor(()=>!chat.sessions.some(item=>item.id==='a'));await flushPendingStorage();
 assert([...remoteRecords.values()].some(item=>item.id!=='a'&&item.draft==='unsaved before remote delete'),'remote delete must recover local edits and remove tombstoned retry');
 projectPending=true;chat.renameFolder('p','Pending local project title');await waitFor(()=>!!releaseProject);storageChanged?.();
 await new Promise(resolve=>setTimeout(resolve,40));assert(chat.folders.find(item=>item.id==='p')?.title==='Pending local project title','remote metadata must not overwrite pending project rename');releaseProject();await flushPendingStorage();
 const pendingNew=chat.createSession();chat.setDraft('brand new unsaved chat',pendingNew);await waitFor(()=>chat.sessions.some(item=>item.id===pendingNew&&item.draft==='brand new unsaved chat'));storageChanged?.();await new Promise(resolve=>setTimeout(resolve,40));assert(chat.sessions.some(item=>item.id===pendingNew),'unrelated metadata must not mistake a new unsaved chat for remote deletion');await flushPendingStorage();
 return 'PASS: lazy restore, queued edits, failed hydration, deletes, directory branches, CAS conflict recovery, remote delete recovery, pending project rename';
})();
