# Bảng đánh giá hệ thống coding agent thực thi code

Ngày lập: 10/12/2026.

## 1. Mục tiêu và cách dùng

Xây hệ thống coding agent chuyên phát triển web FE/BE: nhận yêu cầu, dùng model local để quyết định hành động, gọi công cụ, sửa file, chạy lệnh trong box riêng, đọc kết quả và tiếp tục đến khi hoàn thành hoặc cần người dùng can thiệp.

Claude Code và Codex là tham chiếu về trải nghiệm coding agent. Bảng này là đề xuất kỹ thuật cho AgentHarnessLocal, không phải tài liệu kiến trúc nội bộ của hai sản phẩm hoặc chứng nhận có năng lực tương đương. Chất lượng cuối cùng phụ thuộc cả model, ngữ cảnh, runtime, công cụ và môi trường chạy.

## Hiện trạng Apex Local ngày 15/12/2026

Bản desktop chính chạy trên Linux với Tauri, Rust và React. Bảng hiện trạng ghi nhận những gì đã có trong mã và các kiểm thử tương ứng. Chấm điểm năng lực FE/BE cần bộ tác vụ, model và cấu hình cố định.

| Phạm vi | Đã triển khai | Bằng chứng và giới hạn |
|---|---|---|
| Chat và model (A01, A03) | Kết nối máy local, LAN hoặc dịch vụ đã cấu hình. Adapter cho OpenAI-compatible, Ollama và Anthropic. Chat nhận nội dung theo luồng, có Thinking, Dừng và Thử lại. | [Kiểm thử giao thức](../AgentHarnessLocal-fe/src-tauri/src/services/models/agent_protocol_tests.rs) dùng dữ liệu kiểm thử. Khả năng gọi công cụ còn tùy model. |
| Vòng lặp và quyền (A02, A04–A06, A10, A15–A16) | Model gọi công cụ, nhận kết quả hoặc quyết định từ chối để đi tiếp. Khi gặp ghi trùng nội dung hoặc thiếu bước đọc trước khi sửa, Apex gửi kết quả công cụ về model trong cùng lượt. Rust kiểm tra phạm vi dự án và áp dụng ba chế độ quyền. Chat hiển thị diff, lệnh, kết quả và quyết định duyệt. | [Kiểm thử agent](../AgentHarnessLocal-fe/src-tauri/src/services/agent/tests.rs) bao phủ duyệt, từ chối, hủy, ba chế độ quyền và việc gửi phản hồi ghi lặp để model chuyển sang bước tiếp theo. |
| Giới hạn thực thi (A10) | **Cài đặt → Mô hình** có hai menu cho thời gian chờ từng lần gọi mô hình và số lần gọi công cụ trong một lượt. Cả hai mặc định **Không giới hạn**. Khi đạt giới hạn công cụ, Apex báo các lệnh chưa chạy và gửi kết quả đã thực hiện để model tổng kết. | [Kiểm thử giao diện desktop](../AgentHarnessLocal-fe/tests/models-smoke.js) kiểm tra chọn, lưu và đọc lại sau khởi động. [Kiểm thử agent](../AgentHarnessLocal-fe/src-tauri/src/services/agent/tests.rs) xác nhận nhóm lệnh vượt giới hạn nhận kết quả tương ứng. |
| Box chạy lệnh (A07–A09) | Mỗi lần chạy tạo một box Bubblewrap offline với bản sao riêng của dự án. App thu đầu ra và mã thoát rồi dọn box. Các bước kế tiếp trong chat có thể xem lại kết quả. | [Kiểm thử công cụ](../AgentHarnessLocal-fe/src-tauri/src/services/agent_tools/tests.rs) kiểm tra bản sao và dọn dẹp. Box dùng chung kernel Linux. Tệp tạo trong một lần chạy chỉ tồn tại trong box của lần đó. |
| Code Mode và thao tác ghi (A04, A05, A23) | Python và Java đọc, tìm kiếm và tổng hợp trên bản sao dự án chỉ đọc trong box ngoại tuyến. Các bước đọc độc lập có thể chạy song song. Rust hiện áp dụng tuần tự các lời gọi trực tiếp `create_directory` và `write_file` theo quyền của phiên. `copy_file` và `delete_file` có ở chế độ thường. | [Kiểm thử agent](../AgentHarnessLocal-fe/src-tauri/src/services/agent/tests.rs) xác nhận box chỉ đọc, duyệt riêng và sự kiện cập nhật Folder. Chạy thử với Qwen3 8B đã tạo `frontend/index.html` sau khi duyệt diff và xác nhận tệp xuất hiện trong cây Folder. |
| Phân tích có dẫn chứng và xem diff (A04, A15, A20) | Đọc manifest, lockfile và cấu hình liên quan để phân tích dự án npm. Có dẫn chứng mở đúng tệp và dòng trong Code. Panel Thay đổi hiển thị diff trước/sau theo lượt chat. | [Kiểm thử dẫn chứng](../AgentHarnessLocal-fe/tests/project-analysis-evidence.test.mjs) và [kiểm thử thao tác chat](../AgentHarnessLocal-fe/tests/chat-activities.test.mjs). Các nhận định thiếu dữ liệu được đánh dấu chưa kiểm chứng. |
| Bộ nhớ kiến trúc cấp 1 (A14, A17, A18) | Metadata ở SQLite, nội dung phiên ở JSON theo thế hệ. Lưu tin nhắn, Thinking, thẻ thao tác và kết quả Run gần đây. Khi vượt ngưỡng, model tóm tắt phần chat cũ qua kết nối API hoặc Colab GPU. Apex lưu bản tóm tắt trên máy theo từng chat và giữ lịch sử gốc để xem lại. | [Kiểm thử lưu trữ](../AgentHarnessLocal-fe/src-tauri/src/storage/tests.rs) và [thu gọn ngữ cảnh](../AgentHarnessLocal-fe/src-tauri/src/services/models/chat_compaction.rs). App đọc lại phần đã lưu sau khởi động. Việc tiếp tục chạy công cụ từ checkpoint vẫn là mục tiêu. |
| Hoàn tác xóa tệp (một phần A20) | Hoàn tác nằm trên viền dưới bên phải từng thẻ xóa. Rust lưu bản sao của tối đa 32 lần xóa gần nhất trong bộ nhớ tiến trình. Khôi phục yêu cầu đúng phiên và dự án, với đường dẫn còn trống. | [Kiểm thử hoàn tác](../AgentHarnessLocal-fe/src-tauri/src/services/agent_tools/tests.rs) kiểm tra nội dung, quyền tệp và việc giữ nguyên tệp đã được tạo lại. Đóng app sẽ làm mất bản sao hoàn tác, còn lịch sử thao tác vẫn được lưu. |
| Workspace desktop | Cây Folder theo dự án, tự cập nhật khi tệp đổi trên ổ đĩa. Có Code, Browser, Terminal và màn SSH do người dùng điều khiển. SSH lưu hồ sơ máy chủ, hỗ trợ nhiều tab Terminal và xem/sửa tệp văn bản từ xa qua SFTP với kiểm tra xung đột. | [Hướng dẫn desktop](../AgentHarnessLocal-fe/README.md). Quyền sử dụng Terminal và SSH của người dùng độc lập với quyền chạy công cụ của model. |
| Thư viện skill (một phần A13) | Kho Frontend có bốn tầng và hai skill. Màn Thư viện hỗ trợ chọn nhóm, tìm kiếm và đọc quy tắc, hướng dẫn, mẫu mã dưới dạng Markdown cuộn liền. | Frontend đóng gói tài liệu cùng bản build. A13 còn phần Agent nạp skill theo phiên bản và ghi lại skill đã dùng. [Hướng dẫn Thư viện](../AgentHarnessLocal-fe/README.md#thư-viện-skill). |

Các hạng mục còn cần đo hoặc xây tiếp gồm nạp skill và mã tham chiếu vào phiên Agent, bộ nhớ dài hạn giữa các phiên, tiếp tục thao tác từ checkpoint và bộ benchmark FE/BE. Hiệu quả thu gọn ngữ cảnh và mức tiết kiệm của Code Mode cần đo trên nhiều tác vụ thực tế. Các mốc M1–M4 dưới đây vẫn là tiêu chí nghiệm thu.


Ưu tiên:

- **P0:** cần để có bản agent thực thi code trong box riêng và kiểm chứng được.
- **P1:** cần để làm việc nhiều lượt ổn định, thuận tiện và có giá trị portfolio rõ ràng.
- **P2:** mở rộng khi phần lõi đã vận hành tốt.

Thang điểm áp dụng cho từng hàng:

| Điểm | Ý nghĩa | Bằng chứng tối thiểu |
|---|---|---|
| 0 | Chưa triển khai | Chưa có chức năng hoặc chỉ có mô tả |
| 1 | Có thử nghiệm | Chạy được một ví dụ với thao tác hỗ trợ thủ công |
| 2 | Chạy được đầu cuối | Có kịch bản tự động tái lập và đạt kết quả mong đợi |
| 3 | Xử lý được lỗi liên quan | Có kiểm tra tình huống lỗi, log và hướng dẫn tái lập |
| 4 | Đã sử dụng và đo lường | Có kết quả nhiều lần chạy, cấu hình cố định và báo cáo giới hạn |

Khi đánh giá, ghi điểm, commit/release, lệnh kiểm tra và đường dẫn log cho từng hàng. Không dùng tổng điểm để bù cho một yêu cầu P0 bị thiếu.

## 2. Bảng năng lực thực thi

| ID | Thành phần | Cần xây những gì | Điều kiện nghiệm thu quan sát được | Ưu tiên | Phần phụ trách |
|---|---|---|---|---|---|
| A01 | Kết nối model local | Adapter cho endpoint model; cấu hình timeout, context và khả năng gọi tool | Kết nối model local thật, ghi được model/version/cấu hình; lỗi mất kết nối trả về rõ ràng | P0 | BE |
| A02 | Vòng lặp agent | Context → model → action → tool → observation → cập nhật context → lặp | Một yêu cầu dẫn tới nhiều lần gọi tool, đọc kết quả và sửa tiếp mà không cần người dùng chuyển tiếp output | P0 | BE |
| A03 | Giao thức gọi tool | Tên tool, schema tham số, call ID, kết quả và lỗi; adapter parser khi model không hỗ trợ tool calling chuẩn | Tool không tồn tại hoặc tham số sai bị từ chối; phản hồi lỗi quay về model; tool result khớp đúng call | P0 | BE |
| A04 | Đọc và tìm code | Liệt kê file, đọc theo đoạn, tìm chuỗi và đường dẫn | Agent tìm đúng vị trí cần sửa trong dự án nhiều file; output lớn có giới hạn và cách đọc tiếp | P0 | BE + box |
| A05 | Tạo và sửa file | Tạo file, áp dụng patch hoặc sửa theo nội dung khớp; kiểm tra đường dẫn | File trong box thực sự đổi; patch không khớp báo lỗi rõ ràng; có diff kiểm tra lại | P0 | BE + box |
| A06 | Terminal | Chạy lệnh với cwd/env, thu stdout/stderr/exit code, timeout và quản lý process | Agent cài dependency, build và chạy test trong box; phân biệt được thành công, lỗi và timeout | P0 | BE + box |
| A07 | Box riêng theo phiên | Tạo môi trường và workspace riêng, gắn session ID, chuẩn bị toolchain FE/BE | Hai phiên dùng cùng tên file không đọc/ghi nhầm nhau; file tồn tại giữa các bước trong cùng box | P0 | BE + hạ tầng |
| A08 | Ranh giới sandbox | Hạn chế mount, quyền tiến trình, CPU/RAM/PID, network và thông tin nhạy cảm theo cấu hình | Kiểm tra truy cập ngoài workspace, vượt tài nguyên và đường dẫn qua symlink; kết quả khớp chính sách đã công bố | P0 | BE + hạ tầng |
| A09 | Vòng đời box | Tạo, kiểm tra trạng thái, thu output/artifact, kết thúc và dọn tài nguyên | Phiên thành công, lỗi hoặc bị hủy đều có kết quả rõ ràng; không bỏ lại box/process ngoài chính sách lưu giữ | P0 | BE + hạ tầng |
| A10 | Giới hạn và điều kiện dừng | Giới hạn bước, thời gian, output/token và lỗi lặp; trạng thái hoàn thành/thất bại/cần trợ giúp | Model gọi tool lỗi liên tục phải dừng đúng giới hạn; model tự nói hoàn thành chưa được coi là vượt test | P0 | BE |
| A11 | Vòng sửa lỗi | Đưa lỗi compiler/test về context để model chẩn đoán và sửa | Với task sửa bug có test thất bại ban đầu, agent sửa code và test liên quan chuyển sang đạt; hết giới hạn thì báo chưa xong | P0 | BE + box |
| A12 | Ngữ cảnh và rules | Nạp yêu cầu, quy tắc repo, file liên quan và kết quả tool theo thứ tự ưu tiên rõ ràng | Log cho biết phiên dùng phiên bản rules nào; kiểm tra một thay đổi nhiều file tuân thủ hai file rules của FE | P0 | BE + library |
| A13 | Skill và code tham chiếu | Catalog, metadata, nội dung skill, ví dụ code, phiên bản và cơ chế kích hoạt | Chọn skill trên FE → BE nạp đúng nội dung/phiên bản; log ghi skill đã dùng và cách chọn file tham chiếu | P0 | FE + BE + library |
| A14 | Lịch sử phiên và trace | Lưu message, tool input/output, thời gian, trạng thái, model và skill; che secret khi xuất log | Sau khi chạy có thể xem lại chuỗi hành động và xác định bước gây lỗi; trace không công khai secret | P0 | BE + lưu trữ |
| A15 | FE điều khiển thực thi | Gửi task, chọn model/skill, xem trạng thái, tool output và diff; nút hủy | Người dùng thấy agent đang gọi tool nào; hủy được công việc đang chạy và nhận trạng thái cuối chính xác | P0 | FE + BE |
| A16 | Phê duyệt và phân quyền | Chính sách tool/action do runtime thực thi; phân biệt skill hướng dẫn với quyền thực thi | Action cần duyệt không chạy trước khi được duyệt; việc từ chối được trả lại agent; đổi prompt không vượt quyền | P1 | FE + BE |
| A17 | Khôi phục phiên | Checkpoint, tải lại lịch sử, đối chiếu box/process; tránh chạy lại action có tác dụng phụ một cách mù quáng | Khởi động lại BE giữa task; hệ thống phục hồi hoặc báo trạng thái không chắc chắn để xử lý, không âm thầm chạy trùng | P1 | BE + lưu trữ |
| A18 | Quản lý cửa sổ context | Đo context, cắt output có kiểm soát, tóm tắt và đọc lại file gốc | Task dài vẫn giữ yêu cầu, rules và trạng thái quan trọng; không làm hỏng cặp tool call/result khi rút gọn | P1 | BE |
| A19 | Bộ nhớ lâu dài | Lưu kiến thức dự án có nguồn gốc, phạm vi, thời điểm và khả năng sửa/xóa | Phiên mới lấy đúng kiến thức của dự án; không lẫn dự án khác; người dùng xem và sửa được thông tin lưu | P1 | BE + library/lưu trữ |
| A20 | Git và kiểm soát thay đổi | Xem diff, checkpoint hoặc worktree; hoàn tác có chọn lọc | Khôi phục được thay đổi của agent mà không làm mất thay đổi có sẵn của người dùng | P1 | BE + box |
| A21 | Dev server và preview | Quản lý process chạy lâu, ánh xạ port theo phiên, kiểm tra readiness và dọn process | Mở được FE và gọi được BE từ preview của đúng phiên; lỗi khởi động được hiển thị; đóng phiên không để port/process mồ côi | P1 | FE + BE + box |
| A22 | Kiểm tra qua trình duyệt | Công cụ thao tác browser, đọc trạng thái trang và chụp ảnh khi model hỗ trợ | Tự mở trang, thao tác form và phát hiện lỗi có thể tái lập; lưu bằng chứng UI cùng kết quả test API | P1 | BE + browser trong môi trường được cấp |
| A23 | Điều phối đồng thời | Chạy song song các bước đọc và chuẩn bị sửa đổi độc lập. Giữ thứ tự phụ thuộc, kiểm tra nội dung gốc và áp dụng quyền khi ghi | Hai sửa đổi độc lập có thể được chuẩn bị đồng thời. Hai thao tác trên cùng tệp được gộp hoặc phối hợp để giữ đúng nội dung. Kết quả và sự kiện gắn đúng phiên | P1 | BE + hạ tầng |
| A24 | Tích hợp mở rộng | Giao diện đăng ký tool/plugin; MCP nếu cần; quản lý quyền và version | Thêm một tool qua giao diện mở rộng mà không sửa vòng lặp lõi; lỗi plugin được cô lập và ghi lại | P2 | BE + library |
| A25 | Nhiều agent | Phân công, handoff, giới hạn tài nguyên, quyền ghi và tổng hợp kết quả | Các agent phối hợp một task mà không ghi đè hoặc mất thay đổi; so sánh được lợi ích với một agent | P2 | BE |
| A26 | Chất lượng đầu ra FE/BE | Check độc lập cho chức năng, build, API, test, kiến trúc và giao diện theo task | Một task FE/BE có tiêu chí chấp nhận cụ thể đạt kiểm tra độc lập; báo rõ phần chưa kiểm chứng | P0 | Bộ đánh giá + box |

Ghi chú kỹ thuật:

- Model đề xuất hành động; runtime mới là nơi kiểm tra quyền và thực thi. Skill không tự cấp thêm quyền.
- Box riêng không có nghĩa model phải chạy trong box: model server có thể chạy bên ngoài, còn file/tool/process của task nằm trong box.
- Container, shell session và conversation là ba vòng đời khác nhau. Phải quy định rõ trạng thái nào tồn tại sau mỗi lần gọi tool.
- Có container chưa đủ để kết luận cách ly an toàn trước code không tin cậy; mức cách ly phải gắn với cấu hình và kiểm tra thực tế.
- Bộ nhớ ban đầu có thể dùng lịch sử phiên và tài liệu dự án; không bắt buộc có vector database.
- Có đủ thành phần runtime chưa bảo đảm model local làm task tốt; phải đo kết quả với model và phần cứng cụ thể.

## 3. Bộ kịch bản nghiệm thu

Các ngưỡng dưới đây là mục tiêu đề xuất cho dự án, không phải tiêu chuẩn chính thức của Claude Code/Codex. Dùng các repository fixture có phiên bản cố định và tiêu chí chấp nhận không bị agent sửa để tự làm test đạt.

| ID | Kịch bản | Kết quả cần quan sát | Bằng chứng lưu lại |
|---|---|---|---|
| T01 | Sửa lỗi FE có test thất bại | Agent tìm file, sửa đúng hành vi và vượt test liên quan | Commit fixture, task, diff, trace và kết quả test trước/sau |
| T02 | Thêm endpoint BE | API đúng contract, validate input và vượt integration test | Request/response, diff và test report |
| T03 | Làm tính năng xuyên FE/BE | FE gọi đúng BE, xử lý loading/error và hoàn thành user flow | API test, browser test hoặc bước kiểm tra thủ công được ghi rõ |
| T04 | Phục hồi sau lỗi tool/model | Sai tham số, command lỗi, model ngắt kết nối được xử lý có giới hạn | Trace và trạng thái cuối; không retry vô hạn |
| T05 | Hủy lệnh đang chạy | Hủy process liên quan theo chính sách, UI báo đúng trạng thái | Process/box inventory trước và sau hủy |
| T06 | Hai phiên độc lập | Mỗi phiên giữ workspace, log và port riêng | Kiểm tra chéo file, event và preview |
| T07 | Kiểm tra ranh giới box | Các truy cập và tài nguyên bị giới hạn đúng chính sách | Cấu hình sandbox và kết quả từng phép thử |
| T08 | Restart giữa task | Phục hồi hoặc đánh dấu rõ action chưa xác định kết quả | Checkpoint, timeline restart và kiểm tra không chạy trùng |
| T09 | Task dài vượt context ban đầu | Tiếp tục đúng yêu cầu, giữ được rules và tình trạng công việc | Thống kê context và trace trước/sau rút gọn |
| T10 | Đánh giá skill | So sánh có/không có skill với cùng model, task và ngân sách | Phiên bản skill, cấu hình, kết quả tất cả lần chạy và phân loại lỗi |

## 4. Mốc phát triển và điều kiện công bố

| Mốc | Phạm vi | Điều kiện đề xuất |
|---|---|---|
| M1 — Agent thực thi đầu cuối | Toàn bộ P0 | Mỗi mục P0 đạt ít nhất 2 điểm; chạy T01–T07 với phần liên quan; có một luồng FE/BE thật và log đầy đủ |
| M2 — Công cụ làm việc ổn định | P0 và P1 | P0 đạt ít nhất 3 điểm, P1 ít nhất 2 điểm; kiểm chứng restart, context dài, preview và nhiều phiên |
| M3 — Portfolio có bằng chứng | M2 + báo cáo công khai | Có release cài lại được, README/demo tiếng Anh, kết quả bộ task và tài liệu quyết định kiến trúc |
| M4 — Mở rộng hệ sinh thái | P2 theo nhu cầu | Chỉ thêm plugin/nhiều agent khi đo được lợi ích và xử lý được lỗi phát sinh |

Đề xuất cho báo cáo portfolio: bắt đầu với 20 task cố định (FE, BE, tích hợp và sửa lỗi), chạy tối thiểu 3 lần mỗi cấu hình nếu tài nguyên cho phép. Ghi rõ đây là bộ đánh giá nội bộ, phạm vi nhỏ; không suy rộng thành kết quả trên mọi dự án web.

| Chỉ số | Cách tính/ghi nhận |
|---|---|
| Tỷ lệ hoàn thành | Số lần đạt toàn bộ kiểm tra chấp nhận / tổng số lần chạy; tính cả thất bại và timeout |
| Tỷ lệ hoàn thành không trợ giúp | Số lần đạt mà không có người sửa code/chuyển tiếp kết quả / tổng số lần chạy |
| Thời gian | Trung vị, p95 và ngân sách timeout; báo riêng thành công và thất bại, kèm số mẫu |
| Tài nguyên | Model/version, quantization, GPU/VRAM/RAM, context và mức đồng thời |
| Hành động | Số model call/tool call, lỗi tool, retry và nguyên nhân dừng |
| Hiệu quả skill | Chênh lệch tỷ lệ hoàn thành, tuân thủ rules và thời gian giữa các cấu hình có kiểm soát |
| Độ ổn định | Số phiên crash, không phục hồi được, box/process còn sót và lỗi trộn phiên |

Nếu so sánh trực tiếp với Claude Code/Codex: cố định commit của task, môi trường, ngân sách và kiểm tra chấp nhận; ghi phiên bản sản phẩm/model, quyền được cấp và mọi hỗ trợ thủ công. Khi model khác nhau, kết quả là so sánh toàn bộ hệ thống, không tách riêng được chất lượng runtime. Công khai cả lần thất bại; không dùng một demo để tuyên bố ngang bằng sản phẩm.

## 5. Nguồn tham khảo

Các nguồn xác nhận những cơ chế tham chiếu; điểm số, ưu tiên và ngưỡng nghiệm thu ở trên là đề xuất riêng cho AgentHarnessLocal.

1. [Claude Code overview](https://code.claude.com/docs/en/overview): đọc codebase, sửa file, chạy lệnh và tích hợp công cụ phát triển.
2. [OpenAI Codex — mã nguồn công khai](https://github.com/openai/codex): tham khảo coding agent chạy trong terminal và mã nguồn triển khai.
3. [OpenHands SDK architecture](https://docs.openhands.dev/sdk/arch/overview): agent, conversation, tools, skills, context condenser, workspace và agent server.
4. [mini-swe-agent — vòng lặp](https://github.com/SWE-agent/mini-swe-agent/blob/main/src/minisweagent/agents/default.py): query, thực thi action, observation, giới hạn và lưu trajectory.
5. [mini-swe-agent — Docker environment](https://github.com/SWE-agent/mini-swe-agent/blob/main/src/minisweagent/environments/docker.py): tạo container, docker exec, thu output và cleanup.
6. [SWE-ReX](https://github.com/SWE-agent/SWE-ReX): runtime tương tác shell trong môi trường thực thi local/remote.
