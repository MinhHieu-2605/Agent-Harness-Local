// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Electron giữ cửa sổ và quyền đọc filesystem ===
const { app, BrowserWindow, dialog, ipcMain, Menu, shell } = require('electron');
const path = require('node:path');
const { fileURLToPath } = require('node:url');
const { readDirectorySelection } = require('./workspace.cjs');
const { createFileAccess, describeFileError } = require('./file-access.cjs');

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Đường dẫn và cấu hình cửa sổ desktop ===
const APP_INDEX = path.join(__dirname, '..', 'dist', 'index.html');
const PICK_DIRECTORY_CHANNEL = 'workspace:pick-directory';
const WINDOW_OPTIONS = {
  frame: false,
  width: 1280,
  height: 800,
  minWidth: 720,
  minHeight: 480,
  title: 'Apex Local',
  backgroundColor: '#20242B',
  icon: path.join(__dirname, '..', 'src-tauri', 'icons', 'icon.png'),
  show: false,
  webPreferences: {
    preload: path.join(__dirname, 'preload.cjs'),
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
  },
};
let mainWindow = null;
let detachedWindow = null;
let fileAccess = null;

// === [TẦNG 9 - HÀM TIỆN ÍCH THUẦN TÚY]: Giới hạn trang được phép điều hướng và gọi bridge ===
function isAppUrl(url) {
  try {
    return fileURLToPath(url) === APP_INDEX;
  } catch {
    return false;
  }
}

// === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Bridge chỉ điều khiển main hoặc chat do chính app mở ===
// Kiểm tra sender/trang/đích trước khi cho phép thay đổi trạng thái cửa sổ.
function requireWindow(event, target) {
  if (!mainWindow || event.sender !== mainWindow.webContents || !isAppUrl(event.senderFrame?.url)) throw new Error('This page cannot control app windows.');
  if (target !== 'main' && target !== 'chat') throw new Error('Invalid app window.');
  const window = target === 'main' ? mainWindow : detachedWindow;
  if (!window || window.isDestroyed()) throw new Error('The app window is closed.');
  return window;
}

// Đồng bộ cả thao tác phóng to bằng Linux window manager với icon trong giao diện.
function watchWindowState(window, target) {
  function publish() {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('window:state', { target, isMaximized: window.isMaximized() });
  }
  window.on('maximize', publish);
  window.on('unmaximize', publish);
  window.once('closed', () => { window.removeListener('maximize', publish); window.removeListener('unmaximize', publish); });
}

// Mỗi channel cố định chỉ thực hiện đúng một thao tác; không nhận tên method tùy ý.
function handleMinimizeWindow(event, target) { requireWindow(event, target).minimize(); }
function handleToggleMaximizeWindow(event, target) {
  const window = requireWindow(event, target);
  if (window.isMaximized()) window.unmaximize(); else window.maximize();
}
function handleCloseWindow(event, target) { requireWindow(event, target).close(); }
function handleGetWindowState(event, target) { return { target, isMaximized: requireWindow(event, target).isMaximized() }; }
function handleOpenColab(event, notebookId) {
  requireWindow(event, 'main');
  if (notebookId === undefined) return shell.openExternal('https://colab.research.google.com/');
  if (typeof notebookId !== 'string' || !/^[A-Za-z0-9_-]{1,200}$/.test(notebookId)) {
    throw Error('Enter a Google Colab notebook link.');
  }
  return shell.openExternal(`https://colab.research.google.com/drive/${notebookId}`);
}

// === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Tạo cửa sổ, tải frontend và xử lý vòng đời desktop ===
function createWindow() {
  mainWindow = new BrowserWindow(WINDOW_OPTIONS);
  const window = mainWindow;
  watchWindowState(window, 'main');
  window.webContents.on('will-prevent-unload', (event) => {
    const choice = dialog.showMessageBoxSync(window, { type: 'question', buttons: ['Keep editing', 'Discard changes'], defaultId: 0, cancelId: 0, title: 'Unsaved changes', message: 'Some code changes have not been saved.', detail: 'Keep editing to save your work, or discard changes and close the window.' });
    if (choice === 1) event.preventDefault();
  });
  window.once('ready-to-show', () => window.show());
  window.on('closed', () => { if (mainWindow === window) mainWindow = null; });
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url !== 'about:blank') return { action: 'deny' };
    return { action: 'allow', overrideBrowserWindowOptions: { ...WINDOW_OPTIONS, show: true, webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true } } };
  });
  window.webContents.on('did-create-window', (child) => {
    detachedWindow = child;
    watchWindowState(child, 'chat');
    child.once('closed', () => { if (detachedWindow === child) detachedWindow = null; });
    child.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    child.webContents.on('will-navigate', (event) => event.preventDefault());
    function closeChild() { if (!child.isDestroyed()) child.close(); }
    window.once('closed', closeChild);
    child.once('closed', () => window.removeListener('closed', closeChild));
  });
  window.webContents.on('will-navigate', (event) => { if (!isAppUrl(event.url)) event.preventDefault(); });
  window.loadFile(APP_INDEX).catch((error) => { console.error('Could not load the desktop frontend:', error); app.exit(1); });
}

async function handlePickDirectory(event) {
  if (!mainWindow || event.sender !== mainWindow.webContents || !isAppUrl(event.senderFrame.url)) {
    throw new Error('This page cannot open the folder picker.');
  }
  const result = await dialog.showOpenDialog(mainWindow, { title: 'Open folder', properties: ['openDirectory'] });
  if (result.canceled || !result.filePaths[0]) return null;
  const selection = await readDirectorySelection(result.filePaths[0]);
  fileAccess ??= createFileAccess();
  return { ...selection, workspaceId: await fileAccess.grantWorkspace(result.filePaths[0]) };
}

// Bộ chọn file chỉ cấp capability cho đường dẫn do OS trả về.
async function handlePickFile(event) {
  const owner = requireWindow(event, 'main');
  const result = await dialog.showOpenDialog(owner, { title: 'Open code file', properties: ['openFile'] });
  if (result.canceled || !result.filePaths[0]) return null;
  fileAccess ??= createFileAccess();
  return fileAccess.grantFile(result.filePaths[0]);
}

// Chỉ đọc ID được cấp hoặc đường dẫn tương đối trong root đã chọn, không ghi file.
async function handleReadFile(event, request) {
  requireWindow(event, 'main');
  fileAccess ??= createFileAccess();
  try { return { ok: true, ...await fileAccess.read(request) }; }
  catch (error) { return { ok: false, error: describeFileError(error) }; }
}

// Save dùng cùng kiểm tra sender và capability với Read.
async function handleWriteFile(event, request) {
  requireWindow(event, 'main');
  fileAccess ??= createFileAccess();
  try { return { ok: true, ...await fileAccess.write(request) }; }
  catch (error) { return { ok: false, error: describeFileError(error) }; }
}

function handleActivate() {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
}

function handleAllWindowsClosed() {
  if (process.platform !== 'darwin') app.quit();
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  ipcMain.handle(PICK_DIRECTORY_CHANNEL, handlePickDirectory);
  ipcMain.handle('workspace:pick-file', handlePickFile);
  ipcMain.handle('workspace:read-file', handleReadFile);
  ipcMain.handle('workspace:write-file', handleWriteFile);
  ipcMain.handle('window:minimize', handleMinimizeWindow);
  ipcMain.handle('window:toggle-maximize', handleToggleMaximizeWindow);
  ipcMain.handle('window:close', handleCloseWindow);
  ipcMain.handle('window:get-state', handleGetWindowState);
  ipcMain.handle('window:open-colab', handleOpenColab);
  createWindow();
  app.on('activate', handleActivate);
});
app.on('window-all-closed', handleAllWindowsClosed);
