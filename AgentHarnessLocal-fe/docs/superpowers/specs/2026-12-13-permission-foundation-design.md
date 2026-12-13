# Nền quyền thực thi

Phạm vi người dùng đã chọn: xây nền ba chế độ trước, chưa nối model hoặc vòng lặp công cụ. Rust là nơi quyết định; FE chỉ chọn chế độ theo phiên.

## Cách tiếp cận
Dùng một policy Rust chung cùng vé duyệt một lần. Không dùng prompt để ép model tuân thủ; chưa đưa executor/model vào giai đoạn này. Các thao tác tay hiện có (editor, Terminal, Run) tiếp tục là hành động người dùng, không giả làm tool của model.

## Ma trận
| Hành động | ask | assisted | full |
|---|---|---|---|
| Đọc/liệt kê/tìm trong dự án | cho phép | cho phép | cho phép |
| Ghi trong dự án | hỏi | cho phép | cho phép |
| Xóa trong dự án | hỏi | hỏi | cho phép |
| Chạy code trong box offline dùng bản sao | hỏi | cho phép | cho phép |
| Ngoài dự án, vùng bảo vệ, symlink, shell host, mạng | chặn | chặn | chặn |

Chỉ hỗ trợ ngôn ngữ Run đã có. Chưa có dự án vẫn có thể xin chạy trong box rỗng; không được đọc/ghi máy. Thiếu mode của phiên cũ mặc định ask; mode lạ không được lưu hoặc nâng quyền. Không cho chọn root máy/home/appdata/cache làm phạm vi dự án.

## Ràng buộc
Nguồn mode/root/revision là Store Rust, không nhận từ tool/model. Path chỉ tương đối trong root; kiểm tra từng thành phần, chặn symlink, mục nhạy cảm theo config, root xóa không được. Ghi yêu cầu parent tồn tại. Kiểm tra đường dẫn là preflight, không thay thế executor dùng descriptor/openat với O_NOFOLLOW; không có executor mới ở giai đoạn này.

Mỗi vé gắn owner, session, toàn bộ thao tác (gồm digest nội dung/lệnh), mode/revision/root và dấu vết inode đường dẫn. Duyệt từ UI tin cậy, một lần; từ chối không tạo quyền. Trước khi cấp Permit phải đọc lại Store và kiểm tra lại path. Đổi chế độ, dự án, revision hoặc path khiến vé cũ vô hiệu. Permit không Clone/Serialize; không có API execute. Không lưu vé qua restart; dọn khi owner đóng/reload, giới hạn số vé theo config.

## Giao diện nối tiếp
Native permission_check/permission_respond chỉ preflight và trả quyết định, không đọc nội dung file hoặc chạy code. Chuẩn bị Rust PermissionGate::consume cho executor giai đoạn sau; chỉ approved ticket hợp lệ mới tạo được Permit. Việc model/tool gọi thật và thẻ phê duyệt UI sẽ triển khai sau.

Bổ sung khi kiểm thử: dấu thế hệ SQLite của phiên và nonce native của dự án hủy vé cả khi A→B→A. Cache bảo vệ dùng đường dẫn thực qua symlink ancestor; regular file có hardlink bị chặn. Permit mang root/vùng bảo vệ native; box agent tương lai bắt buộc snapshot lọc vùng bảo vệ, không tái sử dụng nguyên bản sao Run thủ công. Việc kiểm tra từng mục trong thao tác đệ quy và descriptor khi thực thi thuộc giai đoạn executor.
