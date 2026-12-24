# Web Working Memory Implementation Plan

**Mục tiêu** — Agent cập nhật thẻ công việc sau mỗi bước tra cứu. BE chọn dữ liệu để gửi theo thẻ. Nhật ký gốc vẫn xem được.

**Phạm vi** — Rust/Tauri, Serde, XML EN/VIE và thư viện nhúng. Triển khai tại main và web-memory, giữ nguyên khác biệt về xác minh, UI và bộ chuyển đổi. Giữ nguyên system-root. Không suy luận ý định từ từ khóa.

## 1. Thẻ dùng chung

- [x] Trong src-tauri/src/services/agent/tests.rs, thử ghi sai mã, trùng mã và thẻ hợp lệ. Kiểm tra lệnh chỉ có ở lượt cập nhật, không thực hiện thao tác khác.
- [x] Thêm agent/working_memory.rs với thẻ gồm summary, next_action và refs. Chấp nhận tối đa 400 và 220 ký tự cho hai trường văn bản, tối đa 6 mã. Mỗi lần ghi hợp lệ thay thẻ cũ và tăng số bước. Loại dữ liệu sai trước khi ghi. Thao tác ghi không cấp quyền, không ghi nội dung suy luận.
- [x] Khai báo update_memory trong tool_catalog.rs, routing-contract.md và quy tắc gọi trong web/web-tool-index.md. So sánh cấu trúc của ba bản bằng python3 tests/web-skill-xml.py.

## 2. Áp dụng cho Web Skill

- [x] Trong agent/tests.rs, kiểm thử search → chọn S2 → đọc E1 → đối chiếu E2. Kiểm tra ngữ cảnh kế không có HTML, hướng dẫn đã dùng, nguồn bị bỏ hoặc câu lệnh cũ.
- [x] Dùng mã S cho nguồn tìm thấy và E cho bằng chứng đọc thành công. Giữ URL và dữ liệu trích xuất theo mã trong phạm vi tác vụ. Gửi danh sách mã, thẻ hiện tại và kết quả mới cho AI ghi thẻ. Các mã chọn phải có trong kho của lượt này.
- [x] Trong agent/runner.rs, yêu cầu đúng một update_memory sau mỗi nhóm lệnh web có kết quả, chỉ sau khi AI chọn web. Lỗi công cụ giữ nguyên thẻ và đi theo luồng xử lý lỗi. Tài liệu chuẩn bị không phát sinh bước ghi. Giới hạn sửa thẻ sai, không chạy lại công cụ. Giữ nhật ký trong AgentActivity.
- [x] Bước tiếp theo nhận system, yêu cầu, thẻ mới, dữ liệu có mã được chọn và kết quả hướng dẫn liên quan. Bảo toàn ghép cặp tool call. Bỏ dữ liệu thẻ cũ khỏi lịch sử model ở lượt mới. Không cắt luồng công việc dự án.

## 3. Phục hồi và kiểm chứng

- [x] agent/web_progress.rs và runtime.rs giữ bản tạm theo phiên và hoạt động, khôi phục thẻ nếu đúng điểm dừng. Không dùng thẻ cũ làm bằng chứng cho câu hỏi mới. Trường hợp thiếu cache phải dùng đường phục hồi an toàn.
- [x] Kiểm thử tại biên request của Ollama và Colab với model giả lập. Kiểm tra giữ nguồn thứ hai, lỗi không làm mất bằng chứng, không gửi lại nội dung thừa, cách ly phiên, giữ nguyên log.
- [x] Trong AgentHarnessLocal-fe, chạy node scripts/native-check.mjs, npm test, npm run build và kiểm thử XML. Kiểm tra git diff --check. Báo rõ kiểm thử mô phỏng, không tự cài hay đẩy bản phát hành.

## Luồng đã triển khai

```text
AI chọn danh mục web → mở hướng dẫn cần dùng → chạy công cụ
                                                       ↓
    Kho theo lượt ← kết quả thật của cả nhóm lệnh web thành công
                                                       ↓
        AI gọi update_memory(summary, next_action, refs)
                            ↓
         BE kiểm tra cấu trúc, mã tham chiếu và phạm vi
                            ↓
    Yêu cầu gốc + thẻ mới + dữ liệu đã chọn → tra tiếp hoặc trả lời
```

Ví dụ sau khi tìm kiếm, AI có thể chọn bài thứ hai. Mã S2 chỉ định bài cần mở. Mã E1 chỉ xuất hiện sau khi đọc được nội dung. Mã I chỉ mục lục.

```json
{"summary":"Đã chọn bài gốc","next_action":"Đọc bài S2","refs":["S2"]}
```

Khi đối chiếu hai bài, thẻ mới có thể giữ cả hai trích đoạn.

```json
{"summary":"Đã đọc hai bài","next_action":"So sánh ngày đăng và dẫn nguồn","refs":["E1","E2"]}
```

Mỗi nhóm có kết quả thành công cần thêm một lượt gọi model. Khi thẻ sai, BE yêu cầu sửa một lần, không chạy lệnh khác thay cho thao tác ghi. Nếu vẫn sai, lượt dừng với lỗi. Kho giữ tối đa 48 mục mỗi tác vụ và mỗi thẻ chọn tối đa 6 mã. Chỉ 32 phiên gần nhất có thể giữ thẻ tạm trong RAM. Tính năng tiếp tục sử dụng điểm dừng web_search và web_fetch hiện có. Việc mở lại ứng dụng làm mất bản tạm trong RAM. Khi xác minh lại, model chọn verification=recheck và nhận nội dung cần xác minh dưới dạng dữ liệu tham khảo.

## Phạm vi đã kiểm tra

- Các kiểm thử working_card trong agent/tests.rs đi qua vòng chạy thật với phản hồi mô phỏng. Bài kiểm thử Colab kiểm tra gói dữ liệu được tạo và nguồn chỉ thuộc lượt hiện tại.
- FE kiểm tra nguồn do AI chọn, tính toàn vẹn của log và trường hợp mã yêu cầu sai. XML được đối chiếu ở bản EN, VIE và thư viện nhúng.
- Chưa đo độ trễ và độ tuân thủ của model chạy trực tiếp. Chưa thay đổi bản desktop đã cài.

| Bản | BE đạt | BE bỏ qua | FE đạt | XML và build FE |
|---|---:|---:|---:|---|
| main | 300 | 19 | 247 | Đạt |
| web-memory | 337 | 27 | 266 | Đạt |
