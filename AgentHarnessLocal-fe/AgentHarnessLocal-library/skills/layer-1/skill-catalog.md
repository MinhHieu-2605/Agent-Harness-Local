# Tầng 1 · Mục lục kho skill

| Nhóm | Phạm vi |
| --- | --- |
| [Frontend](frontend/frontend-skills.md) | Giao diện React, thành phần dùng chung, luồng tương tác và trợ năng. |
| [Backend](backend/backend-skills.md) | Nghiệp vụ, API, lưu trữ và xử lý ở phía máy chủ hoặc Rust native. |
| [Security](security/security-skills.md) | Rà soát phòng thủ, kiểm soát quyền, bảo vệ dữ liệu và quản lý bí mật. |

## Cách Agent tra cứu

1. Chọn nhóm theo mục đích của tác vụ. Một tác vụ có thể cần nhiều nhóm. Ví dụ, thêm thao tác xóa có thể cần Frontend cho hộp thoại, Backend cho nghiệp vụ và Security nếu thay đổi quyền xóa.
2. Trong mục lục nhóm, chọn skill theo tên người dùng gọi hoặc theo mô tả. Mở `SKILL.md` của skill ở tầng 2 để xác nhận phạm vi và đọc các quy tắc. Với file mới, có thể đối chiếu đường dẫn dự kiến với `metadata.globs` nếu skill có khai báo.
3. Mở hướng dẫn ở tầng 3 hoặc mẫu ở tầng 4 theo liên kết trong skill và theo nhu cầu của tác vụ.

## Cách thêm skill

Thêm mục vào `layer-1/<nhóm>/<nhóm>-skills.md` và tạo `layer-2/<nhóm>/<skill>/SKILL.md`. Khi cần hướng dẫn hoặc mẫu, giữ cùng đường dẫn `<nhóm>/<skill>` ở tầng 3 hoặc 4. Tạo thư mục ở từng tầng khi có nội dung để lưu.

Kho hiện tra cứu qua Markdown. Apex Local cần bộ nạp hoặc chỉ dẫn riêng để tự động đọc mục lục và chọn skill.
