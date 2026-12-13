// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: State và cấu hình tĩnh, không truy cập DOM ===
import type { FileViewerAction, FileViewerState, OpenCodeFile } from '../../config/folder.config';
import { CODE_LANGUAGES } from '../../config/file-preview.config';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Không lưu file mẫu hoặc tự mở tab giả ===
export const INITIAL_FILE_VIEWER: FileViewerState = { folderModes: {}, view: 'chat', files: [], activeId: null };

// === [TẦNG 9 - HÀM TIỆN ÍCH THUẦN TÚY]: File lạ hiển thị văn bản; không thực thi mã ===
export function getCodeLanguage(filename: string) {
  const name = filename.toLowerCase();
  if (name === 'dockerfile' || name.startsWith('dockerfile.')) return 'dockerfile';
  const extension = name.slice(name.lastIndexOf('.') + 1);
  return Object.hasOwn(CODE_LANGUAGES, extension) ? CODE_LANGUAGES[extension as keyof typeof CODE_LANGUAGES] : 'plaintext';
}

export function normalizeCodeText(value: string) { return value.replace(/\r\n|\r/g, '\n'); }
export function getCodeDraft(file: OpenCodeFile) { return file.draft ?? normalizeCodeText(file.content); }
export function hasCodeChanges(file: OpenCodeFile) { return getCodeDraft(file).replace(/\r\n|\r/g, '\n') !== file.content.replace(/\r\n|\r/g, '\n'); }

export function fileViewerReducer(state: FileViewerState, action: FileViewerAction): FileViewerState {
  if (action.type === 'view') return { ...state, view: action.view };
  if (action.type === 'open') {
    const exists = state.files.some((file) => file.id === action.file.id);
    return { ...state, view: action.reveal === false ? state.view : 'code', activeId: action.file.id, files: exists ? state.files.map((file) => file.id === action.file.id ? action.file : file) : [...state.files, action.file] };
  }
  if (action.type === 'select') return state.files.some((file) => file.id === action.id) ? { ...state, view: action.reveal === false ? state.view : 'code', activeId: action.id } : state;
  if (action.type === 'close') {
    const index = state.files.findIndex((file) => file.id === action.id);
    if (index < 0) return state;
    const files = state.files.filter((file) => file.id !== action.id);
    const activeId = state.activeId === action.id ? files[Math.min(index, files.length - 1)]?.id ?? null : state.activeId;
    return { ...state, files, activeId, view: !files.length && state.view==='code' ? 'chat' : state.view };
  }
  if (action.type === 'edit') return { ...state, files: state.files.map((file) => file.id === action.id && file.status === 'ready' && (!file.image || file.image.mime === 'image/svg+xml') ? { ...file, draft: action.draft, saveError: null } : file) };
  if (action.type === 'restore-modes') return { ...state, folderModes: { ...action.modes, ...state.folderModes } };
  if (action.type === 'mode') return { ...state, folderModes: { ...state.folderModes, [action.scopeId]: action.mode } };
  if (action.type === 'saving') return { ...state, files: state.files.map((file) => file.id === action.id ? { ...file, saving: true, saveId: action.saveId, saveError: null } : file) };
  if (action.type === 'saved' || action.type === 'save-failed') return { ...state, files: state.files.map((file) => {
    if (file.id !== action.id || file.saveId !== action.saveId) return file;
    if (action.type === 'save-failed') return { ...file, saving: false, saveError: action.error };
    return { ...file, ...action.result, draft: getCodeDraft(file) === action.snapshot ? normalizeCodeText(action.result.content) : getCodeDraft(file), saving: false, saveError: null };
  }) };
  const files = state.files.map((file) => {
    if (file.id !== action.id || file.requestId !== action.requestId) return file;
    return action.type === 'loaded' ? { ...file, ...action.result, draft: normalizeCodeText(action.result.content), canSave: file.canSave && (!action.result.image || action.result.image.mime === 'image/svg+xml'), status: 'ready' as const, error: null, saveError: null } : { ...file, status: 'error' as const, error: action.error };
  });
  return { ...state, files };
}
