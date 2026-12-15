// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Đọc danh sách hồ sơ SSH đã lưu ===
import { useEffect, useState } from 'react';
import type { SshProfile } from '../../config/terminal.config';

export function useSshBackgroundProfiles(enabled: boolean) {
  const bridge = typeof window === 'undefined' ? undefined : window.desktop?.terminal;
  const [profiles, setProfiles] = useState<SshProfile[]>([]);
  const [error, setError] = useState(false);

  // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Nạp lại khi mở phần chọn máy ===
  useEffect(() => {
    if (!enabled || !bridge) return;
    let active = true;
    void bridge.state(true).then(result => {
      if (!active) return;
      setProfiles(result.sshProfiles ?? []);
      setError(false);
    }).catch(() => {
      if (active) setError(true);
    });
    return () => { active = false; };
  }, [bridge, enabled]);

  return { profiles, error };
}
