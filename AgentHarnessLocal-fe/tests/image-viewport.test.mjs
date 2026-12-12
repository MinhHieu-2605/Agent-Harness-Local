import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer} from 'vite';
test('zoom giữ điểm dưới con trỏ, có giới hạn và pan dùng pixel viewport',async()=>{
 const server=await createServer({server:{middlewareMode:true,ws:false,hmr:false},appType:'custom'});
 try{const {zoomImage,panImage}=await server.ssrLoadModule('/src/core/utils/imageViewport.util.ts');
 const before={scale:1,x:20,y:-10},point={x:120,y:90};const after=zoomImage(before,point,-120);
 assert.ok(after.scale>1);assert.ok(Math.abs((point.x-before.x)/before.scale-(point.x-after.x)/after.scale)<1e-8);assert.ok(Math.abs((point.y-before.y)/before.scale-(point.y-after.y)/after.scale)<1e-8);
 assert.equal(zoomImage({scale:20,x:0,y:0},point,-999999).scale,20);assert.equal(zoomImage({scale:0.1,x:0,y:0},point,999999).scale,0.1);
 assert.deepEqual(panImage(after,30,-20),{scale:after.scale,x:after.x+30,y:after.y-20});
 }finally{await server.close();}
});
