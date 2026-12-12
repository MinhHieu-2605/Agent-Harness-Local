// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Hình học thuần túy, không truy cập DOM ===
import type { PanelLimits, PanelWidths, ResizablePanel } from '../../config/panels.config';

// === [TẦNG 9 - HÀM TIỆN ÍCH THUẦN TÚY]: Chừa vùng nội dung, không để tổng cột vượt cửa sổ ===
export function resolvePanelWidths(preferred: PanelWidths, chatOpen: boolean, folderOpen: boolean, viewport: number, limits: PanelLimits): PanelWidths {
  const showChat = chatOpen && !(folderOpen && viewport <= limits.compact);
  const count = Number(showChat) + Number(folderOpen);
  const available = Math.max(0, viewport - limits.sidebar);
  const reserve = Math.min(limits.main, Math.max(0, available - count * limits.min));
  const budget = available - reserve;
  const folderMinimum = folderOpen ? Math.min(limits.min, budget) : 0;
  const chat = showChat ? Math.min(limits.max, Math.max(limits.min, preferred.chat), Math.max(0, budget - folderMinimum)) : 0;
  const folder = folderOpen ? Math.min(limits.max, Math.max(limits.min, preferred.folder), Math.max(0, budget - chat)) : 0;
  return { chat, folder };
}

export function resizePanel(start: number, delta: number, side: ResizablePanel, maximum: number, limits: PanelLimits) {
  const raw = start + (side === 'chat' ? delta : -delta);
  return { width: Math.min(Math.max(limits.min, raw), maximum), close: raw <= limits.collapse };
}
