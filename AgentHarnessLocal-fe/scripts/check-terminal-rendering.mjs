import {spawn,spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {nativeEnv} from './native-env.mjs';
const env=nativeEnv(),build=spawnSync('cargo',['build','--manifest-path','src-tauri/Cargo.toml','--features','native-smoke'],{env,stdio:'inherit'});if(build.status!==0)process.exit(build.status??1);
const data=mkdtempSync(path.join(tmpdir(),'apex-terminal-rendering-'));
try{await new Promise((resolve,reject)=>{const app=spawn(path.join(env.CARGO_TARGET_DIR,'debug/agent-harness-local'),[],{env:{...env,AGENT_HARNESS_SMOKE_RENDERING:'1',AGENT_HARNESS_SMOKE_DATA:data}});app.stdout.pipe(process.stdout);app.stderr.pipe(process.stderr);const timer=setTimeout(()=>app.kill('SIGTERM'),30000);app.on('close',code=>{clearTimeout(timer);code===0?resolve():reject(Error('Terminal rendering failed: '+code));});});}finally{rmSync(data,{recursive:true,force:true});}
