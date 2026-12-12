// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Nhận phiên hiện tại từ layout, giao diện tách thành component ===
import { useOutletContext } from 'react-router-dom';
import type { ChatWindowProps } from '../../components/shared/ChatWindow';
import { ChatWindow } from '../../components/shared/ChatWindow';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Kiểu ngữ cảnh dùng chung đã định nghĩa tại config ===
// === [TẦNG 9 - HÀM TIỆN ÍCH THUẦN TÚY]: Màn này không cần helper riêng ===
export function HomePage() {
  // === [TẦNG 3 - BỐI CẢNH HỆ THỐNG & STORE]: Router cung cấp dữ liệu và thao tác core của phiên ===
  const chat = useOutletContext<ChatWindowProps>();
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Bản nháp và thiết lập được giữ trong core theo phiên ===
  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Giao cho ChatWindow tính cờ hiển thị từ props ===
  // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Chưa gọi mô hình hoặc chạy tác vụ nền ===
  // === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Thao tác dữ liệu được chuyển về core bằng callback ===
  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Composer và menu xử lý tương tác UI cục bộ ===
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Chỉ Trang chủ có cửa sổ chat ===
  return <ChatWindow {...chat} />;
}
