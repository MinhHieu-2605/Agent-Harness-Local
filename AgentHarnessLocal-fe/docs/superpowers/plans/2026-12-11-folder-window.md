# Folder Window Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Nút Folder mở thư mục thật và hiển thị cây thu/mở trong cửa sổ bên phải.

**Architecture:** config định nghĩa dữ liệu cây; core/utils dựng cây thuần và core/hooks giữ thư mục đã chọn. effects gọi bộ chọn thư mục của trình duyệt; components nhận dữ liệu qua props. Layout giữ trạng thái cửa sổ, không gọi API. Icon file là TSX có ID theo quy ước đã được chủ dự án yêu cầu.

**Tech Stack:** React, TypeScript, File System Access khi khả dụng, webkitdirectory dự phòng, CSS tokens; không thêm dependency.

- [x] Viết và chạy test cho cây nhiều cấp, thư mục rỗng, thứ tự thư mục trước file, đường dẫn trùng và tên đặc biệt; xác nhận fail khi chưa triển khai.
- [x] Thêm folder.config.ts, buildFileTree.util.ts, useWorkspaceFolder.hook.ts và pickDirectory.effect.ts; kiểm thử chọn thư mục trực tiếp, hủy và đường dự phòng.
- [x] Thêm FolderPicker, FileTreeItem, FolderWindow; nối FileActions/MainLayout và token/CSS dùng chung. Đóng cửa sổ không xóa dữ liệu; chọn thư mục mới thay cây cũ.
- [x] Chạy test, build và rà rules. Kiểm tra chọn thư mục/dựng cây/thu mở qua UI nếu công cụ trình duyệt hỗ trợ bộ chọn file.

Phạm vi hiện tại: cửa sổ cây thư mục và chọn dòng file. Đọc/sửa nội dung file sẽ là bước tiếp theo; không thêm trình soạn thảo trong thay đổi này. Bộ chọn dự phòng không cung cấp thư mục rỗng. Không có Git metadata trong workspace để tạo commit/worktree.

## Điều chỉnh theo yêu cầu app desktop

Ruling: chủ dự án yêu cầu đóng gói app để mở folder native. Thêm Electron main/preload và filesystem adapter trong desktop/ (ngoài src, giữ nguyên 9 tầng frontend); bridge chỉ công bố pickDirectory, dùng context isolation và sandbox. App dùng HashRouter và base tương đối để tải qua file://. Tạo AppImage Linux x64, test đọc filesystem thật và kiểm tra khởi động runtime. Không dùng trình duyệt làm bản giao app.

Final review: đã sửa lỗi thư mục con EACCES làm hỏng toàn bộ cây. Test filesystem thật tái hiện lỗi trước khi sửa, sau đó giữ nhánh và đánh dấu Không thể đọc; thư mục gốc không đọc được vẫn báo lỗi. Không có phát hiện còn hoãn.

Kết quả: 13/13 test đạt; build và desktop:check đạt. Đã tạo AppImage Linux x64. Bộ chọn native được nối qua bridge và filesystem adapter có test thật; bài headless chỉ kiểm tra khởi động, không tự thao tác dialog hệ điều hành.
