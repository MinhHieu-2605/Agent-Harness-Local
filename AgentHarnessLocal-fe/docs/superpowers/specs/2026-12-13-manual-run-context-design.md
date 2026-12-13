# Kết quả Run dùng chung bố cục và context

Người dùng xác nhận cả hai: khung cao theo nội dung và AI đọc được kết quả Run thủ công. Kết quả được dùng trong lượt gửi tiếp theo, không tự gọi model sau khi chạy.

- Layout dùng `.ui-result-branch` và `--space-result-indent` chung cho InlineCodeResult/AgentActivityResult. Không lặp margin 12px trong từng màn.
- Inline read-only xterm đo buffer công khai, cursor/wrap/scrollback và cell thực để tự cao. CSS giới hạn chung `--size-content-preview`, output dài cuộn. Không đổi Terminal chính hoặc clipboard. Không chèn dòng mã thoát vào stdout vì footer đã thể hiện.
- Core thu bytes native thật, hoàn tất sau khi drain, giải mã UTF-8 một lần và bỏ ANSI/OSC. Optional completion callback một lần; chưa start PTY không ghi kết quả giả. Thoát tự nhiên đọc phần đuôi, không gọi stop; Stop/close-running ghi trạng thái dở dang đúng. Lưu lỗi vẫn giải phóng native và hiển thị lỗi rõ.
- `StoredCodeRun` nằm ở session.codeRuns, giữ 8 records; ghép latest session bằng ID gốc, không dùng activeSession global hoặc snapshot ban đầu. Deleted session không hồi sinh. Serialize và branch giữ bản sao độc lập.
- Rust chat_history thêm 4 records mới nhất vào user turn như UNTRUSTED DATA (source/code/language/output/exit/stop/incomplete/project/time). Code/output cắt byte an toàn với cờ; tổng context vẫn tuân giới hạn hiện có. Không tool dispatch, không grant quyền từ record.

Kiểm chứng: 169 kiểm thử FE, 128 Rust; review độc lập xác nhận callback/cleanup/merge/bounded context. Trình duyệt ẩn kiểm chứng xterm thật: output ngắn 42px, dòng dài wrap khoảng 102px, output 100 dòng giới hạn viewport 288px ở cửa sổ kiểm thử; manual/agent đều lùi 12px. Các kích thước phụ thuộc font và viewport, không hardcode trong component.
