// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: SDK và kiểu dữ liệu của vòng đời desktop ===
import { invoke } from '@tauri-apps/api/core';
import type { BrowserSnapshot } from '../config/browser.config';
import type { TerminalState } from '../config/terminal.config';

export { emit, listen } from '@tauri-apps/api/event';
export { getCurrentWindow } from '@tauri-apps/api/window';

// === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Các lệnh IPC cố định dùng khi đóng và gắn lại cửa sổ ===
// Đọc trạng thái hoặc gắn lại terminal đang mở riêng.
export const terminalWindowState = () => invoke<TerminalState>('terminal_state');
export const dockTerminalWindow = () => invoke('terminal_action', { action: 'dock' });

// Đọc trạng thái hoặc gắn lại trình duyệt đang mở riêng.
export const browserWindowState = () => invoke<BrowserSnapshot | null>('browser_control', { request: { action: 'state' } });
export const closeBrowserWindow = () => invoke('browser_control', { request: { action: 'close-window' } });

// Xác nhận sự tồn tại và đóng cửa sổ chat sau khi đã lưu.
export const detachedChatExists = () => invoke<boolean>('chat_exists');
export const closeDetachedChat = () => invoke('window_action', { target: 'chat', action: 'close' });

// Giữ cửa sổ ẩn khi có kết nối và dùng lệnh riêng cho thao tác thoát hẳn.
export const backgroundCloseAction = () => invoke<'hide' | 'quit' | 'close'>('background_close_action');
export const hideApexInBackground = () => invoke<void>('hide_apex_in_background');
export const exitApex = () => invoke<void>('exit_apex');
