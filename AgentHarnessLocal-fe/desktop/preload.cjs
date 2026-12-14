// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Cầu nối giới hạn giữa renderer và tiến trình desktop ===
const { contextBridge, ipcRenderer } = require('electron');

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Chỉ công bố thao tác cố định, không công bố Node hoặc IPC tùy ý ===
const PICK_DIRECTORY_CHANNEL = 'workspace:pick-directory';

// === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Renderer gọi bộ chọn và điều khiển cửa sổ qua hàm cố định ===
contextBridge.exposeInMainWorld('desktop', {
  minimizeWindow: (target) => ipcRenderer.invoke('window:minimize', target),
  toggleMaximizeWindow: (target) => ipcRenderer.invoke('window:toggle-maximize', target),
  closeWindow: (target) => ipcRenderer.invoke('window:close', target),
  getWindowState: (target) => ipcRenderer.invoke('window:get-state', target),
  openColab: (notebookId) => ipcRenderer.invoke('window:open-colab', notebookId),
  onWindowState: (callback) => {
    const listener = (_event, state) => callback(state);
    ipcRenderer.on('window:state', listener);
    return () => ipcRenderer.removeListener('window:state', listener);
  },
  pickFile: () => ipcRenderer.invoke('workspace:pick-file'),
  writeFile: (request) => ipcRenderer.invoke('workspace:write-file', request),
  readFile: (request) => ipcRenderer.invoke('workspace:read-file', request),
  pickDirectory: () => ipcRenderer.invoke(PICK_DIRECTORY_CHANNEL),
});
