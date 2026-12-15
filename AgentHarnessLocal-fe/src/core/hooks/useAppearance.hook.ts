// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Snapshot UI dùng chung cho trang cài đặt và layout ===
import { useSyncExternalStore } from 'react';
import { getAppearance, subscribeAppearance, updateAppearance, updateBackgroundRunning, updateDefaultApprovalMode, updateSshBackground } from '../stores/appearance.store';

export function useAppearance() {
  // === [TẦNG 3 - BỐI CẢNH HỆ THỐNG & STORE]: Cùng dữ liệu ở mọi nơi trong renderer ===
  const state = useSyncExternalStore(subscribeAppearance,getAppearance,getAppearance);
  return {...state,updateAppearance,updateBackgroundRunning,updateDefaultApprovalMode,updateSshBackground};
}
