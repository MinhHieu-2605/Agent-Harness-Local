# Project Folder Dialog Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans for inline implementation.

**Goal:** Tạo dự án và mở thư mục dùng cùng form có tên dự án và bộ chọn folder.

**Architecture:** ProjectDialog giữ bản nháp UI, FolderPicker dùng bridge native có sẵn. Hook core điều phối tạo dự án và gắn cây thư mục theo ID; layout chỉ mở/đóng và chuyển callback. Hủy không tạo dữ liệu. Tên dự án độc lập với tên folder gốc.

- [x] Test form hai field, tên folder đã chọn, tên dự án trên cửa sổ cây và thao tác mở folder của dòng dự án; xác nhận fail trước triển khai.
- [x] Thêm ProjectDialog và hook điều phối; sửa hai điểm vào và liên kết cây theo ID dự án.
- [x] Chạy suite/build/audit/desktop smoke; đóng gói lại AppImage và cập nhật nguyên tử file mà shortcut Desktop đang trỏ tới.

App đang chạy chưa có lưu trạng thái lâu dài nên không tự tắt app của người dùng khi thay bản đóng gói. Bản cập nhật xuất hiện khi mở lại app.

Kết quả: 18/18 test đạt, build/desktop smoke/audit đạt. Review cuối không có lỗi quan trọng. AppImage đã cập nhật nguyên tử, không dừng app đang chạy.
