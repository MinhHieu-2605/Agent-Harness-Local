import assert from 'node:assert/strict';import {before,after,test} from 'node:test';import {createServer} from 'vite';let server;
before(async()=>{server=await createServer({server:{middlewareMode:true,ws:false,hmr:false}});});after(async()=>server?.close());
test('motion preference migrates old data, validates choices and honors reduced-motion OS setting',async()=>{
 const {normalizeAppearance}=await server.ssrLoadModule('/src/core/utils/appearance.util.ts');const {resolveMotion}=await server.ssrLoadModule('/src/core/utils/motion.util.ts');
 assert.equal(normalizeAppearance({}).motion,'full');assert.equal(normalizeAppearance({motion:'fake'}).motion,'full');for(const value of ['full','reduced','off'])assert.equal(normalizeAppearance({motion:value}).motion,value);
 assert.equal(resolveMotion('full',true),'reduced');assert.equal(resolveMotion('off',true),'off');assert.equal(resolveMotion('full',false),'full');
});
test('full motion moves surfaces; reduced only fades, opening/closing end in the correct state',async()=>{
 const {motionFrames}=await server.ssrLoadModule('/src/core/utils/motion.util.ts');
 const full=motionFrames('full','enter','translateX(-8px)');assert.equal(full[0].opacity,0);assert.equal(full[1].opacity,1);assert.equal(full[1].transform,'none');
 const close=motionFrames('full','exit','translateY(8px)');assert.equal(close.at(-1).opacity,0);
 const reduced=motionFrames('reduced','enter','translateY(8px)');assert.ok(reduced.every(frame=>frame.transform==='none'));assert.deepEqual(motionFrames('off','enter','none'),[]);
});
test('motion duration handles CSS minification from180ms to .18s',async()=>{
 const {motionDuration}=await server.ssrLoadModule('/src/core/utils/motion.util.ts');assert.equal(motionDuration('180ms'),180);assert.equal(motionDuration('.18s'),180);assert.equal(motionDuration('0s'),0);assert.equal(motionDuration('-1s'),0);assert.equal(motionDuration('bad'),0);
});
test('animation completion uses actual state even when engine finished promise is unresolved',async()=>{
 const request=globalThis.requestAnimationFrame,cancel=globalThis.cancelAnimationFrame;const jobs=new Map();let id=0;globalThis.requestAnimationFrame=fn=>{jobs.set(++id,fn);return id;};globalThis.cancelAnimationFrame=value=>jobs.delete(value);
 class StubAnimation extends EventTarget {playState='running';finished=new Promise(()=>{});}
 try{const {waitUiAnimation}=await server.ssrLoadModule('/src/effects/uiAnimationCompletion.effect.ts');const animation=new StubAnimation();const result=waitUiAnimation(animation);assert.equal(waitUiAnimation(animation),result);animation.playState='finished';const callbacks=[...jobs.values()];jobs.clear();for(const fn of callbacks)fn(200);assert.equal(await result,'finished');assert.equal(jobs.size,0);animation.playState='running';const second=waitUiAnimation(animation);assert.notEqual(second,result);animation.playState='idle';animation.dispatchEvent(new Event('cancel'));assert.equal(await second,'cancelled');assert.equal(jobs.size,0);}finally{globalThis.requestAnimationFrame=request;globalThis.cancelAnimationFrame=cancel;}
});
