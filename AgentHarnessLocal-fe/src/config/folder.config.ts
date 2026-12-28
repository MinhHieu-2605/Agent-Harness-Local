import type {ChatApiBridge} from './chatApi.config';
import type {PreviewModelReply,TestConnection,TestModel,TestModelPreflight} from './models.config';
// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Các hợp đồng UI/native dùng chung ===
import type { FrameRate } from './appearance.config';
import type { TerminalBridge } from './terminal.config';
import type { BrowserOwnerChange, BrowserRequest, BrowserSnapshot } from './browser.config';
import type { StoredSession, StorageBootstrap, StorageState } from './storage.config';
import type { ProjectSourceLine } from './projectAnalysis.config';
import type { ColabMcpStatus, ColabModel } from './colab.config';
// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Dữ liệu thư mục độc lập với API chọn file của trình duyệt ===
export const SSH_OPEN_FILE_LIMIT = 24;
export const SSH_FOLDER_CACHE_MAX_ENTRIES = 25_000;
export const FOLDER_SYNC_INTERVAL_MS = 500;
export interface RemoteFilePreview {content: string; size: number; version: string;}
export interface RemoteFolderEntry {name: string; directory: boolean;}

export interface DirectoryEntry {
  relativePath: string;
  kind: 'directory' | 'file';
  listingVersion?: string;
  unreadable?: boolean;
  loaded?: boolean;
}

export interface BrowserReadableFile { getFile: () => Promise<File>; }
export interface DirectorySelection {
  listingVersion?: string;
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
export type WorkspaceEntryOperation =
  | { operation: 'create-file' | 'create-folder'; name: string }
  | { operation: 'rename'; name: string; directory: boolean }
  | { operation: 'trash'; directory: boolean };
export type FolderTreeAction = WorkspaceEntryOperation['operation'] | 'edit';
export type FolderClipboardMode = 'copy' | 'cut';
export interface FolderTransferRequest {
  mode: FolderClipboardMode;
  sourceWorkspaceId: string;
  sourcePath: string;
  destinationWorkspaceId: string;
  destinationPath: string;
  directory: boolean;
  keepBoth: boolean;
}
export interface FolderTransferResult { status: 'done' | 'conflict'; name: string; }
export interface FolderClipboardEntry {
  projectId: string;
  workspaceId: string;
  node: FileTreeNode;
  relativePath: string;
}
export interface FolderClipboard {
  mode: FolderClipboardMode;
  entries: FolderClipboardEntry[];
}

export type DesktopWindowTarget = 'main' | 'chat' | 'code-window' | 'memory-window';
export interface DesktopWindowState { target: DesktopWindowTarget; isMaximized: boolean; }

export interface CodeFileSource {
  citation?: ProjectSourceLine;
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
export interface OpenCodeFile extends CodeFileContent { citation?: ProjectSourceLine; id: string; name: string; path: string; language: string; requestId: number; status: 'loading' | 'ready' | 'error'; error: string | null; draft?: string; scopeId?: string; saving?: boolean; saveId?: number; saveError?: string | null; canSave?: boolean; }
export type CodeEditorMode = 'view' | 'edit';
export interface FileViewerState { folderModes: Record<string, CodeEditorMode>; view: 'chat' | 'code' | 'browser'; files: OpenCodeFile[]; activeId: string | null; }
export type FileViewerAction =
  | { type: 'open'; file: OpenCodeFile; reveal?: boolean }
  | { type: 'loaded'; id: string; requestId: number; result: CodeFileContent }
  | { type: 'failed'; id: string; requestId: number; error: string }
  | { type: 'edit'; id: string; draft: string }
  | { type: 'restore-modes'; modes: Record<string, CodeEditorMode> }
  | { type: 'mode'; scopeId: string; mode: CodeEditorMode }
  | { type: 'saving'; id: string; saveId: number }
  | { type: 'saved'; id: string; saveId: number; snapshot: string; result: CodeFileContent }
  | { type: 'save-failed'; id: string; saveId: number; error: string }
  | { type: 'select'; id: string; reveal?: boolean }
  | { type: 'close'; id: string }
  | { type: 'view'; view: 'chat' | 'code' | 'browser' };
export type CodeToken = { type: 'text'; value: string } | { type: 'element'; className: string; children: CodeToken[] };

// Bridge desktop chỉ trao đổi dữ liệu; không cho renderer truy cập Node trực tiếp.
export interface DesktopBridge {
  terminal?: TerminalBridge;
  saveSshFile?: (id: string, path: string, content: string, expected: string) => Promise<RemoteFilePreview>;
  readSshFile?: (id: string, path: string) => Promise<RemoteFilePreview>;
  listSshFolder?: (id: string, path: string) => Promise<RemoteFolderEntry[]>;
  chat?:ChatApiBridge;
  testModelConnection?:TestConnection;
  testModel?:TestModel;
  previewModelReply?:PreviewModelReply;
  testModelPreflight?:TestModelPreflight;
  openModelSettings?:(focusColab?:boolean)=>Promise<void>;
  openColab?:(notebookId?:string)=>Promise<void>;
  connectColab?:(notebookId?:string,reconnect?:boolean,models?:ColabModel[])=>Promise<ColabMcpStatus>;
  colabStatus?:()=>Promise<ColabMcpStatus>;
  colabModelInfo?:(repo:string)=>Promise<{context?:number;thinking:boolean;tools:boolean}>;
  checkColabModel?:(models?:ColabModel[],syncOnly?:boolean)=>Promise<ColabMcpStatus>;
  onOpenModelSettings?:(callback:(focusColab:boolean)=>void)=>()=>void;
  onBrowserOwnerChanged?: (callback: (change: BrowserOwnerChange)=>void) => ()=>void;
  openBrowserSource?: (url: string) => Promise<void>;
  captureBrowserPage?: (url: string) => Promise<{ title: string; url: string; text: string }>;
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
  deleteProject?: (id: string) => Promise<void>;
  saveProject?: (project: { id: string; title: string; workspaceId?: string }) => Promise<void>;
  setUiFrameRate?: (frameRate:FrameRate)=>Promise<void>;
  saveState?: (state: StorageState) => Promise<void>;
  reopenProject?: (projectId: string) => Promise<DirectorySelection>;
  onWorkspaceChanged?: (callback: (change: { projectId: string; relativeParent: string }) => void) => () => void;
  listDirectory?: (request: { workspaceId: string; relativePath: string; listingVersion?: string }) => Promise<{ entries: DirectoryEntry[]; listingVersion?: string } | { unchanged: true; listingVersion: string }>;
  mutateWorkspaceEntry?: (request: WorkspaceEntryOperation & { workspaceId: string; relativePath: string }) => Promise<void>;
  transferWorkspaceEntry?: (request: FolderTransferRequest) => Promise<FolderTransferResult>;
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
