import assert from 'node:assert/strict';
import {before,after,test} from 'node:test';
import {createServer} from 'vite';
let server;before(async()=>{server=await createServer({server:{middlewareMode:true,ws:false,hmr:false}});});after(async()=>server?.close());
test('FPS preference accepts only supported numeric values and migrates old settings to60',async()=>{
 const {normalizeAppearance}=await server.ssrLoadModule('/src/core/utils/appearance.util.ts');
 for(const fps of [30,60,120])assert.equal(normalizeAppearance({frameRate:fps}).frameRate,fps);
 for(const fps of [undefined,0,144,'120',null,NaN])assert.equal(normalizeAppearance({frameRate:fps}).frameRate,60);
});
function platform(){let seq=0;const pending=new Map();return{pending,request:fn=>{pending.set(++seq,fn);return seq;},cancel:id=>pending.delete(id),errors:[],report(error){this.errors.push(error);},tick(t){const jobs=[...pending.values()];pending.clear();for(const job of jobs)job(t);}};}
test('frame queue paces30/60/120 targets under60/144Hz and preserves wall-clock timestamps',async()=>{
 const {createFrameScheduler}=await server.ssrLoadModule('/src/core/utils/frameScheduler.util.ts');
 for(const hz of [60,144])for(const target of [30,60,120]){const p=platform(),clock=createFrameScheduler(p,target),times=[];const paint=t=>{times.push(t);clock.request(paint);};clock.request(paint);for(let t=0;t<1000;t+=1000/hz)p.tick(t);assert.ok(Math.abs(times.length-Math.min(target,hz))<=1,`${hz}/${target}: ${times.length}`);assert.ok(times.every((t,i)=>i===0||t>times[i-1]));clock.dispose();assert.equal(p.pending.size,0);}
});
test('callback cancellation, next-frame reentrancy and error isolation work without idle ticks',async()=>{
 const {createFrameScheduler}=await server.ssrLoadModule('/src/core/utils/frameScheduler.util.ts');
 const p=platform(),clock=createFrameScheduler(p,60),seen=[];const id=clock.request(()=>seen.push('cancelled'));clock.cancel(id);assert.equal(p.pending.size,0);
 clock.request(()=>{seen.push('first');clock.request(()=>seen.push('next'));});clock.request(()=>{throw Error('isolated');});const cancelled=clock.request(()=>seen.push('also-cancelled'));clock.request(()=>seen.push('last'));clock.cancel(cancelled);
 p.tick(0);assert.deepEqual(seen,['first','last']);assert.equal(p.errors.length,1);p.tick(17);assert.deepEqual(seen,['first','last','next']);assert.equal(p.pending.size,0);
 clock.request(()=>seen.push('updated'));clock.setFrameRate(30);p.tick(25);assert.equal(seen.at(-1),'next');p.tick(51);assert.equal(seen.at(-1),'updated');clock.dispose();
});
test('settings exposes three FPS choices with the saved selection',async()=>{
 const React=await import('react'),{renderToStaticMarkup}=await import('react-dom/server'),{FrameRateSettings}=await server.ssrLoadModule('/src/components/shared/FrameRateSettings.tsx');
 const html=renderToStaticMarkup(React.createElement(FrameRateSettings,{value:60,disabled:false,onChange:()=>{}}));
 assert.equal((html.match(/type="radio"/g)||[]).length,3);assert.match(html,/value="60"[^>]*checked=""|checked=""[^>]*value="60"/);for(const fps of [30,60,120])assert.ok(html.includes(`${fps} FPS`));
});
test('late startup preferences cannot overwrite a newer cross-window FPS update',async()=>{
 const previousWindow=globalThis.window,previousStorage=globalThis.localStorage;let initial,remote,onChange,reads=0,stop;
 globalThis.localStorage={setItem(){},getItem(){return null}};globalThis.window={addEventListener(){},removeEventListener(){},desktop:{storageBootstrap:()=>new Promise(resolve=>{if(++reads===1)initial=resolve;else remote=resolve;}),onPreferencesChanged:listener=>{onChange=listener;return()=>{};}}};
 try{const store=await server.ssrLoadModule('/src/core/stores/appearance.store.ts');stop=store.startAppearance();onChange();remote({settings:{frameRate:120}});await new Promise(resolve=>setTimeout(resolve,0));assert.equal(store.getAppearance().preferences.frameRate,120);initial({settings:{frameRate:60}});await new Promise(resolve=>setTimeout(resolve,0));assert.equal(store.getAppearance().preferences.frameRate,120);}finally{stop?.();globalThis.window=previousWindow;globalThis.localStorage=previousStorage;}
});
