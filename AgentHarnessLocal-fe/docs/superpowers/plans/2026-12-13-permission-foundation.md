# Kế hoạch nền quyền
1. Viết kiểm thử đỏ cho ma trận ba mode, default/invalid mode, path/symlink/vùng bảo vệ, box-only, ràng buộc và tiêu thụ vé một lần.
2. Thêm config/types/policy/scope/gate Rust; lấy context từ Store. Kiểm tra mode lúc lưu, duyệt/vé không lưu bền.
3. Native preflight/respond chỉ cho UI tin cậy; lifecycle dọn owner. Không nối model/executor.
4. Chạy native, frontend/build; review độc lập nền quyền, sửa phát hiện; đóng gói/cập nhật file app không mở GUI.

Hoàn tất: 15 kiểm thử nền quyền mới (tổng 77 Rust), 145 frontend và TypeScript/Vite build đạt. Review độc lập đã duyệt sau khi sửa alias cache và thế hệ dự án/phiên chống A→B→A. Regression tests xác nhận ABA/hardlink thất bại trước fix, đạt sau fix. Không mở GUI và không nối executor/model.
