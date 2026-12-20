// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Trạng thái bridge và lưu lựa chọn notebook riêng ===
import { useEffect, useRef, useState } from 'react';
import { connectSelection, useSelectedColabModels } from '../services/colabModels.service';
import { type ColabModel, COLAB_STATUS_INTERVAL_MS } from '../../config/colab.config';
import type { ColabMcpStatus } from '../../config/colab.config';
import { persistColabNotebookId, savedColabNotebookId } from '../services/colabNotebook.service';
import { colabUrl, parseColabNotebookLink } from '../utils/colab.util';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Trạng thái trước khi bắt đầu kết nối ===
type ColabOperation = 'connect' | 'check' | 'load';
const IDLE_STATUS: ColabMcpStatus = { phase: 'idle' };

// === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Lấy bridge theo môi trường thực thi ===
function desktopBridge() {
  return typeof window === 'undefined' ? undefined : window.desktop;
}

export function useColabModelConnection() {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Trạng thái chỉ thuộc màn cài đặt ===
  const desktop = desktopBridge();
  const [status, setStatus] = useState<ColabMcpStatus>(IDLE_STATUS);
  const [operation, setOperation] = useState<ColabOperation | null>(null);
  const [error, setError] = useState('');

  // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Dừng theo dõi khi rời bảng hoặc chạy thao tác ===
  useEffect(() => {
    if (!desktop?.colabStatus || operation) return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    // Đọc trạng thái native và bỏ kết quả cũ sau khi dừng theo dõi.
    async function poll() {
      try {
        const next = await desktop?.colabStatus?.();
        if (!disposed && next) setStatus(next);
      } catch {
        // Lỗi IPC tạm thời được thử lại ở lần đọc sau.
      } finally {
        if (!disposed) timer = setTimeout(poll, COLAB_STATUS_INTERVAL_MS);
      }
    }
    void poll();
    return () => { disposed = true; clearTimeout(timer); };
  }, [desktop, operation]);

  // === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Gọi kiểm tra hoặc kết nối lại bằng bridge hiện có ===
  // Giữ nguyên ID đã lưu và tham số kết nối lại của bảng cài đặt.
  async function run(action: ColabOperation, models: ColabModel[] = []) {
    setOperation(action);
    setError('');
    try {
      if (!desktop) return;
      const next = action === 'connect'
        ? await connectSelection(desktop, savedColabNotebookId(), models, setStatus, () => setOperation('load'))
        : await desktop.checkColabModel?.(action === 'load' ? models : undefined);
      if (next) setStatus(next);
      if (action !== 'check' && next?.model === 'ready' && models.some(m => !next.loadedModels?.includes(m.repo))) {
        setError('Only some models loaded. Check GPU memory and try fewer models.');
      }
    } catch (cause) {
      const code = (cause as {code?: string} | null)?.code;
      setError(code === 'colab_sync' ? 'Could not update the model selection cell.'
        : code === 'colab_busy' ? 'Stop active Colab chats before changing models.'
        : code === 'colab_setup' ? 'Select a Colab GPU and retry. Check notebook dependencies if setup fails.'
        : code === 'colab_needs_model' ? 'No model loaded. Check the model ID, format and GPU memory.'
        : code === 'colab_memory' ? 'Not enough Colab GPU memory. Load fewer or smaller models.'
        : code === 'model_timeout' ? 'The model request exceeded the configured wait time.'
        : !code && action === 'connect' ? 'Could not start Colab MCP.' : 'Could not run the model in the Colab notebook.');
    } finally {
      setOperation(null);
    }
  }

  return desktop?.checkColabModel ? { status, operation, error, onAction: run } : undefined;
}

export function useColabNotebook() {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Phiên runtime và ID notebook của màn Colab ===
  const [status, setStatus] = useState<ColabMcpStatus | null>(null);
  const selected = useSelectedColabModels();
  const [notebookId, setNotebookId] = useState(savedColabNotebookId);
  const opening = useRef(false);
  const openRevision = useRef(0);

  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Địa chỉ dùng cho cả bridge và trình duyệt ===
  const url = colabUrl(notebookId);

  // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Bỏ phản hồi của lần đọc trước thao tác mở ===
  useEffect(() => {
    const desktop = desktopBridge();
    if (!desktop?.colabStatus) return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    // Lấy trạng thái runtime hiện hành khi không có thao tác mở đang chạy.
    async function poll() {
      try {
        if (!opening.current) {
          const revision = openRevision.current;
          const next = await desktop?.colabStatus?.();
          if (!disposed && revision === openRevision.current && next) setStatus(next);
        }
      } catch {
        // Lỗi IPC tạm thời được thử lại ở lần đọc sau.
      } finally {
        if (!disposed) timer = setTimeout(poll, COLAB_STATUS_INTERVAL_MS);
      }
    }
    void poll();
    return () => { disposed = true; clearTimeout(timer); };
  }, []);

  // === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Lưu link và mở đúng notebook qua desktop ===
  // Chuẩn hóa link trước khi lưu để bridge chỉ nhận ID Drive hợp lệ.
  function saveNotebookLink(draft: string) {
    const input = draft.trim();
    const id = input ? parseColabNotebookLink(input) : null;
    if (input && !id) return 'Enter a Google Colab notebook link.';
    try {
      persistColabNotebookId(id);
    } catch {
      return 'Could not save the notebook link.';
    }
    setNotebookId(id ?? undefined);
    return '';
  }

  // Trả về thao tác native khi có bridge để giao diện giữ link trình duyệt dự phòng.
  function openNotebook() {
    const desktop = desktopBridge();
    if (!desktop?.connectColab && !desktop?.openColab) return undefined;
    return launchNotebook();

    async function launchNotebook() {
      if (opening.current) return;
      opening.current = true;
      openRevision.current += 1;
      try {
        if (desktop?.connectColab) {
          setStatus({ phase: 'starting' });
          setStatus(await desktop.connectColab(notebookId, false, selected));
        } else {
          await desktop?.openColab?.(notebookId);
        }
      } catch {
        setStatus({
          phase: 'error',
          error: desktop?.connectColab ? undefined : 'Could not open Google Colab in the default browser.',
        });
      } finally {
        opening.current = false;
      }
    }
  }

  return { status, notebookId, url, onSaveLink: saveNotebookLink, onOpen: openNotebook };
}
