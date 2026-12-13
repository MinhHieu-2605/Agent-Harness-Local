import assert from 'node:assert/strict';
import {after,before,test} from 'node:test';
import {createServer} from 'vite';
let server;
before(async()=>{server=await createServer({server:{middlewareMode:true}})});
after(async()=>{await server?.close()});
test('Settings section lookup defaults safely and preserves valid IDs',async()=>{
 const {getSettingsSection}=await server.ssrLoadModule('/src/core/utils/settings.util.ts');
 assert.equal(getSettingsSection(null).id,'general');
 assert.equal(getSettingsSection('unknown').id,'general');
 assert.equal(getSettingsSection('appearance').label,'Appearance');
});
test('Settings sidebar renders grouped searchable navigation, no chat or archive actions',async()=>{
 const {createElement}=await import('react');const {renderToStaticMarkup}=await import('react-dom/server');
 const {SettingsSidebar}=await server.ssrLoadModule('/src/components/shared/SettingsSidebar.tsx');
 const html=renderToStaticMarkup(createElement(SettingsSidebar,{activeId:'appearance',onSelect:()=>{}}));
 assert.match(html,/Search settings/);assert.match(html,/Data &amp; privacy/);
 assert.match(html,/<button[^>]*aria-current="page"[^>]*>.*?Appearance/s);
 assert.doesNotMatch(html,/New chat|Archived|Create project/);
 assert.match(html, /data-settings-section="storage"[^>]*><svg[^>]*icon--device-storage/);
 assert.match(html, /data-settings-section="about"[^>]*><svg[^>]*icon--info/);

});
