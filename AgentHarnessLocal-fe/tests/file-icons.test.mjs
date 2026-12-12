import assert from 'node:assert/strict';
import {after,before,test} from 'node:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';
let server,getFileIcon,FileTreeItem;
before(async()=>{server=await createServer({server:{middlewareMode:true,ws:false,hmr:false},appType:'custom'});({getFileIcon}=await server.ssrLoadModule('/src/core/utils/getFileIcon.util.ts'));({FileTreeItem}=await server.ssrLoadModule('/src/components/shared/FileTreeItem.tsx'));});
after(async()=>{await server?.close();});
test('nhận diện tên đặc biệt trước phần mở rộng, không phân biệt hoa thường',()=>{
 for(const [name,id] of Object.entries({'App.tsx':'file-react','page.JSX':'file-react','types.d.ts':'file-typescript','main.mjs':'file-javascript','script.py':'file-python','index.html':'file-html','styles.css':'file-css','start-servers.ps1':'file-powershell','backend.error.log':'file-log','package.json':'file-npm','package-lock.json':'file-npm','Dockerfile.dev':'file-docker','docker-compose.yml':'file-docker','.env.local':'file-config','.gitignore':'file-git','go.mod':'file-go','Cargo.toml':'file-rust','192605.pub':'file-key','192605':'file','unknown.xyz':'file','dir\\App.TSX':'file-react'}))assert.equal(getFileIcon(name),id,name);
});
test('dòng file dùng icon ngôn ngữ; file lạ và thư mục giữ icon dự phòng',()=>{
 const props={selectedPath:null,onSelect:()=>{}};
 const html=renderToStaticMarkup(createElement(FileTreeItem,{...props,node:{kind:'file',name:'App.tsx',path:'project/App.tsx'}}));
 assert.match(html,/icon--file-react/);assert.match(html,/viewBox="0 0 24 24"/);assert.match(html,/App.tsx/);
 const unknown=renderToStaticMarkup(createElement(FileTreeItem,{...props,node:{kind:'file',name:'unknown',path:'unknown'}}));assert.match(unknown,/icon--file /);
 const folder=renderToStaticMarkup(createElement(FileTreeItem,{...props,node:{kind:'directory',name:'src',path:'src',children:[]}}));assert.match(folder,/icon--folder /);
});
