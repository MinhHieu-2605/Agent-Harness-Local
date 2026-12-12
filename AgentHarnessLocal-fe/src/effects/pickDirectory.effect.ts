// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Chỉ trao đổi dữ liệu thư mục, không giữ state nghiệp vụ ===
import type { BrowserReadableFile, DirectoryEntry, DirectorySelection } from '../config/folder.config';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Kiểu tối thiểu cho API thư mục của trình duyệt ===
interface BrowserFileHandle { name: string; kind: 'file'; getFile?: () => Promise<File>; }
interface BrowserDirectoryHandle {
  name: string;
  kind: 'directory';
  values: () => AsyncIterable<BrowserDirectoryHandle | BrowserFileHandle>;
}
type DirectoryPickerWindow = Window & {
  showDirectoryPicker?: (options: { mode: 'read' }) => Promise<BrowserDirectoryHandle>;
};

// === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Đọc tên/đường dẫn, không đọc nội dung hoặc upload file ===
async function collectEntries(directory: BrowserDirectoryHandle, prefix: string, entries: DirectoryEntry[], sources: Record<string, BrowserReadableFile>) {
  for await (const handle of directory.values()) {
    const relativePath = prefix ? `${prefix}/${handle.name}` : handle.name;
    entries.push({ relativePath, kind: handle.kind });
    if (handle.kind === 'directory') await collectEntries(handle, relativePath, entries, sources);
    else if (handle.getFile) sources[relativePath] = handle as BrowserReadableFile;
  }
}

// undefined: thiếu API để dùng input dự phòng; null: đã hủy, không mở thêm bộ chọn khác.
export async function pickDirectory(): Promise<DirectorySelection | null | undefined> {
  if (window.desktop) return window.desktop.pickDirectory();
  const pickerWindow = window as DirectoryPickerWindow;
  if (!pickerWindow.showDirectoryPicker) return undefined;
  try {
    const directory = await pickerWindow.showDirectoryPicker({ mode: 'read' });
    const entries: DirectoryEntry[] = [];
    const fileSources: Record<string, BrowserReadableFile> = Object.create(null);
    await collectEntries(directory, '', entries, fileSources);
    return Object.keys(fileSources).length ? { name: directory.name, entries, fileSources } : { name: directory.name, entries };
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return null;
    throw error;
  }
}
