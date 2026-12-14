// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Địa chỉ Colab và định dạng ID đã cấu hình ===
import { COLAB_HOME, COLAB_NOTEBOOK_ID } from '../../config/colab.config';

// === [TẦNG 9 - HÀM TIỆN ÍCH THUẦN TÚY]: Kiểm tra ID và chuyển đổi liên kết Drive ===
export function isColabNotebookId(value: unknown): value is string {
  return typeof value === 'string' && COLAB_NOTEBOOK_ID.test(value);
}

export function parseColabNotebookLink(value: string): string | null {
  try {
    const url = new URL(value.trim());
    if (url.origin !== new URL(COLAB_HOME).origin || url.username || url.password) return null;
    const id = /^\/drive\/([^/]+)\/?$/.exec(url.pathname)?.[1];
    return isColabNotebookId(id) ? id : null;
  } catch {
    return null;
  }
}

export function colabUrl(notebookId?: string): string {
  return isColabNotebookId(notebookId) ? `${COLAB_HOME}drive/${notebookId}` : COLAB_HOME;
}
