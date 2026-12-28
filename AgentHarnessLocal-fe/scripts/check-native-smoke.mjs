// Real WebKit checks use an isolated data directory and a local HTTP fixture that rejects iframes.
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { nativeEnv } from './native-env.mjs';
const env=nativeEnv();
const build=spawnSync('cargo',['build','--manifest-path','src-tauri/Cargo.toml','--features','native-smoke'],{env,stdio:'inherit'});
if(build.status!==0)process.exit(build.status??1);
const data=mkdtempSync(path.join(tmpdir(),'ahl-native-smoke-'));
const probes=[],metrics=[];
const promptOnly = process.argv.includes('--prompt');
const promptRequests = [];
const promptCalls = [
 {name:'check_environment', arguments:{}},
 {name:'read_prompt_document', arguments:{item:'analysis'}},
 {name:'read_tool_catalog', arguments:{branch:'code'}},
 {name:'read_tool_guide', arguments:{branch:'code',tool:'record_intent'}},
];

const favicons={"/brand-a.png": "iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAGUlEQVR4nGN4JqfxnxLMMGrAqAGjBgwXAwBzmSsfIO9qgAAAAABJRU5ErkJggg==", "/brand-b.png": "iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAGUlEQVR4nGOQC3j2nxLMMGrAqAGjBgwXAwBGSVMfjn1p6AAAAABJRU5ErkJggg=="};
const server=createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost');
 if (promptOnly && req.method === 'POST' && url.pathname === '/api/chat') {
  let body = '';
  req.setEncoding('utf8');
  req.on('data', chunk => { body += chunk; });
  req.on('end', () => {
   const request = JSON.parse(body);
   const step = promptRequests.length % (promptCalls.length + 1);
   promptRequests.push(request);
   const message = step < promptCalls.length
    ? {role:'assistant', content:'', tool_calls:[{function:promptCalls[step]}]}
    : {role:'assistant', content:'Prompt smoke finished'};
   res.writeHead(200, {'Content-Type':'application/x-ndjson'});
   res.end(JSON.stringify({message, done:true})+'\n');
  });
  return;
 }
 if(favicons[url.pathname]){res.writeHead(200,{'Content-Type':'image/png'});res.end(Buffer.from(favicons[url.pathname],'base64'));return;}
 if(url.pathname==='/probe'){probes.push(Object.fromEntries(url.searchParams));res.end('ok');return;}
 if(url.pathname==='/metrics'){metrics.push(Object.fromEntries(url.searchParams));res.end('ok');return;}
 const name=url.pathname==='/b'?'B':'A';
 res.writeHead(200,{'Content-Type':'text/html','X-Frame-Options':'DENY','Content-Security-Policy':"frame-ancestors 'none'"});
 res.end(`<!doctype html><link rel="icon" href="/brand-${name.toLowerCase()}.png"><title>Apex Browser Fixture ${name}</title><style>body{font:24px system-ui;background:#eaf2ff;color:#123;padding:32px}div{padding:24px;background:white;border-radius:16px}@media(max-width:500px){body{background:#f4eaff}}</style><h1>Real browser ${name}</h1><div>This page blocks iframes and renders in the native preview.</div><a href="/b?phase=${url.searchParams.get('phase')}">Next page</a><script>
 const phase=new URLSearchParams(location.search).get('phase');const metric=()=>fetch('/metrics?'+new URLSearchParams({phase,width:innerWidth,height:innerHeight}));addEventListener('resize',metric);metric();
 const result=(command,value)=>fetch('/probe?'+new URLSearchParams({phase,command,result:value}));
 for(const command of ['storage_bootstrap','terminal_state','terminal_create']){if(window.__TAURI_INTERNALS__)window.__TAURI_INTERNALS__.invoke(command,{request:{shell:'bash',projectId:null}}).then(()=>result(command,'allowed'),()=>result(command,'denied'));else result(command,'unavailable');}
 </script>`);
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
function run(binary,environment){return new Promise(resolve=>{
 const process=spawn(binary,[],{env:environment});let stdout='',stderr='';
 process.stdout.on('data',data=>{stdout+=data});process.stderr.on('data',data=>{stderr+=data;if(String(data).includes('SMOKE_STAGE='))globalThis.process.stderr.write(data)});
 const timer=setTimeout(()=>process.kill('SIGTERM'),90000);
 process.on('error',error=>{clearTimeout(timer);resolve({status:1,stdout,stderr:String(error)})});
 process.on('close',(status,signal)=>{clearTimeout(timer);resolve({status,signal,stdout,stderr})});
});}
try{
 if (promptOnly) {
  for (const project of [false, true]) {
   const result = await run(path.join(env.CARGO_TARGET_DIR,'debug/agent-harness-local'), {
    ...env,
    AGENT_HARNESS_SMOKE_DATA:path.join(data, project ? 'project' : 'no-project'),
    AGENT_HARNESS_PROMPT_SMOKE_URL:`http://127.0.0.1:${server.address().port}`,
    ...(project ? {AGENT_HARNESS_PROMPT_SMOKE_PROJECT:'1'} : {}),
   });
   process.stdout.write(result.stdout);
   process.stderr.write(result.stderr);
   const line = result.stdout.split('\n').find(line => line.startsWith('NATIVE_SMOKE_RESULT='));
   if (result.status !== 0 || !line) throw new Error('Prompt smoke failed');
   const payload = JSON.parse(line.slice('NATIVE_SMOKE_RESULT='.length));
   if (!payload.ok || payload.promptProject !== project) throw new Error('Unexpected project state in prompt smoke');
  }
  if (promptRequests.length !== 10) throw new Error('Expected five model requests per prompt smoke turn');
  for (const [offset, project] of [[0, false], [5, true]]) {
   const system = promptRequests[offset].messages.find(message => message.role === 'system')?.content;
   if (!system?.startsWith('<system_prompt>')
      || !system.includes(`<project_selected>${project}</project_selected>`)
      || /<(document |mode id=|query_analysis|routing_contract)/.test(system)) {
    throw new Error('Unexpected initial system payload in prompt smoke');
   }
   const schemas = request => request.tools.map(tool => tool.function.name);
   const first = schemas(promptRequests[offset]);
   if (first.length !== 3 || !first.includes('check_environment') || !first.includes('read_prompt_document')
      || !first.includes('read_execution_memory')
      || schemas(promptRequests[offset+1]).includes('read_tool_catalog')
      || !schemas(promptRequests[offset+2]).includes('read_tool_catalog')
      || schemas(promptRequests[offset+2]).includes('read_tool_guide')
      || !schemas(promptRequests[offset+3]).includes('read_tool_guide')
      || !schemas(promptRequests[offset+4]).includes('record_intent')) {
    throw new Error('Unexpected prompt tool discovery order');
   }
  }
 } else {
 for(let phase=0;phase<2;phase++){
  const result=await run(path.join(env.CARGO_TARGET_DIR,'debug/agent-harness-local'),{...env,AGENT_HARNESS_SMOKE_DATA:data,AGENT_HARNESS_SMOKE_URL:`http://127.0.0.1:${server.address().port}/a?phase=${phase}`});
  process.stdout.write(result.stdout);process.stderr.write(result.stderr);
  const line=result.stdout.split('\n').find(line=>line.startsWith('NATIVE_SMOKE_RESULT='));
  if(result.status!==0||!line)throw new Error('Native WebKit check failed: '+JSON.stringify({status:result.status,signal:result.signal}));
  const payload=JSON.parse(line.slice('NATIVE_SMOKE_RESULT='.length));
  if(!payload.ok)throw new Error(payload.error);
  if(phase===1&&(payload.persistedDraft!=='Native restart persistence'||payload.persistedLanguage!=='vi'))throw new Error('Native preferences or draft lost on restart.');
  if(!['storage_bootstrap','terminal_state','terminal_create'].every(command=>probes.some(probe=>probe.phase===String(phase)&&probe.command===command&&['denied','unavailable'].includes(probe.result)))||probes.some(probe=>probe.result==='allowed'))throw new Error('Remote web content was not isolated from app IPC.');
  for(const target of [payload.browserViewport,{width:768,height:1024}])if(!metrics.some(metric=>metric.phase===String(phase)&&Math.abs(Number(metric.width)-target.width)<=3&&Math.abs(Number(metric.height)-target.height)<=3))throw new Error('Real website did not receive the logical device viewport: '+JSON.stringify({target,metrics}));
 }
 }
}finally{await new Promise(resolve=>server.close(resolve));rmSync(data,{recursive:true,force:true});}
