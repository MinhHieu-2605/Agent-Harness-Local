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
    saveSshFile: (id, path, content, expected) => invoke('ssh_save_file', { id, path, content, expected }),
    readSshFile: (id, path) => invoke('ssh_read_file', { id, path }),
    listSshFolder: (id, path) => invoke('ssh_list_folder', { id, path }),
    chat:{
      permissionPolicy:()=>invoke('permission_policy'),
      recoverableDeletions:sessionId=>invoke('agent_recoverable_deletions',{sessionId}),
      undoDeletion:(sessionId,activityId)=>invoke('agent_undo_deletion',{sessionId,activityId}),
      respondApproval:(sessionId,requestId,activityId,allow)=>invoke('agent_respond',{sessionId,requestId,activityId,allow}),begin:request=>invoke('chat_begin',{request}),generate:(sessionId,requestId,regenerateMessageId,resumeMessageId)=>invoke('chat_generate',{sessionId,requestId,regenerateMessageId:regenerateMessageId??null,resumeMessageId:resumeMessageId??null}),cancel:(sessionId,requestId)=>invoke('chat_cancel',{sessionId,requestId}),release:(sessionId,requestId)=>invoke('chat_release',{sessionId,requestId}),onDelta(callback){let disposed=false;const stop=listen<import('../config/chatApi.config').ChatPartial>('chat-stream',({payload})=>{if(!disposed)callback(payload);});return()=>{disposed=true;void stop.then(unlisten=>unlisten());};},state:()=>invoke('chat_state'),onChanged(callback){let disposed=false;const stop=listen<import('../config/chatApi.config').ChatJob[]>('chat-jobs-changed',({payload})=>{if(!disposed)callback(payload);});return()=>{disposed=true;void stop.then(unlisten=>unlisten());};}},
    testModelConnection:connection=>invoke('model_connection_test',{connection}),
    testModel:request=>invoke('model_test',{request}),
    previewModelReply:(modelId,prompt)=>invoke('model_preview_reply',{modelId,prompt}),
    testModelPreflight:modelId=>invoke('model_preflight',{modelId}),
    openModelSettings:(focusColab)=>invoke('open_model_settings',{focusColab}),
    openColab:notebookId=>invoke('open_colab',{notebookId}),
    connectColab:(notebookId,reconnect,models)=>invoke('connect_colab',{notebookId,reconnect,models}),
    colabStatus:()=>invoke('colab_status'),
    colabModelInfo:repo=>invoke('colab_model_info',{repo}),
    checkColabModel:(models,syncOnly)=>invoke('colab_check_model',{models:models ?? null,syncOnly}),
    onOpenModelSettings(callback){let disposed=false;const stop=listen<boolean>('open-model-settings',event=>{if(!disposed)callback(event.payload===true);});return()=>{disposed=true;void stop.then(unlisten=>unlisten());};},
    setUiFrameRate:frameRate=>invoke('ui_frame_rate',{frameRate}),
    terminal:{
      respondSshPassword: (id, prompt, password) => invoke('ssh_respond_password', { id, prompt, password }),
      state:ssh=>invoke('terminal_state',{ssh}),create:request=>invoke('terminal_create',{request}),read:(id,cursor,interactive=true)=>invoke('terminal_read',{id,cursor,interactive}),write:(id,data)=>invoke('terminal_write',{id,data}),resize:(id,cols,rows)=>invoke('terminal_resize',{id,cols,rows}),close:(id,force)=>invoke('terminal_close',{id,force}),action:(action,id,name)=>invoke('terminal_action',{action,id,name}),
      onOwnerChanged(callback){let disposed=false;const stop=listen<boolean>('terminal-owner-changed',({payload})=>{if(!disposed)callback(payload);});return()=>{disposed=true;void stop.then(unlisten=>unlisten());};}
    },
    onBrowserOwnerChanged(callback) {
      let disposed=false;const stop=listen<import('../config/browser.config').BrowserOwnerChange>('browser-owner-changed',({payload})=>{if(!disposed)callback(payload);});
      return ()=>{disposed=true;void stop.then(unlisten=>unlisten());};
    },
    openBrowserSource: (url) => invoke('browser_open_source', { url }),
    captureBrowserPage: (url) => invoke('browser_capture', { url }),
    browserControl: (request) => invoke('browser_control',{request}),
    getSystemTheme: () => invoke('system_theme'),
    onSystemThemeChanged(callback) {
      let disposed = false;
      const stop = current.onThemeChanged(()=>{if(!disposed)callback();});
      return ()=>{disposed=true;void stop.then(unlisten=>unlisten());};
    },
    pickDirectory: () => invoke('folder_pick'), pickFile: () => invoke('file_pick'),
    readFile: (request) => invoke('file_read', { request }), writeFile: (request) => invoke('file_write', { request }),
    onWorkspaceChanged(callback) {
      let active = true;
      const stop = listen<{ projectId: string; relativeParent: string }>('workspace-changed', ({payload}) => {
        if (active) callback(payload);
      });
      return () => { active = false; void stop.then(unlisten => unlisten()).catch(() => {}); };
    },
    reopenProject: (projectId) => invoke('workspace_reopen', { projectId }), listDirectory: (request) => invoke('workspace_list', { request }),
    mutateWorkspaceEntry: (request) => invoke('workspace_mutate', { request }),
    transferWorkspaceEntry: (request) => invoke('workspace_transfer', { request }),
    storageBootstrap: () => invoke(current.label==='terminal-window'?'terminal_preferences':['browser-window','code-window','memory-window'].includes(current.label)?'browser_preferences':'storage_bootstrap'), loadSession: (id) => invoke('storage_load_session', { id }),
    saveSession: (session) => invoke('storage_save_session', { session }), deleteSession: (id) => invoke('storage_delete_session', { id }),
    deleteProject: (id) => invoke('storage_delete_project', { id }),
    saveProject: (project) => invoke('storage_save_project', { project }), saveState: (state) => invoke('storage_save_state', { state }),
    async openChatWindow(sessionId) { await flushStorage(); await invoke('chat_open', { sessionId }); },
    minimizeWindow: (target) => action(target, 'minimize'), toggleMaximizeWindow: (target) => action(target, 'maximize'),
    async closeWindow(target) { await flushStorage(); await action(target, 'close'); },
    getWindowState: (target) => invoke<DesktopWindowState>('window_action', { target, action: 'state' }),
    onWindowState(callback) {
      let disposed = false;
      const stop = current.onResized(async () => {
        if (!disposed) callback({ target: current.label === 'chat' || current.label === 'code-window' || current.label === 'memory-window' ? current.label : 'main', isMaximized: await current.isMaximized() });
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
