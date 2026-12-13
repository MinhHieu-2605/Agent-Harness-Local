# Agent chế độ Yêu cầu phê duyệt

Người dùng đã duyệt: AI đề xuất diff/lệnh trong chat; nút ✓ duyệt một lần hoặc ✕ từ chối; chỉ sau duyệt mới thực thi. AI nhận hướng dẫn quyền và kết quả thật của thao tác. Không bật assisted/full thực thi tự động trong giai đoạn này.

Luồng: chat model → tool call native có cấu trúc → validate schema + scope Rust → đọc tự động hoặc tạo preview bất biến → chờ chủ sở hữu duyệt → consume vé một lần → execute → tool result trở lại model. Không thực thi code fence hoặc JSON tự nhận trong văn bản.

Công cụ đầu: list_files/read_file/search_files/write_file/delete_file/run_command. File write/create có diff; delete_file chỉ file thường, chưa xóa thư mục đệ quy. Run command hỗ trợ Bash/PowerShell, root /workspace, box offline mới + bản sao lọc vùng bảo vệ, xóa khi xong/Stop. Không shell host, không mạng, không cài dependency tự động. Đọc/ghi qua descriptor + no-follow; ghi nguyên tử và xác minh phiên bản trước khi áp dụng.

Native giữ payload thật, mã băm được Rust tính, scope/mode/generation/owner và trạng thái duyệt; UI chỉ trả id + true/false. Không nhận command/diff/root/mode mới khi duyệt. Từ chối/blocked/stale là tool result cho AI; Stop đóng box và hủy mọi vé còn chờ. Đổi phiên UI không thực thi pending, reload/đóng owner hủy. Chế độ thay đổi giữa lượt làm dừng agent; root thay đổi hủy scope cũ.

OpenAI-compatible, Ollama và Anthropic dùng tool calling thật + giải mã fragmented arguments; không giả parsing bằng regex markdown. System instruction ghi rõ mode/quyền/công cụ; Rust vẫn là lớp chặn thực tế. Adapter không nhận quyền do model tự khai.

Thẻ chat hiển thị action, path, diff hoặc command, cwd, trạng thái, stdout/exit và nút ✓/✕ có tooltip/keyboard focus. Dữ liệu lịch sử không có nút duyệt còn hiệu lực. Activities lưu cùng message, partial giữ khi Stop/reload. Tool outputs lịch sử gửi lại như nội dung không tin cậy, không khôi phục quyền cũ.

Kiểm thử bằng model HTTP giả local và fixture project riêng; không đọc cấu hình cá nhân, không gọi model thật, không mở GUI trên màn hình người dùng. Đóng gói bản mới sau kiểm tra.


## Sơ đồ hoạt động

```mermaid
flowchart TD
    U[Người dùng gửi yêu cầu] --> P[System instruction: quyền Ask và công cụ được phép]
    P --> M[Model đề xuất tool call]
    M --> G{Rust kiểm tra schema và phạm vi}
    G -->|Vượt giới hạn| B[Chặn và trả lý do cho model]
    G -->|Đọc, tìm kiếm| R[Permit đọc trong dự án]
    G -->|Sửa, xóa, chạy| C[Thẻ diff hoặc lệnh trong chat]
    C --> A{Người dùng chọn}
    A -->|✕ Từ chối| D[Không thực thi; trả kết quả từ chối]
    A -->|✓ Duyệt một lần| V{Kiểm tra scope và baseline còn khớp}
    V -->|Không khớp| B
    V -->|Khớp| E[Tiêu thụ vé một lần và thực thi]
    R --> T[Kết quả thật về model]
    E --> T
    B --> M
    D --> M
    T --> M
    M -->|Hoàn tất| F[Trả lời và lưu lịch sử]
    C -->|Dừng hoặc đổi quyền| X[Hủy chờ, dừng box, lưu kết quả đã thực hiện]
    E -->|Dừng| X
```

Kiểm chứng hoàn tất: 122 kiểm thử Rust (gồm native protocol, executor bwrap, vòng lặp fake-model, scope/owner/baseline/Stop và lưu lịch sử), 154 frontend tests và TypeScript/Vite build đạt. Review độc lập đã duyệt sau khi sửa Thinking signatures, hủy khi scope thay đổi và diff newline. Không gọi endpoint cá nhân hoặc mở GUI trên màn hình laptop.
