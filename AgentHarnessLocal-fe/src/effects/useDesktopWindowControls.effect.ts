// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Cầu nối desktop và listener vòng đời cửa sổ ===
import { useEffect, useState } from 'react';
import type { DesktopWindowTarget } from '../config/folder.config';

export function useDesktopWindowControls(target: DesktopWindowTarget) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Trạng thái đến từ OS, không đoán bằng kích thước màn hình ===
  const [isMaximized, setIsMaximized] = useState(false);
  const [error, setError] = useState('');
  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Web không có các chức năng native ===
  const bridge = typeof window === 'undefined' ? undefined : window.desktop;
  const available = Boolean(bridge?.getWindowState);

  // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Hủy subscribe và bỏ kết quả trễ sau khi unmount ===
  useEffect(() => {
    if (!bridge?.getWindowState) return;
    let active = true;
    let receivedEvent = false;
    const unsubscribe = bridge.onWindowState((state) => {
      if (!active || state.target !== target) return;
      receivedEvent = true;
      setIsMaximized(state.isMaximized);
    });
    bridge.getWindowState(target).then((state) => { if (active && !receivedEvent) setIsMaximized(state.isMaximized); }).catch(() => { if (active) setError('Could not read window state.'); });
    return () => { active = false; unsubscribe(); };
  }, [bridge, target]);

  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Chỉ gọi channel cố định từ thao tác người dùng ===
  async function minimize() { try { setError(''); await bridge?.minimizeWindow(target); } catch { setError('Could not minimize the window.'); } }
  async function toggleMaximize() { try { setError(''); await bridge?.toggleMaximizeWindow(target); } catch { setError('Could not resize the window.'); } }
  async function close() { try { setError(''); await bridge?.closeWindow(target); } catch { setError('Could not close the window.'); } }
  return { available, isMaximized, error, onMinimize: minimize, onToggleMaximize: toggleMaximize, onClose: close };
}
