import type {ChatApiBridge} from './chatApi.config';
import type {TestConnection,TestModel} from './models.config';
// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Các hợp đồng UI/native dùng chung ===
import type { FrameRate } from './appearance.config';
import type { TerminalBridge } from './terminal.config';
import type { BrowserRequest, BrowserSnapshot } from './browser.config';
import type { StoredSession, StorageBootstrap, StorageState } from './storage.config';
// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Dữ liệu thư mục độc lập với API chọn file của trình duyệt ===
export interface DirectoryEntry {
  relativePath: string;
  kind: 'directory' | 'file';
  unreadable?: boolean;
  loaded?: boolean;
}

export interface BrowserReadableFile { getFile: () => Promise<File>; }
export interface DirectorySelection {
  workspaceId?: string;
  fileSources?: Record<string, File | BrowserReadableFile>;
  name: string;
  entries: DirectoryEntry[];
}

interface FileTreeFile {
  kind: 'file';
  name: string;
  path: string;
}

export interface FileTreeDirectory {
  kind: 'directory';
  name: string;
  path: string;
  children: FileTreeNode[];
  unreadable?: boolean;
  loaded?: boolean;
}

export type FileTreeNode = FileTreeFile | FileTreeDirectory;

export type DesktopWindowTarget = 'main' | 'chat';
export interface DesktopWindowState { target: DesktopWindowTarget; isMaximized: boolean; }

export interface CodeFileSource {
  projectId?: string;
  id: string;
  name: string;
  path: string;
  fileId?: string;
  workspaceId?: string;
  relativePath?: string;
  browserFile?: File;
  browserHandle?: BrowserReadableFile;
}
export interface CodeFileContent { image?: { mime: string; dataUrl: string }; content: string; size: number; encoding: string; version?: string; bom?: boolean; }
export type CodeFileResult = ({ ok: true } & CodeFileContent) | { ok: false; error: string };
export interface OpenCodeFile extends CodeFileContent { id: string; name: string; path: string; language: string; requestId: number; status: 'loading' | 'ready' | 'error'; error: string | null; draft?: string; scopeId?: string; saving?: boolean; saveId?: number; saveError?: string | null; canSave?: boolean; }
export type CodeEditorMode = 'view' | 'edit';
export interface FileViewerState { folderModes: Record<string, CodeEditorMode>; view: 'chat' | 'code' | 'browser'; files: OpenCodeFile[]; activeId: string | null; }
export type FileViewerAction =
  | { type: 'open'; file: OpenCodeFile }
  | { type: 'loaded'; id: string; requestId: number; result: CodeFileContent }
  | { type: 'failed'; id: string; requestId: number; error: string }
  | { type: 'edit'; id: string; draft: string }
  | { type: 'restore-modes'; modes: Record<string, CodeEditorMode> }
  | { type: 'mode'; scopeId: string; mode: CodeEditorMode }
  | { type: 'saving'; id: string; saveId: number }
  | { type: 'saved'; id: string; saveId: number; snapshot: string; result: CodeFileContent }
  | { type: 'save-failed'; id: string; saveId: number; error: string }
  | { type: 'select'; id: string }
  | { type: 'close'; id: string }
  | { type: 'view'; view: 'chat' | 'code' | 'browser' };
export type CodeToken = { type: 'text'; value: string } | { type: 'element'; className: string; children: CodeToken[] };

// Bridge desktop chỉ trao đổi dữ liệu; không cho renderer truy cập Node trực tiếp.
export interface DesktopBridge {
  terminal?: TerminalBridge;
  chat?:ChatApiBridge;
  testModelConnection?:TestConnection;
  testModel?:TestModel;
  openModelSettings?:()=>Promise<void>;
  onOpenModelSettings?:(callback:()=>void)=>()=>void;
  onBrowserOwnerChanged?: (callback: (detached:boolean)=>void) => ()=>void;
  browserControl?: (request: BrowserRequest) => Promise<BrowserSnapshot | null>;
  getSystemTheme?: () => Promise<'light' | 'dark'>;
  onSystemThemeChanged?: (callback: () => void) => () => void;
  onPreferencesChanged?: (callback: () => void) => () => void;
  runtime?: 'tauri' | 'electron';
  openChatWindow?: (sessionId: string) => Promise<void>;
  storageBootstrap?: () => Promise<StorageBootstrap>;
  loadSession?: (id: string) => Promise<StoredSession>;
  saveSession?: (session: StoredSession) => Promise<void | { revision: number }>;
  deleteSession?: (id: string) => Promise<void>;
  saveProject?: (project: { id: string; title: string; workspaceId?: string }) => Promise<void>;
  setUiFrameRate?: (frameRate:FrameRate)=>Promise<void>;
  saveState?: (state: StorageState) => Promise<void>;
  reopenProject?: (projectId: string) => Promise<DirectorySelection>;
  listDirectory?: (request: { workspaceId: string; relativePath: string }) => Promise<{ entries: DirectoryEntry[] }>;
  onStorageChanged?: (callback: (id?: string) => void) => () => void;
  pickFile: () => Promise<{ fileId: string; name: string; path: string } | null>;
  writeFile: (request: { fileId?: string; workspaceId?: string; relativePath?: string; content: string; expectedVersion: string }) => Promise<CodeFileResult>;
  readFile: (request: { fileId?: string; workspaceId?: string; relativePath?: string }) => Promise<CodeFileResult>;
  minimizeWindow: (target: DesktopWindowTarget) => Promise<void>;
  toggleMaximizeWindow: (target: DesktopWindowTarget) => Promise<void>;
  closeWindow: (target: DesktopWindowTarget) => Promise<void>;
  getWindowState: (target: DesktopWindowTarget) => Promise<DesktopWindowState>;
  onWindowState: (callback: (state: DesktopWindowState) => void) => () => void;
  pickDirectory: () => Promise<DirectorySelection | null>;
}

declare global {
  interface Window {
    desktop?: DesktopBridge;
  }
}
