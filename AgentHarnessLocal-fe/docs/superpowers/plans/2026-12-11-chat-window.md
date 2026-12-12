# Chat Window Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans for inline implementation.

**Goal:** Khung chat ở Trang chủ, composer, ba chế độ phê duyệt và ô chọn mô hình trống khi chưa cấu hình.

**Architecture:** ChatSession giữ bản nháp, chế độ phê duyệt, mô hình và tin nhắn trong core hook. Layout truyền dữ liệu qua Outlet context; HomePage điều phối các component nhận props. Mô hình cấu hình hiện là mảng rỗng; không tạo model hoặc phản hồi giả, không cấp quyền công cụ/OS. Mỗi phiên giữ thiết lập riêng.

- [x] Viết test state theo phiên, giữ draft khi chưa có model, menu ba chế độ, selector model trống và phạm vi route; chạy RED.
- [x] Thêm cấu hình, cập nhật core; dựng ChatWindow, ChatComposer, ChatPermissionMenu và các icon TSX có ID.
- [x] Chạy suite/build/desktop smoke, review cuối; cập nhật AppImage tại đường dẫn shortcut Desktop bằng thay file nguyên tử.

Giao diện theo màu/khoảng cách dùng chung. Các chế độ là cấu hình UI của phiên; thực thi agent/phê duyệt yêu cầu thật cần runtime về sau. Không tự khởi động lại app đang có dữ liệu tạm.

Review cuối: không phát hiện lỗi quan trọng trong thay đổi chat và tương tác với xóa/tìm/chọn phiên. 25 test và build đã đạt.

AppImage Linux đã được cập nhật nguyên tử, desktop smoke đã đạt. Không tự đóng app đang chạy.
