import {spawn,spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {nativeEnv} from './native-env.mjs';
const env=nativeEnv(),build=spawnSync('cargo',['build','--manifest-path','src-tauri/Cargo.toml','--features','native-smoke'],{env,stdio:'inherit'});if(build.status!==0)process.exit(build.status??1);
const data=mkdtempSync(path.join(tmpdir(),'apex-models-'));
try{for(let phase=0;phase<2;phase++)await new Promise((resolve,reject)=>{const app=spawn(path.join(env.CARGO_TARGET_DIR,'debug/agent-harness-local'),[],{env:{...env,AGENT_HARNESS_SMOKE_MODELS:'1',AGENT_HARNESS_SMOKE_DATA:data,AGENT_HARNESS_SMOKE_URL:phase?'models-restart':'models-initial'}});let stdout='';app.stdout.on('data',chunk=>{stdout+=chunk;process.stdout.write(chunk);});app.stderr.pipe(process.stderr);const timer=setTimeout(()=>app.kill('SIGTERM'),45000);app.on('close',code=>{clearTimeout(timer);const line=stdout.split('\n').find(line=>line.startsWith('NATIVE_SMOKE_RESULT='));if(code===0&&line&&JSON.parse(line.split('NATIVE_SMOKE_RESULT=')[1]).ok)resolve();else reject(Error('Native model settings failed: '+code));});});}finally{rmSync(data,{recursive:true,force:true});}
