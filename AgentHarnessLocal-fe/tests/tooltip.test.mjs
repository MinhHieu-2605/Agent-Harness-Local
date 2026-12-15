import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile,readdir} from 'node:fs/promises';
import path from 'node:path';

test('UI không dùng title tooltip hệ thống; giữ title props của dialog',async()=>{
 async function scan(dir){for(const entry of await readdir(dir,{withFileTypes:true})){const file=path.join(dir,entry.name);if(entry.isDirectory())await scan(file);else if(file.endsWith('.tsx')){const text=await readFile(file,'utf8');assert.doesNotMatch(text.replace(/<(?:SelectField|ChatSection|EditValueDialog|SettingsFormDialog|ConfirmDeleteDialog|ConnectionNoticeDialog)\s/g, '<Allowed title-prop ').replace(/<Allowed title-prop [^>]*>/gs, ''),/\stitle=/,file);}}}
 await scan('src/components');await scan('src/layouts');
});

test('tooltip nằm phía trên icon, chỉ lật xuống khi sát mép trên',async()=>{
 const {createServer}=await import('vite');const server=await createServer({server:{middlewareMode:true,ws:false,hmr:false},appType:'custom'});
 try{const {getTooltipPosition}=await server.ssrLoadModule('/src/core/utils/tooltipPosition.util.ts');
 assert.deepEqual(getTooltipPosition({left:100,top:100,bottom:128,width:28},{width:140,height:36},{width:800,height:600}),{x:44,y:56});
 assert.deepEqual(getTooltipPosition({left:780,top:4,bottom:32,width:20},{width:140,height:36},{width:800,height:600}),{x:648,y:40});
 }finally{await server.close();}
});
