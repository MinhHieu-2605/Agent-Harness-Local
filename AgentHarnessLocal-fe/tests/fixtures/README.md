# Chat layout fixture

Chạy `npm run dev -- --port 4173`, mở `/tests/fixtures/chat-layout.html`.

Trang thử dùng chính ChatWindow/CSS production với 40 tin nhắn tổng hợp chỉ nằm trong tests. Không được import fixture vào app. Kiểm tra ở 360px, 420px và 720px: đổi cả ba chế độ không thay height/y của composer hoặc y của model/send; Toàn quyền phải đỏ; cuộn tin nhắn đi dưới composer; ở cuối danh sách, nhập nhiều dòng không che tin cuối; khi đọc phía trên, nhập không tự kéo xuống.
