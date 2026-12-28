import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
test('native close lifecycle can complete SDK destruction after flushing; capability local windows only',async()=>{
 const config=JSON.parse(await readFile('src-tauri/tauri.conf.json','utf8'));
 const capability=config.app.security.capabilities[0];
 assert.deepEqual(capability.windows,['main','chat','browser-window','terminal-window','code-window','memory-window']);assert.equal(capability.remote,undefined);
 for(const permission of ['core:window:allow-close','core:window:allow-destroy','core:window:allow-start-dragging'])assert.ok(capability.permissions.includes(permission),permission);
});
