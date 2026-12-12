// Test-only native bridge; filesystem/capability enforcement has separate native tests.
import './window-controls-bridge';
const contents: Record<string,string> = {
  'src/App.tsx': 'export const title = "Hello from tree";\nexport function App() { return <main>{title}</main>; }\n' + Array.from({length:300},(_,i)=>`// Line ${i + 1}`).join('\n'),
  'icon.svg': '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 24 24"><script>document.documentElement.setAttribute("data-svg-executed","yes")</script><path fill="white" d="M3 10 12 3l9 7v11h-6v-7H9v7H3z"/></svg>',
  'config.json': '{\n  "name": "fixture-project"\n}\n',
};
window.desktop!.pickDirectory = async () => ({ name: 'fixture-project', workspaceId: 'test-workspace', entries: [{ relativePath:'src',kind:'directory' },{ relativePath:'src/App.tsx',kind:'file' },{ relativePath:'config.json',kind:'file' },{ relativePath:'icon.svg',kind:'file' },{ relativePath:'icon.png',kind:'file' }] });
const versions: Record<string, number> = {};
window.desktop!.readFile = async (request) => {
  const key = request.relativePath ?? '';
  if (key === 'icon.png') return {ok:true,content:'',size:68,encoding:'',image:{mime:'image/png',dataUrl:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aXioAAAAASUVORK5CYII='}};
  const content = contents[key];
  return content === undefined ? {ok:false,error:'This file no longer exists.'} : {ok:true,content,size:content.length,encoding:'utf-8',version:String(versions[request.relativePath ?? ''] ?? 1),...(key.endsWith('.svg')?{image:{mime:'image/svg+xml',dataUrl:`data:image/svg+xml,${encodeURIComponent(content)}`}}:{})};
};

window.desktop!.writeFile = async (request) => {
 const key = request.relativePath ?? '';
 if (request.expectedVersion !== String(versions[key] ?? 1)) return {ok:false,error:'File changed on disk. Reload before saving.'};
 contents[key] = request.content; versions[key] = (versions[key] ?? 1) + 1;
 return {ok:true,content:request.content,size:request.content.length,encoding:'utf-8',version:String(versions[key])};
};
