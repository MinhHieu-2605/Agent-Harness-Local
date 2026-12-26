import assert from 'node:assert/strict';
import {before,after,test} from 'node:test';import {createServer} from 'vite';let server;
before(async()=>{server=await createServer({server:{middlewareMode:true}})});after(async()=>server?.close());
test('Theme resolves exact local-time boundaries and overnight schedules',async()=>{
 const {resolveTheme}=await server.ssrLoadModule('/src/core/utils/appearance.util.ts');
 const p={theme:'scheduled',dayStart:'07:00',nightStart:'19:00',language:'en'};
 const at=(h,m=0)=>new Date(2026,11,12,h,m);
 assert.equal(resolveTheme(p,false,at(6,59)),'dark');assert.equal(resolveTheme(p,false,at(7)),'light');assert.equal(resolveTheme(p,false,at(19)),'dark');
 assert.equal(resolveTheme({...p,dayStart:'19:00',nightStart:'07:00'},false,at(23)),'light');
 assert.equal(resolveTheme({...p,theme:'system'},true,at(12)),'dark');assert.equal(resolveTheme({...p,theme:'light'},true,at(23)),'light');
});
test('Preferences validate supported choices and reject equal schedule boundaries',async()=>{
 const {normalizeAppearance,isValidSchedule}=await server.ssrLoadModule('/src/core/utils/appearance.util.ts');
 assert.equal(normalizeAppearance({theme:'fake',language:'fr',dayStart:'25:00'}).theme,'dark');
 const typography = normalizeAppearance({uiFont: 'dejavu-serif', uiFontSize: 18});
 assert.equal(typography.uiFont, 'dejavu-serif');
 assert.equal(typography.uiFontSize, 18);
 assert.equal(normalizeAppearance({uiFont: 'unknown', uiFontSize: 50}).uiFont, 'inter');
 assert.equal(normalizeAppearance({uiFont: 'unknown', uiFontSize: 50}).uiFontSize, 14);
 assert.equal(normalizeAppearance({language:'vi'}).language,'vi');assert.equal(normalizeAppearance({language:'fr'}).language,'en');
 assert.equal(isValidSchedule('07:00','07:00'),false);assert.equal(isValidSchedule('07:00','19:00'),true);
});
test('Translation falls back to English and preserves unknown user content',async()=>{
 const {translate}=await server.ssrLoadModule('/src/core/utils/translate.util.ts');
 assert.equal(translate('Appearance','vi'),'Giao diện');assert.equal(translate('Appearance','en'),'Appearance');assert.equal(translate('My project / src/App.tsx','vi'),'My project / src/App.tsx');
});
test('Native preferences save only changed keys and a stale remote read cannot undo a newer local choice',async()=>{
 const oldWindow=globalThis.window,oldStorage=globalThis.localStorage;
 let onRemote,resolveRemote,reads=0;const writes=[];
 globalThis.localStorage={setItem(){},getItem(){return null}};
 globalThis.window={addEventListener(){},removeEventListener(){},desktop:{
  storageBootstrap:()=>++reads===1 ? Promise.resolve({settings:{theme:'dark',language:'en',defaultApprovalMode:'assisted'}}) : new Promise(resolve=>{resolveRemote=resolve}),
  onPreferencesChanged:callback=>{onRemote=callback;return()=>{}},saveState:async state=>{writes.push(state)},
 }};
 let stop;
 try {
  const store=await server.ssrLoadModule('/src/core/stores/appearance.store.ts');
  const {flushPendingStorage}=await server.ssrLoadModule('/src/core/services/sessionPersistence.service.ts');
  stop=store.startAppearance();await new Promise(resolve=>setTimeout(resolve,0));
  assert.equal(store.getAppearance().preferences.defaultApprovalMode,'assisted');
  store.updateAppearance({theme:'light'});await flushPendingStorage();assert.deepEqual(writes[0],{settings:{theme:'light'}});
  onRemote();store.updateAppearance({theme:'scheduled'});store.updateDefaultApprovalMode('full');await flushPendingStorage();
  assert.deepEqual(writes.at(-1),{settings:{defaultApprovalMode:'full'}});
  resolveRemote({settings:{theme:'dark',language:'vi',defaultApprovalMode:'ask'}});await new Promise(resolve=>setTimeout(resolve,0));
  assert.equal(store.getAppearance().preferences.theme,'scheduled');
  assert.equal(store.getAppearance().preferences.language,'vi');
  assert.equal(store.getAppearance().preferences.defaultApprovalMode,'full');
 }finally{stop?.();globalThis.window=oldWindow;globalThis.localStorage=oldStorage;}
});
test('Language menu uses app popover styling and marks the selected language',async()=>{
 const {createElement}=await import('react');const {renderToStaticMarkup}=await import('react-dom/server');
 const {LanguageMenu}=await server.ssrLoadModule('/src/components/shared/LanguageMenu.tsx');
 const html=renderToStaticMarkup(createElement(LanguageMenu,{id:'language',value:'vi',onChange:()=>{}}));
 assert.doesNotMatch(html,/<select/);assert.match(html,/popover="auto"/);assert.match(html,/role="menuitemradio"[^>]*aria-checked="true"[^>]*data-language="vi"/);
 assert.match(html,/English/);assert.match(html,/Tiếng Việt/);assert.match(html,/icon--check/);
});

