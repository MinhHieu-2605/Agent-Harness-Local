import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtemp,mkdir,writeFile,symlink,rm} from 'node:fs/promises';
import os from 'node:os';import path from 'node:path';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
test('native đọc UTF-8/UTF-16 từ capability và từ chối vượt root, symlink ngoài',async()=>{
 const {createFileAccess}=require('../desktop/file-access.cjs');
 const temp=await mkdtemp(path.join(os.tmpdir(),'agent-code-'));
 try{
  const root=path.join(temp,'repo');await mkdir(root);await writeFile(path.join(root,'main.ts'),'const answer = 42;\n');await writeFile(path.join(temp,'secret.txt'),'outside');await symlink(path.join(temp,'secret.txt'),path.join(root,'leak'));
  const access=createFileAccess();const workspaceId=await access.grantWorkspace(root);
  assert.equal((await access.read({workspaceId,relativePath:'main.ts'})).content,'const answer = 42;\n');
  for(const relativePath of ['../secret.txt',path.join(temp,'secret.txt'),'leak','..\\secret.txt'])await assert.rejects(()=>access.read({workspaceId,relativePath}));
  await assert.rejects(()=>access.read({workspaceId:'unknown',relativePath:'main.ts'}));
  const utf16=Buffer.concat([Buffer.from([255,254]),Buffer.from('Tiếng Việt','utf16le')]);await writeFile(path.join(root,'unicode.ps1'),utf16);
  assert.equal((await access.read({workspaceId,relativePath:'unicode.ps1'})).content,'Tiếng Việt');
  const picked=await access.grantFile(path.join(root,'main.ts'));assert.equal(picked.name,'main.ts');assert.equal((await access.read({fileId:picked.fileId})).content,'const answer = 42;\n');
 }finally{await rm(temp,{recursive:true,force:true});}
});
test('native từ chối binary, file quá lớn, thư mục và file đã xóa',async()=>{
 const {createFileAccess}=require('../desktop/file-access.cjs');const temp=await mkdtemp(path.join(os.tmpdir(),'agent-code-bounds-'));
 try{
  await writeFile(path.join(temp,'binary.bin'),Buffer.from([0,1,2]));await writeFile(path.join(temp,'large.txt'),Buffer.alloc(1048577,97));
  const access=createFileAccess();const workspaceId=await access.grantWorkspace(temp);
  await assert.rejects(()=>access.read({workspaceId,relativePath:'binary.bin'}),/binary/i);
  await assert.rejects(()=>access.read({workspaceId,relativePath:'large.txt'}),/large/i);
  await assert.rejects(()=>access.read({workspaceId,relativePath:'.'}));
  await assert.rejects(()=>access.read({workspaceId,relativePath:'missing.ts'}));
 }finally{await rm(temp,{recursive:true,force:true});}
});

test('native Save ghi thật, giữ BOM/CRLF/quyền thực thi, chặn conflict và vượt root',async()=>{
 const {createFileAccess}=require('../desktop/file-access.cjs');const {readFile,chmod,stat}=await import('node:fs/promises');
 const temp=await mkdtemp(path.join(os.tmpdir(),'agent-code-save-'));
 try{
  const root=path.join(temp,'repo');await mkdir(root);const filename=path.join(root,'script.ps1');
  await writeFile(filename,Buffer.concat([Buffer.from([255,254]),Buffer.from('old\r\nline\r\n','utf16le')]));await chmod(filename,0o755);
  const access=createFileAccess();const workspaceId=await access.grantWorkspace(root);const source={workspaceId,relativePath:'script.ps1'};
  const before=await access.read(source);assert.ok(before.version);
  const saved=await access.write({...source,content:'new\nline\n',expectedVersion:before.version});
  assert.equal(saved.content,'new\r\nline\r\n');assert.equal((await stat(filename)).mode&0o777,0o755);const bytes=await readFile(filename);assert.deepEqual([...bytes.subarray(0,2)],[255,254]);
  assert.equal((await access.read(source)).version,saved.version);
  await writeFile(filename,'external change');await assert.rejects(()=>access.write({...source,content:'overwrite',expectedVersion:saved.version}),/changed on disk/i);assert.equal(await readFile(filename,'utf8'),'external change');
  await assert.rejects(()=>access.write({workspaceId,relativePath:'../outside.txt',content:'escape',expectedVersion:saved.version}));
  const current=await access.read(source);await chmod(filename,0o444);await assert.rejects(()=>access.write({...source,content:'no',expectedVersion:current.version}));assert.equal(await readFile(filename,'utf8'),'external change');
 }finally{await rm(temp,{recursive:true,force:true});}
});


