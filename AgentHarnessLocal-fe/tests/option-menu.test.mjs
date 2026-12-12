import assert from 'node:assert/strict';
import {before,after,test} from 'node:test';
import {createServer} from 'vite';
let server;
before(async()=>{server=await createServer({server:{middlewareMode:true,ws:false,hmr:false}});});after(async()=>server.close());
test('selecting a form option closes before its value updates, without exit animation or form scrolling',async()=>{
 const {commitOptionMenu,prepareOptionMenu}=await server.ssrLoadModule('/src/effects/optionMenu.effect.ts');
 const previous=globalThis.getComputedStyle,steps=[];
 const menu={dataset:{},matches:()=>true,hidePopover(){assert.equal(this.dataset.committing,'true');steps.push('hidden');}};
 const trigger={focus(options){assert.deepEqual(options,{preventScroll:true});steps.push('focus');}};
 globalThis.getComputedStyle=element=>{assert.equal(element,menu);assert.equal(menu.dataset.committing,'true');steps.push('style');return {transitionProperty:'none'};};
 try{commitOptionMenu(menu,trigger);steps.push('value updated');assert.deepEqual(steps,['style','hidden','focus','value updated']);assert.equal(menu.dataset.committing,'true');prepareOptionMenu(menu);assert.equal(menu.dataset.committing,undefined);commitOptionMenu(null,null);}finally{globalThis.getComputedStyle=previous;}
});
