// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: State nghiệp vụ file; I/O nằm tại API bridge ===
import { useEffect, useReducer, useRef, useState } from 'react';
import type { CodeEditorMode, CodeFileSource } from '../../config/folder.config';
import { storageBootstrap, persistStorageMutation } from '../services/sessionPersistence.service';
import { readFilePreview, saveFilePreview } from '../../api/filePreview.api';
import { readProjectSource } from '../services/projectSource.service';
import type { ProjectSourceLine } from '../../config/projectAnalysis.config';
import { fileViewerReducer, getCodeDraft, hasCodeChanges, INITIAL_FILE_VIEWER } from '../utils/fileViewer.util';
import { createProjectSourceFile, loadingCodeFile } from '../utils/projectSource.util';

export function useFileViewer(projectId: string | null = null) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: ID không dựa vào basename, mỗi yêu cầu có phiên bản ===
  const [state, dispatch] = useReducer(fileViewerReducer, INITIAL_FILE_VIEWER);
  const files = useRef(state.files);
  files.current = state.files;
  const [preferencesReady, setPreferencesReady] = useState(false);
  const [storageError, setStorageError] = useState<string | null>(null);
  const sources = useRef(new Map<string, CodeFileSource>());
  const saving = useRef(new Set<string>());
  const counter = useRef(0);
  const mounted = useRef(true);
  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Đóng cửa sổ cần giữ các bản sửa chưa lưu ===
  const scopeId = state.files.find((file) => file.id === state.activeId)?.scopeId ?? projectId ?? 'loose-files';
  const mode = Object.hasOwn(state.folderModes, scopeId) ? state.folderModes[scopeId] : 'view';
  const hasUnsavedChanges = state.files.some((file) => file.saving || hasCodeChanges(file));
  // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Kết quả đọc sau khi unmount không cập nhật state ===
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; sources.current.clear(); }; }, []);

  useEffect(() => {
    const bridge = window.desktop;
    if (!bridge?.storageBootstrap) return;
    let active = true;
    void storageBootstrap(bridge).then((boot) => {
      if (!active) return;
      const value = boot.settings.folderModes;
      const modes = value && typeof value === 'object' && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).filter(([, mode]) => mode === 'view' || mode === 'edit')) as Record<string, CodeEditorMode> : {};
      dispatch({ type: 'restore-modes', modes }); setPreferencesReady(true);
    }).catch((error) => { if (active) setStorageError(String(error)); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (preferencesReady && window.desktop?.saveState) void persistStorageMutation('state-file-modes', () => window.desktop!.saveState!({ settings: { folderModes: state.folderModes } })).catch((error) => setStorageError(String(error)));
  }, [preferencesReady, state.folderModes]);

  // === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Các callback chỉ điều phối file đang được người dùng mở ===
  // Mở tab đã có hoặc bắt đầu đọc nguồn mới; không trộn file trùng tên giữa dự án.
  function openFile(source: CodeFileSource, reveal = true) {
    if (sources.current.has(source.id)) { dispatch({ type: 'select', id: source.id, reveal }); return; }
    sources.current.set(source.id, source);
    void loadFile(source, reveal);
  }
  function openProjectSource(projectId: string, citation: ProjectSourceLine, reveal = true) {
    const source = createProjectSourceFile(projectId, citation);
    if (!source) return;
    sources.current.set(source.id, source);
    void loadFile(source, reveal);
  }
  // Giữ File thật từ bộ chọn web cho đến khi tab đóng.
  function openBrowserFiles(files: File[]) {
    for (const file of files) openFile({ id: `browser-file-${++counter.current}`, name: file.name, path: file.name, browserFile: file });
  }
  // Ticket chặn kết quả cũ sau khi reload, đóng hoặc mở lại tab cùng ID.
  async function loadFile(source: CodeFileSource, reveal: boolean) {
    if (saving.current.has(source.id)) return;
    const requestId = ++counter.current;
    dispatch({ type: 'open', file: loadingCodeFile(source, requestId), reveal });
    try {
      const result = await (source.citation ? readProjectSource(source) : readFilePreview(source));
      if (mounted.current) dispatch({ type: 'loaded', id: source.id, requestId, result });
    } catch (error) {
      if (mounted.current) dispatch({ type: 'failed', id: source.id, requestId, error: error instanceof Error ? error.message : 'Unable to read this file.' });
    }
  }
  // Đóng tab chỉ bỏ tham chiếu trong bộ nhớ, không xóa file thật.
  function closeFile(id: string) { if (saving.current.has(id)) return; sources.current.delete(id); dispatch({ type: 'close', id }); }
  function closeFileIfClean(id: string) {
    const file = files.current.find(item => item.id === id);
    if (!file || file.saving || saving.current.has(id) || hasCodeChanges(file)) return false;
    closeFile(id);
    return true;
  }
  // Reload giữ định danh và không cấp thêm đường dẫn mới cho bridge.
  function reloadFile(id: string) { const source = sources.current.get(id); if (source) void loadFile(source, false); }
  // Lưu snapshot theo file; giữ phần người dùng vừa sửa tiếp trong lúc chờ Save.
  async function saveFile(id: string) {
    const file = state.files.find((item) => item.id === id);
    const source = sources.current.get(id);
    if (!file || !source || file.status !== 'ready' || !file.canSave || !hasCodeChanges(file) || saving.current.has(id)) return;
    const snapshot = getCodeDraft(file);
    const saveId = ++counter.current;
    saving.current.add(id); dispatch({ type: 'saving', id, saveId });
    try {
      const result = await saveFilePreview(source, snapshot, file.version);
      if (mounted.current) dispatch({ type: 'saved', id, saveId, snapshot, result });
    } catch (error) {
      if (mounted.current) dispatch({ type: 'save-failed', id, saveId, error: error instanceof Error ? error.message : 'Unable to save this file.' });
    } finally { saving.current.delete(id); }
  }
  // Edit/View thuộc cả cây dự án; bản nháp vẫn được giữ riêng cho từng file.
  function editFile(id: string, draft: string) { dispatch({ type: 'edit', id, draft }); }
  function setFolderMode(mode: CodeEditorMode, targetScope = scopeId) { dispatch({ type: 'mode', scopeId: targetScope, mode }); }
  // Chuyển màn xem không tháo state của chat hoặc dữ liệu code.
  function showChat() { dispatch({ type: 'view', view: 'chat' }); }
  function showBrowser() { dispatch({type:'view',view:'browser'}); }
  function showCode() { dispatch({ type: 'view', view: 'code' }); }
  function selectFile(id: string, reveal = true) { dispatch({ type: 'select', id, reveal }); }
  // Trả vị trí cây theo ID tab để layout đồng bộ highlight mà không đọc lại file.
  function getFileLocation(id: string) { const source = sources.current.get(id); return source && !source.citation ? { projectId: source.projectId, path: source.path } : null; }
  return { mode, storageError, hasUnsavedChanges, editFile, setFolderMode, saveFile, getFileLocation, ...state, openFile, openProjectSource, openBrowserFiles, closeFile, closeFileIfClean, reloadFile, showChat, showCode, showBrowser, selectFile };
}
