---
name: ui-components
description: Áp dụng hệ thống giao diện chung khi tạo, chỉnh sửa hoặc rà soát component React trong Apex Local.
metadata:
  globs: "src/components/**/*.tsx;src/layouts/**/*.tsx;src/pages/**/*.tsx"
---

# Tầng 2 · Quy tắc cốt lõi

Skill này giúp dùng cùng component, icon và màu ngữ nghĩa khi thêm hoặc sửa giao diện Apex Local.

- **UI-01 · Thành phần chung.** Kiểm tra [thư mục UI chung](../../../../../AgentHarnessLocal-fe/src/components/ui) trước khi tạo một biến thể mới. Dùng props và hành vi sẵn có khi chúng đáp ứng yêu cầu.
- **UI-02 · Màu theo hành động.** Xóa dùng màu đỏ, dừng hoặc ngắt kết nối dùng màu vàng, trạng thái đã kết nối dùng màu xanh. Dùng [token giao diện của app](../../../../../AgentHarnessLocal-fe/src/styles/tokens.css).
- **UI-03 · Xác nhận xóa.** Khi luồng yêu cầu xác nhận, gọi hành động xóa từ callback xác nhận. Nút Hủy, nút đóng và Escape chỉ đóng hộp thoại.

Nếu cần triển khai thao tác xóa, đọc [hướng dẫn nút và xác nhận](../../../layer-3/frontend/ui-components/delete-action.md).