test('Save giữ mixed endings, ACL và từ chối tách hard link',async()=>{
 const {createFileAccess}=require('../desktop/file-access.cjs');const {readFile,link,readdir}=await import('node:fs/promises');
 const {execFileSync}=await import('node:child_process');const temp=await mkdtemp(path.join(os.tmpdir(),'agent-code-meta-'));
 try {
  const filename=path.join(temp,'mixed.ts');await writeFile(filename,'one\r\ntwo\nthree\r\nfour');
  execFileSync('setfacl',['-m','u:65534:r',filename]);
  const beforeAcl=execFileSync('getfacl',['-cp',filename],{encoding:'utf8'});
  const access=createFileAccess();const picked=await access.grantFile(filename);const source={fileId:picked.fileId};const before=await access.read(source);
  await access.write({...source,expectedVersion:before.version,content:'one\nchanged\nthree\nfour'});
  assert.equal(await readFile(filename,'utf8'),'one\r\nchanged\nthree\r\nfour');assert.equal(execFileSync('getfacl',['-cp',filename],{encoding:'utf8'}),beforeAcl);
  const concurrent=await access.read(source);
  const results=await Promise.allSettled([access.write({...source,expectedVersion:concurrent.version,content:'winner'}),access.write({...source,expectedVersion:concurrent.version,content:'loser'})]);
  assert.equal(results.filter(result=>result.status==='fulfilled').length,1);assert.equal(await readFile(filename,'utf8'),'winner');
  await writeFile(path.join(temp,'outside.txt'),'outside');await symlink(path.join(temp,'outside.txt'),path.join(temp,'shortcut'));
  const folderId=await access.grantWorkspace(path.join(temp));await assert.rejects(()=>access.write({workspaceId:folderId,relativePath:'../outside.txt',content:'bad',expectedVersion:'v1'}));
  assert.equal((await readdir(temp)).some(name=>name.startsWith('.agent-harness-')),false);
  await link(filename,path.join(temp,'alias.ts'));const current=await access.read(source);await assert.rejects(()=>access.write({...source,expectedVersion:current.version,content:'break link'}),/hard.link/i);
  assert.equal(await readFile(filename,'utf8'),'winner');
 }finally{await rm(temp,{recursive:true,force:true});}
});

test('native xem PNG/SVG bằng ảnh, chặn ghi raster và vẫn giữ biên root/size',async()=>{
 const {createFileAccess}=require('../desktop/file-access.cjs');const temp=await mkdtemp(path.join(os.tmpdir(),'agent-image-'));
 try{const root=path.join(temp,'repo');await mkdir(root);const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aXioAAAAASUVORK5CYII=','base64');await writeFile(path.join(root,'icon.PNG'),png);await writeFile(path.join(root,'icon.svg'),'<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0h4v4z"/></svg>');
 const access=createFileAccess(),workspaceId=await access.grantWorkspace(root);const result=await access.read({workspaceId,relativePath:'icon.PNG'});assert.equal(result.image.mime,'image/png');assert.deepEqual(Buffer.from(result.image.dataUrl.split(',')[1],'base64'),png);
 await assert.rejects(()=>access.write({workspaceId,relativePath:'icon.PNG',expectedVersion:result.version,content:'not an image'}),/image|raster/i);
 const svg=await access.read({workspaceId,relativePath:'icon.svg'});assert.equal(svg.image.mime,'image/svg+xml');assert.match(svg.content,/<svg/);
 await access.write({workspaceId,relativePath:'icon.svg',expectedVersion:svg.version,content:'<svg xmlns="http://www.w3.org/2000/svg"><circle r="4"/></svg>'});assert.match((await access.read({workspaceId,relativePath:'icon.svg'})).content,/<circle/);
 await writeFile(path.join(root,'medium.png'),Buffer.concat([png,Buffer.alloc(1024*1024)]));assert.equal((await access.read({workspaceId,relativePath:'medium.png'})).image.mime,'image/png');
 await writeFile(path.join(temp,'outside.png'),png);await symlink(path.join(temp,'outside.png'),path.join(root,'leak.png'));await assert.rejects(()=>access.read({workspaceId,relativePath:'leak.png'}));
 await writeFile(path.join(root,'huge.png'),Buffer.alloc(10*1024*1024+1));await assert.rejects(()=>access.read({workspaceId,relativePath:'huge.png'}),/large/i);
 }finally{await rm(temp,{recursive:true,force:true});}
});
