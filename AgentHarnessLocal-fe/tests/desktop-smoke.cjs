const { app } = require('electron');
const path = require('node:path');
let failed = false;
const timeout = setTimeout(() => { console.error('FAIL: desktop startup timeout'); app.exit(1); }, 20000);
app.on('browser-window-created', (_event, window) => {
  window.webContents.on('preload-error', (_event, preloadPath, error) => { failed = true; console.error('FAIL preload:', preloadPath, error); });
  window.webContents.on('did-fail-load', (_event, code, description) => { failed = true; console.error('FAIL frontend:', code, description); });
  window.webContents.on('render-process-gone', (_event, details) => { failed = true; console.error('FAIL renderer:', details.reason); });
  window.webContents.on('console-message', (details) => {
    if (details.level === 'error') { failed = true; console.error('FAIL renderer console:', details.message); }
  });
  window.webContents.once('did-finish-load', () => {
    setTimeout(() => {
      clearTimeout(timeout);
      console.log(failed ? 'FAIL: desktop startup' : 'PASS: Electron loaded frontend and preload without renderer errors');
      app.exit(failed ? 1 : 0);
    }, 1000);
  });
});
require(process.env.AGENT_HARNESS_SMOKE_MAIN || path.join(__dirname, '..', 'desktop', 'main.cjs'));