test('Diff colors accept only HEX RGB and fall back independently to the theme', async () => {
 const {normalizeAppearance} = await server.ssrLoadModule('/src/core/utils/appearance.util.ts');
 const preferences = normalizeAppearance({diffAddColor:'#216BC8', diffRemoveColor:'var(--color-danger)', xmlTagColor:'#09A0BC'});
 assert.equal(preferences.diffAddColor, '#216bc8');
 assert.equal(preferences.diffRemoveColor, null);
 assert.equal(normalizeAppearance({}).diffAddColor, null);
 assert.equal(preferences.xmlTagColor, '#09a0bc');
 assert.equal(normalizeAppearance({}).xmlTagColor, null);
 assert.equal(normalizeAppearance({xmlTagColor:'red'}).xmlTagColor, null);
});

test('Custom UI colors validate independently by mode and preserve readable text', async () => {
 const {normalizeAppearance}=await server.ssrLoadModule('/src/core/utils/appearance.util.ts');
 const {buildPalette,contrastRatio}=await server.ssrLoadModule('/src/core/utils/themePalette.util.ts');
 const palette={background:'#757575',primary:'#FFFF00',accent:'#111111'};
 const preferences=normalizeAppearance({darkPalette:palette,lightPalette:{...palette,accent:'red'}});
 assert.deepEqual(preferences.darkPalette,{...palette,primary:'#ffff00'});
 assert.equal(preferences.lightPalette,null);
 assert.equal(normalizeAppearance({}).darkPalette,null);
 const tokens=buildPalette(palette);
 assert.equal(tokens['--color-bg'],palette.background);
 assert.equal(tokens['--color-button-primary-bg'],palette.primary);
 assert.ok(contrastRatio(tokens['--color-button-primary-text'],palette.primary)>=4.5);
 for(const surface of ['--color-bg','--color-composer-bg','--color-sidebar','--color-surface-raised']) {
  assert.ok(contrastRatio(tokens['--color-text'],tokens[surface])>=4.5, surface);
 }
});

test('Personalization renders both color controls, reset, and the shared diff preview', async () => {
 const {createElement} = await import('react');
 const {renderToStaticMarkup} = await import('react-dom/server');
 const {PersonalizationSettings} = await server.ssrLoadModule('/src/components/shared/PersonalizationSettings.tsx');
 const html = renderToStaticMarkup(createElement(PersonalizationSettings, {
  colors:{diffAddColor:'#216bc8', diffRemoveColor:null, xmlTagColor:'#09a0bc', lightPalette:null, darkPalette:null},ready:true,error:'',onChange:()=>{},
 }));
 assert.doesNotMatch(html, /<input[^>]*type="color"/);
 assert.match(html, /<button[^>]*class="diff-color-swatch"[^>]*aria-haspopup="dialog"[^>]*aria-label="Choose color for added lines"/);
 assert.match(html, /aria-label="Hex color for removed lines"/);
 assert.match(html, /Reset diff colors/);
 assert.match(html, /Choose color for XML tags/);
 assert.match(html, /aria-label="Hex color for XML tags"[^>]*value="#09a0bc"/);
 assert.match(html, /class="xml-color-section"[^>]*>.*class="xml-color-controls".*class="xml-color-preview".*class="xml-color-actions".*Reset XML color/s);
 assert.match(html, /class="hljs-name">runtime_environment<\/span>/);
 assert.match(html, /class="hljs-attr">name<\/span>/);
 assert.match(html, /Choose background color/);
 assert.match(html, /Choose primary color/);
 assert.match(html, /Choose accent color/);
 assert.match(html, /Interface preview/);
 assert.equal((html.match(/class="theme-palette-sample"/g) ?? []).length, 3);
 assert.match(html, /Apply colors/);
 assert.match(html, /agent-diff-remove/);
 assert.match(html, /agent-diff-add/);
});
