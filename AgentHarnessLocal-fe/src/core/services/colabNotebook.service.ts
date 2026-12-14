// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Khóa lưu cục bộ và bộ kiểm tra ID ===
import { COLAB_NOTEBOOK_KEY } from '../../config/colab.config';
import { isColabNotebookId } from '../utils/colab.util';

// === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Lấy hoặc cập nhật notebook riêng trên máy ===
// Đọc lại ID hợp lệ, dùng notebook mẫu khi chưa có cài đặt.
export function savedColabNotebookId(): string | undefined {
  try {
    const saved = typeof window === 'undefined' ? null : window.localStorage.getItem(COLAB_NOTEBOOK_KEY);
    return isColabNotebookId(saved) ? saved : undefined;
  } catch {
    return undefined;
  }
}

// Ghi ID đã xác thực hoặc xóa lựa chọn để quay lại notebook mẫu.
export function persistColabNotebookId(id: string | null) {
  if (id) window.localStorage.setItem(COLAB_NOTEBOOK_KEY, id);
  else window.localStorage.removeItem(COLAB_NOTEBOOK_KEY);
}
