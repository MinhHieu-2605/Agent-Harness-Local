import { createContext, useContext, type ComponentPropsWithoutRef } from 'react';

export const LiveActivityContext = createContext(false);

// Mở khi khung xuất hiện. Giữ nguyên lựa chọn đóng/mở của người dùng khi nhận thêm dữ liệu.
export function ChatActivityDetails({open, ...props}: ComponentPropsWithoutRef<'details'>) {
  const live = useContext(LiveActivityContext);
  return <details {...props} open={live || open} />;
}
