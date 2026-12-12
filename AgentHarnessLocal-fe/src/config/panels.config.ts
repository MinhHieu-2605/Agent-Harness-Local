// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Kiểu dữ liệu hình học; giá trị hiển thị đọc từ CSS tokens ===
export type ResizablePanel = 'chat' | 'folder';
export interface PanelWidths { chat: number; folder: number; }
export interface PanelLimits { min: number; max: number; collapse: number; main: number; sidebar: number; compact: number; }
