// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: File từ xa chỉ lưu nội dung xem trong bộ nhớ ===
import { useRef, useState } from 'react';
import { SSH_OPEN_FILE_LIMIT } from '../../config/folder.config';
import type { CodeEditorMode, OpenCodeFile } from '../../config/folder.config';
import { getCodeDraft, getCodeLanguage, hasCodeChanges } from '../utils/fileViewer.util';

// === [TẦNG 9 - HÀM TIỆN ÍCH THUẦN TÚY]: Phân biệt cùng đường dẫn trên hai máy ===
function fileId(scope: string, path: string) { return JSON.stringify([scope, path]); }

export function useSshFiles(scope: string | null, sessionId: string | null) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: File và lựa chọn theo máy chủ ===
  const [files, setFiles] = useState<OpenCodeFile[]>([]);
  const [selection, setSelection] = useState<Record<string, string | null>>({});
  const [error, setError] = useState<string | null>(null);
  const request = useRef(0);
  const pendingSaves = useRef(new Set<string>());
  const [modes, setModes] = useState<Record<string, CodeEditorMode>>({});
  const [discard, setDiscard] = useState<{ id: string; kind: 'close' | 'reload' } | null>(null);
  const write = typeof window === 'undefined' ? undefined : window.desktop?.saveSshFile;
  const read = typeof window === 'undefined' ? undefined : window.desktop?.readSshFile;

  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Ẩn tab máy khác và giữ nội dung đã tải ===
  const current = files.filter(file => file.scopeId === scope);
  const activeId = scope ? selection[scope] ?? null : null;
  const discardFile = current.find(file => file.id === discard?.id);
  const hasUnsavedChanges = files.some(file => file.saving || hasCodeChanges(file));

  // === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Đọc theo phiên hợp lệ và bỏ phản hồi cũ ===
  // Tải mới qua SFTP. Tab bị đóng hoặc tải lại sẽ bỏ qua dữ liệu của lượt cũ.
  async function load(file: OpenCodeFile) {
    if (!read || !sessionId) return;
    const requestId = ++request.current;
    const loading = { ...file, requestId, status: 'loading' as const, error: null };
    setFiles(previous => previous.some(item => item.id === file.id)
      ? previous.map(item => item.id === file.id ? loading : item) : [...previous, loading]);
    function apply(patch: Partial<OpenCodeFile>) {
      setFiles(previous => previous.map(item => item.id === file.id && item.requestId === requestId
        ? { ...item, ...patch } : item));
    }
    try {
      const result = await read(sessionId, file.path);
      apply({ ...result, draft: undefined, saveError: null, canSave: true, status: 'ready' });
    } catch (failure) {
      apply({ status: file.status === 'ready' ? 'ready' : 'error', error: String(failure) });
    }
  }

  // Ghi đúng snapshot hiện tại; thay đổi gõ thêm lúc đang lưu vẫn là bản nháp.
  async function save(id: string) {
    const file = current.find(candidate => candidate.id === id);
    if (!file || file.status !== 'ready' || !file.version || !hasCodeChanges(file)
      || pendingSaves.current.has(id)) return;
    if (!write || !sessionId) {
      setFiles(previous => previous.map(item => item.id === id
        ? { ...item, saveError: 'Reconnect to the SSH server before saving.' } : item));
      return;
    }
    const draft = getCodeDraft(file);
    pendingSaves.current.add(id);
    setFiles(previous => previous.map(item => item.id === id ? { ...item, saving: true, saveError: null } : item));
    try {
      const result = await write(sessionId, file.path, draft, file.version);
      setFiles(previous => previous.map(item => item.id === id ? {
        ...item, ...result, saving: false, saveError: null,
        draft: getCodeDraft(item) === draft ? undefined : item.draft,
      } : item));
    } catch (failure) {
      setFiles(previous => previous.map(item => item.id === id
        ? { ...item, saving: false, saveError: String(failure) } : item));
    } finally {
      pendingSaves.current.delete(id);
    }
  }

  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Chuyển vùng xem, đóng hoặc tải lại tab ===
  function select(id: string | null) {
    if (scope) setSelection(previous => ({ ...previous, [scope]: id }));
    setError(null);
  }

  function open(path: string) {
    if (!scope || !sessionId) return;
    const id = fileId(scope, path);
    if (current.some(file => file.id === id)) { select(id); return; }
    if (files.length >= SSH_OPEN_FILE_LIMIT) {
      setError('Close a remote file before opening another.');
      return;
    }
    const name = path.split('/').at(-1) ?? path;
    select(id);
    void load({ id, name, path, requestId: 0, scopeId: scope, language: getCodeLanguage(name),
      status: 'loading', size: 0, encoding: 'UTF-8', content: '', error: null });
  }

  function setMode(mode: CodeEditorMode) {
    if (activeId) setModes(old => ({ ...old, [activeId]: mode }));
  }

  function edit(id: string, draft: string) {
    setFiles(previous => previous.map(file => file.id === id ? { ...file, draft } : file));
  }

  function perform(id: string, kind: 'close' | 'reload') {
    const file = current.find(candidate => candidate.id === id);
    if (!file || pendingSaves.current.has(id)) return;
    if (kind === 'reload') {
      if (file.status !== 'loading') void load(file);
      return;
    }
    if (activeId === id) select(current.filter(item => item.id !== id).at(-1)?.id ?? null);
    setFiles(previous => previous.filter(item => item.id !== id));
    setModes(previous => {
      const next = { ...previous };
      delete next[id];
      return next;
    });
  }

  function requestAction(id: string, kind: 'close' | 'reload') {
    const file = current.find(candidate => candidate.id === id);
    if (!file || file.saving) return;
    if (hasCodeChanges(file)) setDiscard({ id, kind });
    else perform(id, kind);
  }

  function confirmDiscard() {
    if (discard) perform(discard.id, discard.kind);
    setDiscard(null);
  }

  return {
    files: current, activeId, modes, setMode, hasUnsavedChanges,
    canRead: Boolean(sessionId && read), canSave: Boolean(sessionId && write),
    error, open, select, edit, save, discardFile, confirmDiscard,
    cancelDiscard: () => setDiscard(null),
    close: (id: string) => requestAction(id, 'close'),
    reload: (id: string) => requestAction(id, 'reload'),
  };
}
