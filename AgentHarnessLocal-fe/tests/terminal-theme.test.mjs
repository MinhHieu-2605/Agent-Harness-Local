import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {test,before,after} from 'node:test';
import {createServer} from 'vite';
let server;before(async()=>{server=await createServer({server:{middlewareMode:true,ws:false,hmr:false}});});after(async()=>server?.close());
function luminance(hex){const rgb=hex.slice(1).match(/../g).map(v=>parseInt(v,16)/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4);return rgb[0]*0.2126+rgb[1]*0.7152+rgb[2]*0.0722;}
test('ANSI text remains readable on both light and dark Terminal backgrounds',async()=>{
 const {TERMINAL_THEME_TOKENS}=await server.ssrLoadModule('/src/config/terminal.config.ts');assert.ok(TERMINAL_THEME_TOKENS,'explicit ANSI palette must follow app theme');
 const css=readFileSync(new URL('../src/styles/tokens.css',import.meta.url),'utf8');const sections=css.split(':root[data-theme="light"]');
 const tokens=body=>Object.fromEntries([...body.matchAll(/(--[\w-]+):\s*(#[0-9A-Fa-f]{6});/g)].map(m=>[m[1],m[2]]));
 for(const [name,map] of [['dark',tokens(sections[0])],['light',{...tokens(sections[0]),...tokens(sections[1])}]]){
  const bg=luminance(map['--color-bg']);for(const [ansi,token] of Object.entries(TERMINAL_THEME_TOKENS)){if(['black','white','brightWhite'].includes(ansi))continue;const color=map[token];assert.ok(color,token);const value=luminance(color),ratio=(Math.max(bg,value)+0.05)/(Math.min(bg,value)+0.05);assert.ok(ratio>=4.5,`${name} ${ansi}: ${ratio}`);}
 }
});
