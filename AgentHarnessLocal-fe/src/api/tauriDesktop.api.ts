// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Adapter IPC, cùng hợp đồng với UI desktop hiện tại ===
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import type { DesktopBridge, DesktopWindowTarget, DesktopWindowState } from '../config/folder.config';

// === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Chỉ có command cố định; không lộ invoke ra component ===
export function createTauriDesktop(flushStorage: () => Promise<void>): DesktopBridge {
  const current = getCurrentWindow();
  const action = (target: DesktopWindowTarget, action: string) => invoke<void>('window_action', { target, action });
  return {
    runtime: 'tauri',
    chat:{begin:request=>invoke('chat_begin',{request}),generate:(sessionId,requestId,regenerateMessageId)=>invoke('chat_generate',{sessionId,requestId,regenerateMessageId:regenerateMessageId??null}),cancel:(sessionId,requestId)=>invoke('chat_cancel',{sessionId,requestId}),release:(sessionId,requestId)=>invoke('chat_release',{sessionId,requestId}),onDelta(callback){let disposed=false;const stop=listen<import('../config/chatApi.config').ChatPartial>('chat-stream',({payload})=>{if(!disposed)callback(payload);});return()=>{disposed=true;void stop.then(unlisten=>unlisten());};},state:()=>invoke('chat_state'),onChanged(callback){let disposed=false;const stop=listen<import('../config/chatApi.config').ChatJob[]>('chat-jobs-changed',({payload})=>{if(!disposed)callback(payload);});return()=>{disposed=true;void stop.then(unlisten=>unlisten());};}},
    testModelConnection:connection=>invoke('model_connection_test',{connection}),
    testModel:request=>invoke('model_test',{request}),
    openModelSettings:()=>invoke('open_model_settings'),
    onOpenModelSettings(callback){let disposed=false;const stop=listen('open-model-settings',()=>{if(!disposed)callback();});return()=>{disposed=true;void stop.then(unlisten=>unlisten());};},
    setUiFrameRate:frameRate=>invoke('ui_frame_rate',{frameRate}),
    terminal:{
      state:()=>invoke('terminal_state'),create:request=>invoke('terminal_create',{request}),read:(id,cursor,interactive=true)=>invoke('terminal_read',{id,cursor,interactive}),write:(id,data)=>invoke('terminal_write',{id,data}),resize:(id,cols,rows)=>invoke('terminal_resize',{id,cols,rows}),close:(id,force)=>invoke('terminal_close',{id,force}),action:(action,id)=>invoke('terminal_action',{action,id}),
      onOwnerChanged(callback){let disposed=false;const stop=listen<boolean>('terminal-owner-changed',({payload})=>{if(!disposed)callback(payload);});return()=>{disposed=true;void stop.then(unlisten=>unlisten());};}
    },
    onBrowserOwnerChanged(callback) {
      let disposed=false;const stop=listen<boolean>('browser-owner-changed',({payload})=>{if(!disposed)callback(payload);});
      return ()=>{disposed=true;void stop.then(unlisten=>unlisten());};
    },
    browserControl: (request) => invoke('browser_control',{request}),
    getSystemTheme: () => invoke('system_theme'),
    onSystemThemeChanged(callback) {
      let disposed = false;
      const stop = current.onThemeChanged(()=>{if(!disposed)callback();});
      return ()=>{disposed=true;void stop.then(unlisten=>unlisten());};
    },
    pickDirectory: () => invoke('folder_pick'), pickFile: () => invoke('file_pick'),
    readFile: (request) => invoke('file_read', { request }), writeFile: (request) => invoke('file_write', { request }),
    reopenProject: (projectId) => invoke('workspace_reopen', { projectId }), listDirectory: (request) => invoke('workspace_list', { request }),
    storageBootstrap: () => invoke(current.label==='terminal-window'?'terminal_preferences':current.label==='browser-window'?'browser_preferences':'storage_bootstrap'), loadSession: (id) => invoke('storage_load_session', { id }),
    saveSession: (session) => invoke('storage_save_session', { session }), deleteSession: (id) => invoke('storage_delete_session', { id }),
    saveProject: (project) => invoke('storage_save_project', { project }), saveState: (state) => invoke('storage_save_state', { state }),
    async openChatWindow(sessionId) { await flushStorage(); await invoke('chat_open', { sessionId }); },
    minimizeWindow: (target) => action(target, 'minimize'), toggleMaximizeWindow: (target) => action(target, 'maximize'),
    async closeWindow(target) { await flushStorage(); await action(target, 'close'); },
    getWindowState: (target) => invoke<DesktopWindowState>('window_action', { target, action: 'state' }),
    onWindowState(callback) {
      let disposed = false;
      const stop = current.onResized(async () => {
        if (!disposed) callback({ target: current.label === 'chat' ? 'chat' : 'main', isMaximized: await current.isMaximized() });
      });
      return () => { disposed = true; void stop.then((unlisten) => unlisten()); };
    },
    onStorageChanged(callback) {
      let disposed = false;
      const stop = listen<{ origin: string; id?: string }>('storage-changed', ({ payload }) => { if (!disposed && payload.origin !== current.label) callback(payload.id); });
      return () => { disposed = true; void stop.then((unlisten) => unlisten()); };
    },
    onPreferencesChanged(callback) {
      let disposed = false;
      const stop = listen<{origin: string}>('preferences-changed',({payload})=>{if(!disposed && payload.origin!==current.label)callback();});
      return ()=>{disposed=true;void stop.then(unlisten=>unlisten());};
    },
  };
}
