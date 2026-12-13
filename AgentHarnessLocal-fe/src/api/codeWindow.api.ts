// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Kênh IPC hẹp và cố định cho cửa sổ Code ===
import { invoke, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { CodeWindowAction, CodeWindowSnapshot } from '../config/codeWindow.config';

export const canDetachCode = () => isTauri();
export const isCodeWindowOpen = () => invoke<boolean>('code_window_is_open');
export const openCodeWindow = () => invoke<void>('code_window_open');
export const dockCodeWindow = () => invoke<void>('code_window_dock');
export const publishCodeWindow = (snapshot: CodeWindowSnapshot) => invoke<void>('code_window_publish', { snapshot });
export const getCodeWindowSnapshot = () => invoke<CodeWindowSnapshot | null>('code_window_snapshot');
export const sendCodeWindowAction = (action: CodeWindowAction) => invoke<void>('code_window_action', { action });

export const onCodeWindowAction = (callback: (action: CodeWindowAction) => void) =>
  listen<CodeWindowAction>('code-window-action', ({ payload }) => callback(payload));
export const onCodeWindowSnapshot = (callback: (snapshot: CodeWindowSnapshot) => void) =>
  listen<CodeWindowSnapshot>('code-window-snapshot', ({ payload }) => callback(payload));
export const onCodeWindowClosed = (callback: () => void) => listen('code-window-closed', callback);
