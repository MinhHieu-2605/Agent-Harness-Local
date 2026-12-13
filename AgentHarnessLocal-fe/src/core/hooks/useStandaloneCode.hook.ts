// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Renderer rời xem snapshot và gửi hành động ===
import { useEffect, useRef, useState } from 'react';
import type { CodeWindowAction, CodeWindowSnapshot } from '../../config/codeWindow.config';
import { getCodeWindowSnapshot, onCodeWindowSnapshot, sendCodeWindowAction } from '../../api/codeWindow.api';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Đảm bảo gửi Edit trước Save hoặc Dock ===
let actions: Promise<void> = Promise.resolve();
export function queueCodeAction(action: CodeWindowAction) {
  const next = actions.catch(() => {}).then(() => sendCodeWindowAction(action));
  actions = next;
  return next;
}

export function useStandaloneCode() {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Gõ ngay, giữ draft cho đến khi cửa sổ chính xác nhận ===
  const [snapshot, setSnapshot] = useState<CodeWindowSnapshot | null>(null);
  const [drafts, setDrafts] = useState<Record<string, { draft: string; sequence: number }>>({});
  const [error, setError] = useState('');
  const sequence = useRef(Date.now() * 1000);

  // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Đăng ký listener trước khi lấy snapshot đầu tiên ===
  useEffect(() => {
    let active = true;
    function accept(value: CodeWindowSnapshot | null) {
      if (!active || !value) return;
      setSnapshot(current => !current || value.revision > current.revision ? value : current);
    }
    const stop = onCodeWindowSnapshot(accept);
    void stop.then(getCodeWindowSnapshot).then(accept).catch(failure => {
      if (active) setError(String(failure));
    });
    return () => { active = false; void stop.then(unlisten => unlisten()).catch(() => {}); };
  }, []);

  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Chỉ phủ những bản gõ chưa được xác nhận ===
  const files = snapshot?.files.map(file => {
    const draft = drafts[file.id];
    return draft && draft.sequence > snapshot.acknowledgedEdit ? { ...file, draft: draft.draft } : file;
  }) ?? [];

  // === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Gửi thao tác qua hàng đợi dùng chung với đóng cửa sổ ===
  function send(action: CodeWindowAction) { void queueCodeAction(action).catch(failure => setError(String(failure))); }

  function edit(id: string, draft: string) {
    const next = ++sequence.current;
    setDrafts(previous => ({ ...previous, [id]: { draft, sequence: next } }));
    send({ kind: 'edit', id, draft, sequence: next });
  }

  return { snapshot, files, error, send, edit };
}
