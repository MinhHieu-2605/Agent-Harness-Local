import assert from 'node:assert/strict';
import {test,before,after} from 'node:test';
import {createServer} from 'vite';
let server;before(async()=>{server=await createServer({server:{middlewareMode:true,ws:false,hmr:false},appType:'custom'});});after(async()=>server?.close());
test('content height ignores unused terminal rows but retains newline cursor, wrapped rows and scrollback',async()=>{
 const {terminalContentRows}=await server.ssrLoadModule('/src/core/utils/terminalContent.util.ts');
 const buffer=(lines,cursorY=0,baseY=0,length=24)=>({baseY,cursorY,length,getLine:index=>({translateToString:()=>lines[index]??''})});
 assert.equal(terminalContentRows(buffer([])),1);
 assert.equal(terminalContentRows(buffer(['hello'],1)),2);
 assert.equal(terminalContentRows(buffer(['wrapped','wrapped','tail'],2)),3);
 assert.equal(terminalContentRows(buffer(['head','','','','','last'])),6);
 assert.equal(terminalContentRows(buffer([],4,100,124)),105);
 assert.equal(terminalContentRows(buffer([],9,3990,4000)),300);
});
