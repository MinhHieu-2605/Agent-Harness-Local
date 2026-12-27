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
 const preferences = normalizeAppearance({diffAddColor:'#216BC8', diffRemoveColor:'var(--color-danger)', xmlTagColor:'#09A0BC', memoryCardColor:'#7351CD', memoryStoreCardColor:'#216BC8'});
 assert.equal(preferences.diffAddColor, '#216bc8');
 assert.equal(preferences.diffRemoveColor, null);
 assert.equal(normalizeAppearance({}).diffAddColor, null);
 assert.equal(preferences.xmlTagColor, '#09a0bc');
 assert.equal(normalizeAppearance({}).xmlTagColor, null);
 assert.equal(normalizeAppearance({xmlTagColor:'red'}).xmlTagColor, null);
 assert.equal(preferences.memoryCardColor, '#7351cd');
 assert.equal(normalizeAppearance({}).memoryCardColor, null);
 assert.equal(normalizeAppearance({memoryCardColor:'red'}).memoryCardColor, null);
 assert.equal(preferences.memoryStoreCardColor, '#216bc8');
 assert.equal(normalizeAppearance({memoryCardColor:'#7351cd'}).memoryStoreCardColor, null);
 assert.equal(normalizeAppearance({memoryStoreCardColor:'red'}).memoryStoreCardColor, null);
 const defaults = normalizeAppearance({});
 assert.equal(defaults.memoryOverlay, true);
 assert.equal(defaults.executionMemoryOverlay, true);
 assert.equal(defaults.memoryStoreAutoContrast, true);
 assert.equal(normalizeAppearance({executionMemoryAutoContrast: false}).executionMemoryAutoContrast, false);
 const overlay = normalizeAppearance({memoryOverlay:false, executionMemoryOverlay:true});
 assert.equal(overlay.memoryOverlay, false);
 assert.equal(overlay.executionMemoryOverlay, true);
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
  colors:{diffAddColor:'#216bc8', diffRemoveColor:null, xmlTagColor:'#09a0bc', memoryCardColor:'#7351cd', memoryStoreCardColor:'#216bc8', memoryBeforeColor:'#112233', memoryAfterColor:'#aabbcc', memoryStoreAutoContrast:true, executionMemoryAutoContrast:false, memoryStoreJsonFormat:'raw', executionMemoryJsonFormat:'pretty', memoryOverlay:true, executionMemoryOverlay:false, executionBeforeColor:'#123abc', executionAfterColor:'#ab123c', lightPalette:null, darkPalette:null},ready:true,error:'',onChange:()=>{},
 }));
 assert.doesNotMatch(html, /<input[^>]*type="color"/);
 assert.match(html, /<button[^>]*class="diff-color-swatch"[^>]*aria-haspopup="dialog"[^>]*aria-label="Choose color for added lines"/);
 assert.match(html, /aria-label="Hex color for removed lines"/);
 assert.equal((html.match(/>Restore default colors<\/button>/g) ?? []).length, 5);
 assert.match(html, /Choose color for XML tags/);
 assert.match(html, /aria-label="Hex color for XML tags"[^>]*value="#09a0bc"/);
 assert.match(html, /class="single-color-section"[^>]*>.*class="single-color-controls".*class="single-color-preview".*class="single-color-actions".*Restore default colors/s);
 assert.doesNotMatch(html, /XML preview|Xem trước XML/);
 assert.match(html, /Memory flow overlay/);
 const choices = [...html.matchAll(/class="ui-input option-menu-trigger"[^>]+aria-label="(?:Memory flow overlay|JSON display|Text contrast)"[^>]*><span>([^<]+)<\/span>/g)];
 assert.deepEqual(choices.map(([, choice]) => choice), ['Show overlay', 'Original JSON', 'Automatic contrast', 'Hide overlay', 'Formatted JSON', 'Use chosen colors']);
 assert.match(html, /aria-label="Hex color for before overlay"[^>]*value="#123abc"/);
 assert.match(html, /aria-label="Hex color for after overlay"[^>]*value="#ab123c"/);
 assert.match(html, /aria-label="Hex color for before overlay"[^>]*value="#112233"/);
 assert.match(html, /aria-label="Hex color for after overlay"[^>]*value="#aabbcc"/);
 assert.match(html, /Memory store card color<\/legend>.*?Hex color for before overlay.*?Hex color for after overlay.*?memory-display-controls.*?single-color-preview.*?single-color-actions.*?Restore default colors/s);
 assert.match(html, /Execution memory card color<\/legend>/);
 assert.match(html, /aria-label="Hex color for memory store cards"[^>]*value="#216bc8"/);
 assert.match(html, /aria-label="Hex color for execution memory cards"[^>]*value="#7351cd"/);
 for (const kind of ['store', 'execution']) {
  assert.match(html, new RegExp(`Memory before<\/figcaption><pre[^>]+data-memory-kind="${kind}" data-memory-flow="input"`));
  assert.match(html, new RegExp(`Memory after<\/figcaption><pre[^>]+data-memory-kind="${kind}" data-memory-flow="output"`));
 }
 assert.doesNotMatch(html, /(?:Step|Bước) [12]|<details class="memory-window-card"/);
 const samples = [...html.matchAll(/<pre[^>]+(?:agent-xml-source|data-memory-kind)[^>]*><code>([\s\S]*?)<\/code>/g)];
 assert.deepEqual(samples.map(([, sample]) => sample.split('\n').length), [5, 5, 5, 5, 5]);
 for (const [, sample] of samples.slice(1)) {
  assert.ok(sample.split('\n').every(line => line.includes('class="hljs-attr"') && line.includes(':')));
  assert.match(sample, /class="hljs-string"/);
 }
 assert.doesNotMatch(html, /Theo giao diện|Theme default/);
 assert.match(html, /class="hljs-name">runtime_environment<\/span>/);
 assert.match(html, /class="hljs-attr">name<\/span>/);
 assert.match(html, /Choose background color/);
 assert.match(html, /Choose primary color/);
 assert.match(html, /Choose accent color/);
 assert.match(html, /Interface preview/);
 assert.equal((html.match(/class="theme-palette-sample"/g) ?? []).length, 3);
 assert.match(html, /Apply colors/);
 assert.equal((html.match(/class="single-color-actions"><button[^>]*>[^<]+<\/button><button[^>]*disabled=""[^>]*>Apply colors<\/button>/g) ?? []).length, 4);
 assert.match(html, /Code change colors<\/legend>.*?diff-color-preview.*?single-color-actions.*?Restore default colors/s);
 assert.equal((html.match(/class="agent-diff-row /g) ?? []).length, 10);
 assert.match(html, /agent-diff-remove/);
 assert.match(html, /agent-diff-add/);
});

test('Memory JSON formatting preserves tokens and leaves incomplete JSON untouched', async () => {
 const {formatMemoryJson} = await server.ssrLoadModule('/src/core/utils/memoryJson.util.ts');
 const source = '{"n":9007199254740993,"n":1,"note":"x, { } :","refs":[]}';
 const expected = '{\n  "n": 9007199254740993,\n  "n": 1,\n  "note": "x, { } :",\n  "refs": []\n}';
 assert.equal(formatMemoryJson(source), expected);
 assert.equal(formatMemoryJson('{unfinished'), '{unfinished');
});

test('Matching memory text contrast keeps readable colors and corrects difficult colors', async () => {
 const {readableOnBackground, contrastRatio} = await server.ssrLoadModule('/src/core/utils/themePalette.util.ts');
 for(const [color, background] of [['#4e9ff2','#54426c'],['#e6a84b','#485e62'],['#c586c0','#485e62'],['#376b28','#e2d0f4']]) {
  assert.ok(contrastRatio(color, background) < 4.5);
  assert.ok(contrastRatio(readableOnBackground(color, background), background) >= 4.5);
 }
 assert.equal(readableOnBackground('#9cdcfe','#485e62'), '#9cdcfe');
});
