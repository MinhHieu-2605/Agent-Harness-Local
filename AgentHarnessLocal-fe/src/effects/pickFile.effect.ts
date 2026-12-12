// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Bộ chọn OS chỉ trả capability file được chọn ===
import type { CodeFileSource } from '../config/folder.config';

// === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: undefined dùng input web, null là hủy ===
export async function pickFile(): Promise<CodeFileSource | null | undefined> {
  if (!window.desktop?.pickFile) return undefined;
  const selected = await window.desktop.pickFile();
  return selected ? { ...selected, id: `native-file-${selected.fileId}` } : null;
}
