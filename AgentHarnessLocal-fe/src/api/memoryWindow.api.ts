import {invoke, isTauri} from '@tauri-apps/api/core';
import {listen} from '@tauri-apps/api/event';
import type {MemoryWindowData} from '../core/utils/memoryWindow.util';

export const canOpenMemoryWindow = () => isTauri();
export const openMemoryWindow = (snapshot: MemoryWindowData) => invoke<void>('memory_window_open', {snapshot});
export const publishMemoryWindow = (snapshot: MemoryWindowData) => invoke<void>('memory_window_publish', {snapshot});
export const getMemoryWindow = () => invoke<MemoryWindowData | null>('memory_window_snapshot');
export const onMemoryWindowUpdated = (callback: (snapshot: MemoryWindowData) => void) =>
  listen<MemoryWindowData>('memory-window-snapshot', ({payload}) => callback(payload));
export const onMemoryWindowClosed = (callback: () => void) => listen('memory-window-closed', callback);
