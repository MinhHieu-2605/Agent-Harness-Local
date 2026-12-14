# Tầng 3 · Thao tác xóa có xác nhận

1. Dùng tên đối tượng thật để người dùng biết mục nào sẽ bị xóa. Với menu của một hàng, lấy tên từ chính hàng đó.
2. Theo dõi đối tượng đang chờ xác nhận tại màn hình gọi hộp thoại. Chỉ hiển thị hộp thoại khi có đối tượng được chọn.
3. Truyền nhãn phù hợp với đối tượng. `ConfirmDeleteDialog` mặc định dùng nhãn cho cuộc trò chuyện, vì vậy màn khác cần truyền `title` và `confirmLabel` phù hợp, đồng thời dùng các khóa dịch của app.
4. Dùng callback xác nhận để gọi nghiệp vụ xóa hiện có. Khi hủy, chỉ bỏ lựa chọn chờ xác nhận.

Xem [mẫu dùng ConfirmDeleteDialog](../../../layer-4/frontend/ui-components/confirm-delete.md) khi cần ghép vào màn hình.
