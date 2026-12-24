# Liên kết tài liệu system prompt

BE gửi `system-root.md` cùng `runtime_environment` khi mở lượt. Khi người dùng đặt câu hỏi, muốn tìm hiểu, tra cứu, xác minh hoặc làm việc với dự án, model gọi `read_prompt_document(item=analysis)` để mở `query-analysis.md`. Model xác định mục tiêu, phạm vi và việc cần làm trước khi chọn công cụ. Tên nhánh và điều kiện chọn nhánh nằm trong tài liệu phân tích. Khi đọc thành công, `nextAction` nhắc model chọn nhánh phù hợp. Nếu model muốn chốt ngay sau khi chỉ đọc tài liệu phân tích, Apex giữ bản nháp và cho model đối chiếu lại yêu cầu một lần. Model vẫn có thể trả lời trực tiếp với câu hỏi đã đủ dữ kiện. Lời nhắc này không tự mở web và không bảo đảm model luôn gọi công cụ.

Với câu hỏi mới, model quyết định có cần dữ liệu bên ngoài hay không. Ví dụ, khi được hỏi tin tức buổi sáng, model cần tra nguồn và đối chiếu thời điểm đăng theo ngày và múi giờ của phiên. Khi người dùng chỉ muốn dịch chính câu hỏi đó, model có thể dịch trực tiếp.

Sau khi model mở tài liệu phân tích và chọn thành công `read_tool_catalog(branch=web)`, Apex yêu cầu đọc nguồn ngay cả khi model chưa gọi `web_search`. Nếu model trả lời quá sớm, Apex giữ bản nháp và nhắc đúng bước đang thiếu. Mỗi bước được nhắc một lần, tối đa sáu lần trong một lượt, tính cả xem lại yêu cầu và sửa trích dẫn. Mở lại cùng hướng dẫn hoặc lặp cùng bước không làm mới hạn mức. Khi hết lượt nhắc mà chưa có nguồn, Apex báo chưa xác minh. Chỉ đọc hướng dẫn hoặc xem tiêu đề kết quả tìm kiếm chưa đủ. Model tự phân tích cả câu hỏi mới và câu nối tiếp. BE không dò từ khóa trong lời nhắn để chọn công cụ.

Khi cần kiểm chứng câu trả lời trước, model gọi `read_tool_catalog(branch=web, verification=recheck)`. Nếu người dùng yêu cầu nguồn khác, model chọn `verification=independent`. Khi xét nguồn độc lập, Apex bỏ qua các trang cùng tên máy chủ với nguồn đã đọc hoặc đã dẫn ở câu trả lời trước. Apex bỏ tiền tố `www.` khi so sánh. Tra cứu mới chỉ truyền `{"branch":"web"}`. Nếu model yêu cầu xác minh khi không có câu trả lời liền trước hoàn chỉnh, Apex giữ lựa chọn web và trả `notice` cho model. Nhật ký giữ tham số gốc. Kết quả danh mục và thao tác Tiếp tục chỉ dùng chế độ đã được chấp nhận.

Khi tiếp tục lượt bị ngắt, Apex khôi phục lựa chọn xác minh từ nhật ký gọi danh mục thành công của chính lượt đó. Câu hỏi mới cần bằng chứng mới nếu model chọn tra cứu. Nếu model trả lời trực tiếp mà chưa chọn công cụ, BE không suy ra ý định từ nội dung câu hỏi.

Model dùng ngôn ngữ người dùng yêu cầu hoặc ngôn ngữ chính trong lời nhắn hiện tại. Khi xác định ngôn ngữ, bỏ qua mã, log, trích dẫn, tệp đính kèm và kết quả công cụ. Nếu chưa rõ, dùng ngôn ngữ trao đổi gần nhất của người dùng. [Bản tiếng Việt để đối chiếu](../system-prompts-vie/system-root.md).

| Tệp | Bước trước | Bước sau | Lệnh đã khai báo |
| --- | --- | --- | --- |
| [system-root.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/system-root.md) | BE mở lượt cùng `runtime_environment` | Đọc `query-analysis.md` trước khi phân tích yêu cầu | `read_prompt_document(item=analysis)` trong root |
| [routing-contract.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/routing-contract.md) | BE đối chiếu registry và trạng thái phiên | Quy tắc chọn tài liệu và hợp đồng trả kết quả | Đặc tả năm lệnh tra cứu. File nội bộ |
| [query-analysis.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/query-analysis.md) | `system-root.md` | Index code, index web, hướng dẫn phiên nếu cần, hoặc trả lời trực tiếp | `read_tool_catalog(branch, verification?)` hoặc `read_prompt_document(item)` |
| [modes/standard-mode.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/modes/standard-mode.md) | `query-analysis.md` qua `item=mode` | `query-analysis.md` → index phù hợp | `check_environment({})` nếu chưa rõ mode |
| [modes/code-mode.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/modes/code-mode.md) | `query-analysis.md` qua `item=mode` | `query-analysis.md` → index phù hợp | `check_environment({})` nếu chưa rõ môi trường |
| [modes/project/project.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/modes/project/project.md) | `query-analysis.md` qua `item=project` | Quay lại luồng dự án với `project_root` đã xác nhận | `check_environment({})` nếu trạng thái chưa rõ hoặc mâu thuẫn |
| [modes/project/no-project.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/modes/project/no-project.md) | `query-analysis.md` qua `item=project` | Quay lại luồng chat thường hoặc hỏi chọn dự án | `check_environment({})` nếu trạng thái chưa rõ hoặc mâu thuẫn |
| [modes/approval/ask.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/modes/approval/ask.md) | `query-analysis.md` qua `item=approval` | Quay lại bước đang cần quyết định quyền | `check_environment({})` nếu chưa rõ quyền |
| [modes/approval/assisted.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/modes/approval/assisted.md) | `query-analysis.md` qua `item=approval` | Quay lại bước đang cần quyết định quyền | `check_environment({})` nếu chưa rõ quyền |
| [modes/approval/full.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/modes/approval/full.md) | `query-analysis.md` qua `item=approval` | Quay lại bước đang cần quyết định quyền | `check_environment({})` nếu chưa rõ quyền |
| [code/code-tool-index.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/code/code-tool-index.md) | `query-analysis.md` qua `branch=code` | 11 guide được liệt kê trong index | `read_tool_guide(branch=code, tool=tên)` trong index |
| [code/tools/list-files.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/code/tools/list-files.md) | `code/code-tool-index.md` qua `tool=list_files` | Schema và kết quả thực thi công cụ | `list_files` với tham số trong guide |
| [code/tools/search-files.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/code/tools/search-files.md) | `code/code-tool-index.md` qua `tool=search_files` | Schema và kết quả thực thi công cụ | `search_files` với tham số trong guide |
| [code/tools/read-file.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/code/tools/read-file.md) | `code/code-tool-index.md` qua `tool=read_file` | Schema và kết quả thực thi công cụ | `read_file` với tham số trong guide |
| [code/tools/create-directory.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/code/tools/create-directory.md) | `code/code-tool-index.md` qua `tool=create_directory` | Schema và kết quả thực thi công cụ | `create_directory` với tham số trong guide |
| [code/tools/write-file.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/code/tools/write-file.md) | `code/code-tool-index.md` qua `tool=write_file` | Schema và kết quả thực thi công cụ | `write_file` với tham số trong guide |
| [code/tools/edit-file.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/code/tools/edit-file.md) | `code/code-tool-index.md` qua `tool=edit_file` | Schema và kết quả thực thi công cụ | `edit_file` với tham số trong guide |
| [code/tools/copy-file.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/code/tools/copy-file.md) | `code/code-tool-index.md` qua `tool=copy_file` | Schema và kết quả thực thi công cụ | `copy_file` với tham số trong guide |
| [code/tools/delete-file.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/code/tools/delete-file.md) | `code/code-tool-index.md` qua `tool=delete_file` | Schema và kết quả thực thi công cụ | `delete_file` với tham số trong guide |
| [code/tools/run-command.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/code/tools/run-command.md) | `code/code-tool-index.md` qua `tool=run_command` | Schema và kết quả thực thi công cụ | `run_command` với tham số trong guide |
| [code/tools/code-mode.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/code/tools/code-mode.md) | `code/code-tool-index.md` qua `tool=code_mode` | Schema và kết quả thực thi công cụ | `code_mode` với tham số trong guide |
| [code/tools/record-intent.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/code/tools/record-intent.md) | `code/code-tool-index.md` qua `tool=record_intent` | Schema và kết quả thực thi công cụ | `record_intent` với tham số trong guide |
| [web/web-tool-index.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/web/web-tool-index.md) | `query-analysis.md` qua `branch=web` | [Quy trình, hướng dẫn công cụ và kỹ năng](#web-research-skill) | `read_tool_guide(branch=web, tool)` hoặc `read_skill(skill, section)` |
| [web/tools/web-search.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/web/tools/web-search.md) | `web/web-tool-index.md` qua `tool=web_search` | Schema và kết quả thực thi công cụ | `web_search` với tham số trong guide |
| [web/tools/web-inspect.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/web/tools/web-inspect.md) | `web/web-tool-index.md` qua `tool=web_inspect` | Schema và kết quả thực thi công cụ | `web_inspect` với tham số trong guide |
| [web/tools/web-fetch.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/web/tools/web-fetch.md) | `web/web-tool-index.md` qua `tool=web_fetch` | Schema và kết quả thực thi công cụ | `web_fetch` với tham số trong guide |
| [web/tools/web-api.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/web/tools/web-api.md) | `web/web-tool-index.md` qua `tool=web_api` | Schema và kết quả thực thi công cụ | `web_api` với tham số trong guide |
| [web/tools/web-browser.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/web/tools/web-browser.md) | `web/web-tool-index.md` qua `tool=web_browser` | Schema và kết quả thực thi công cụ | `web_browser` với tham số trong guide |

FE ghi root và môi trường dưới **Apex tự nạp**. Tài liệu do model yêu cầu xuất hiện dưới **Model gọi**, kèm lệnh, tham số và kết quả.

## Thẻ tiến độ và bộ nhớ tạm của Web Skill

Thẻ **Tra cứu web** hiện yêu cầu gốc, truy vấn, nguồn và bước tiếp theo khi tạm dừng. Thẻ chỉ đánh dấu thao tác có kết quả. Sau khi dừng nhiều lần, cùng một câu hỏi vẫn dùng một thẻ.

| Mốc | Dữ liệu Apex có | Bước tiếp theo |
| --- | --- | --- |
| Mở danh mục web | Yêu cầu gốc | Chọn công cụ và đọc hướng dẫn |
| `web_search` thành công, có kết quả | Truy vấn và URL dự kiến | Đọc trang. Tiêu đề và đoạn giới thiệu chỉ giúp chọn nguồn |
| `web_fetch` trả văn bản | URL sau chuyển hướng, đoạn trích và thông tin cắt ngắn | Đối chiếu dữ kiện với đoạn trích |
| Có câu trả lời | Đích liên kết Markdown | So khớp với URL đã đọc |

[WebTask](../AgentHarnessLocal-fe/src-tauri/src/services/agent/web_task.rs) tạo `webProgress` trong ngữ cảnh gửi model. Các trường gồm `stage`, `analysis`, `webCatalog`, `guides`, `searched`, `resumed`, `goal` (tối đa 280 ký tự đầu yêu cầu), `query`, `candidateUrl`, `readUrls`, `missing` và `next`. Khi đã đọc nguồn, `citationLinks` cung cấp liên kết Markdown tương ứng để model chép đúng địa chỉ. Model dùng yêu cầu gốc để giữ đúng phạm vi. Dữ liệu này đi cùng kết quả danh mục web, hướng dẫn web, tìm kiếm, đọc trang và yêu cầu tiếp tục có nguồn đã lưu. Không có lệnh để model tự đánh dấu đã đọc.

Khi dùng Ollama, Apex gửi đủ nội dung hướng dẫn ở lần đọc đầu tiên. Sau khi model chọn Web, các yêu cầu tiếp theo chỉ giữ tên, đường dẫn và trạng thái của tài liệu phân tích. Khi model đã dùng công cụ web, Apex cũng bỏ phần hướng dẫn dài của công cụ đó khỏi những lần gửi tiếp theo. Thao tác này giữ nguyên câu hỏi, dữ liệu nguồn và bản hướng dẫn đầy đủ trong nhật ký.

[WebMemory](../AgentHarnessLocal-fe/src-tauri/src/services/agent/web_progress.rs) giữ một trích đoạn gần nhất cho mỗi phiên trong RAM, tối đa 32 phiên. Khóa đối chiếu gồm phiên, mã thao tác và URL. Dữ liệu kèm theo gồm `truncated`, `focusMatched` và `sectionId`. Với trang lớn, `web_fetch` đọc tối đa 1 MiB đầu trang và trả tối đa 7.000 byte văn bản. Tìm kiếm, API và yêu cầu đọc theo đề mục vẫn cần phản hồi đầy đủ.

Mỗi lần gọi model, kể cả lần thử lại, tạo một bước trong `modelSteps`. Mốc `activityStart` là vị trí đầu bước trong nhật ký hoạt động trước khi lọc. Mỗi bước gồm các công cụ từ mốc đó đến ngay trước mốc kế tiếp. Tài liệu Apex tự nạp xuất hiện trước bước đầu tiên.

Mỗi bước có dữ liệu **Suy nghĩ** dùng đồng hồ và nút mở riêng. Khi AI làm việc, nhật ký tự mở. Khi hoàn tất, nút **Hoạt động của AI** thu gọn các bước và hiện thời lượng. Giao diện hiển thị nguyên văn các trường văn bản đã lưu, kể cả Markdown, JSON và khoảng trắng. Bước chỉ gọi công cụ hiển thị hoạt động thực tế. Chế độ mã với Ollama giữ lựa chọn Suy nghĩ qua các vòng gọi công cụ. Khi khôi phục lỗi giao thức, Apex tạm tắt Suy nghĩ trong lần thử lại. Lịch sử lưu các bước khi hoàn tất hoặc dừng giữa chừng. Khi dựng ngữ cảnh từ lịch sử chat, Apex bỏ qua phần Suy nghĩ của các bước đã lưu. Tin nhắn cũ thiếu mốc phân bước giữ nguyên cách hiển thị.

Khi hoàn tất, bắt đầu yêu cầu mới hoặc xóa phiên, Apex xóa trích đoạn tạm. Sau khi mở lại ứng dụng, Apex có thể phải đọc lại URL từ nhật ký. Lịch sử vẫn lưu câu hỏi, kết quả tóm tắt, trạng thái công cụ và phần **Suy nghĩ** nếu model trả về. Với lượt đọc mới, **Nội dung đã trích xuất** hiển thị dưới liên kết nguồn trong log `web_fetch`. Nhật ký vẫn giữ bản trích xuất sau khi bộ nhớ tạm của lượt được giải phóng. Bộ nhớ web không sao chép phần Suy nghĩ. Nút **Tiếp tục** của lượt web dùng lựa chọn Suy nghĩ hiện tại nếu model hỗ trợ. Nếu phản hồi lỗi, cơ chế khôi phục giao thức có thể thử lại với Suy nghĩ tắt.

Khi chỉ dùng công cụ web, Apex giữ bản nháp đến khi liên kết Markdown khớp trang đã đọc hoặc API đã trả dữ liệu. Nếu thiếu hoặc sai URL, Apex yêu cầu sửa một lần. Nếu vẫn sai, Apex báo lỗi và giữ trích đoạn để thử lại. Phép so URL không xác minh từng phát biểu. Lượt kết hợp công cụ dự án có thể chứa liên kết khác nên chỉ áp dụng kiểm tra này khi model đã chọn xác minh.

Thẻ **Tra cứu web** hiển thị tiến độ ở dạng JSON. Trong **Hoạt động công cụ**, từng lệnh web lưu tham số, URL và mã trạng thái HTTP của phản hồi chính, nội dung đã đọc và kết quả công cụ chuẩn bị gửi cho model. Nhật ký giữ phần thân HTML, RSS và Atom mà công cụ đã tải trong giới hạn mạng hiện có 1 MiB. Văn bản các định dạng khác trong nhật ký tối đa 12 KiB, kết quả công cụ hiển thị tối đa 24 KiB. Apex lưu cờ rút gọn trong dữ liệu nhật ký, hiển thị HTML và XML dưới dạng văn bản và không ghi cookie hoặc header xác thực. Log trang không bao gồm tài nguyên phụ từ trình duyệt. Các lượt cũ chỉ hiện phần đã được lưu ở thời điểm chạy.

### Nhắc đúng bước và đối chiếu Colab

| Quan sát trong lượt | Chỉ dẫn khi model trả lời sớm |
| --- | --- |
| Mới mở tài liệu phân tích | Xem lại yêu cầu. Model tự quyết định có cần danh mục. |
| Đã chọn web | Chọn công cụ và mở hướng dẫn. |
| Đã mở hướng dẫn tìm kiếm | Chạy `web_search`. |
| Có kết quả, chưa có hướng dẫn đọc | Chọn URL liên quan và mở hướng dẫn đọc. |
| Có hướng dẫn đọc | Chạy công cụ đọc đã chọn. Khi tiếp tục, dùng đúng URL đã lưu. |
| Có văn bản hoặc dữ liệu, liên kết chưa khớp | Sửa trích dẫn theo `readUrls`. |

Mỗi lần nhắc áp dụng cho yêu cầu kế tiếp và các lần thử lại do lỗi kỹ thuật của yêu cầu đó. `webReminder` ghi lý do và nguyên văn chỉ dẫn. `webRetry` ghi bước, bộ đếm và ảnh chụp `webProgress`. Khi có kết quả mới, chỉ dẫn cũ hết hiệu lực.

Nếu model trả lời sớm sau khi tìm được URL, Apex gửi lại bước đọc với URL đã lưu, giới hạn công cụ cho lần phục hồi đó. Khi cần hướng dẫn, model mở `web_fetch` trước rồi gọi `web_fetch` ở lần kế tiếp. Nhật ký giữ lệnh kèm dữ liệu tại `stepInstruction` và hiển thị lệnh tiếp theo ở **Đọc URL đã lưu**. Trong luồng bình thường model vẫn chọn công cụ và nguồn.

Với Colab, `colabTrace` đối chiếu yêu cầu sau khi áp dụng cấu hình với dữ liệu nhận ở kernel. Sau khi sinh phản hồi, kernel báo model, sự hiện diện của system và số tên công cụ trong mẫu chat, số token vào và ra. Nhật ký đối chiếu chỉ lưu các số đo, tên công cụ, tên model và trạng thái. `matched` xác nhận dữ liệu và các phép kiểm tra mẫu chat. `mismatch` là có sai khác. `unconfirmed` là thiếu xác nhận. Các trạng thái này không đánh giá tính đúng đắn của câu trả lời. Nhật ký cũ có thể không có trường này.

### Thử lại khi model trả rỗng hoặc sai định dạng

Apex thử lại tối đa ba lần cho **mỗi bước**. Lần gọi đầu tiên không tính vào ba lần này. Trong lúc chờ, màn hình chat hiện số lần thử và bước đang sửa. Nhật ký phản hồi ghi `retry_step`, `retry_count`, `retry_limit` và `retry_feedback` nếu còn được thử. Khi model gửi lặp cùng lệnh sai tham số, Apex có thể dừng sớm. Lỗi xác thực, yêu cầu bị từ chối và thao tác **Dừng** không kích hoạt vòng thử lại này.

| Kết quả đã xác nhận | Chỉ dẫn khi phục hồi |
| --- | --- |
| Đã tìm thấy nguồn, còn thiếu hướng dẫn đọc | Gọi `read_tool_guide` với `branch=web`, `tool=web_fetch`. |
| Đã có hướng dẫn và URL | Gọi `web_fetch` một lần với đúng URL đã lưu. Lệnh tìm kiếm lặp hoặc đổi URL bị chặn trước khi chạy. |
| Đã có văn bản | Dùng trích đoạn hiện có, ghi rõ phần chưa kiểm chứng và dẫn URL trong `readUrls`. |

Trong lượt chỉ tra cứu web, khi cần mở hướng dẫn hoặc đọc URL đã tìm, backend gửi bản rút gọn của bước đó gồm system, dữ liệu `webProgress` và chỉ dẫn sửa. Lịch sử gốc vẫn được giữ để trả lời. Mỗi lần thử chỉ dùng các công cụ đã được cấp cho lượt đó. Kiểm tra liên kết sau khi trả lời và xử lý lệnh sai ở nút **Tiếp tục** là hai kiểm tra riêng.

### Kiểm thử Dừng và Tiếp tục

1. Gửi yêu cầu cần kiểm chứng nguồn. Bấm **Dừng** sau khi thẻ báo đã tìm thấy nguồn.
2. Bấm **Tiếp tục tác vụ**. Kiểm tra `web_fetch` dùng đúng URL kết quả đầu. Nếu model gọi sai, Apex cho thử lại một lần.
3. Bấm **Dừng** khi thẻ báo đã đọc. Tiếp tục lần nữa. Khi trích đoạn còn trong RAM, model nhận lại dữ liệu mà không cần tải trang.
4. Kiểm tra thẻ **Đã dẫn nguồn**, mở liên kết và đối chiếu nội dung. Thử câu hỏi mới để kiểm tra không dùng lại nguồn cũ.

Chạy từ `AgentHarnessLocal-fe` trên Linux có Xvfb, mạng và Ollama với `qwen3:8b`. Mặc định dùng cổng 11434 trên máy. Có thể đặt `AGENT_HARNESS_PROMPT_SMOKE_URL` cho máy chủ thử nghiệm không yêu cầu xác thực. Bài thử dùng dữ liệu riêng và tra bài Rust trên Wikipedia.

```bash
npm run build
node scripts/check-web-resume.mjs
AGENT_HARNESS_SMOKE_THINK=1 node scripts/check-web-resume.mjs
```

### Kiểm thử tự động phục hồi

Cùng môi trường với bài thử trên. Chạy từ `AgentHarnessLocal-fe` sau khi build giao diện. Các bài sau dùng phiên WebKit riêng, gửi truy vấn Rust thật đến Wikipedia và chủ động tạo phản hồi HTTP 200 rỗng sau bước tìm kiếm.

- `node scripts/check-web-retry.mjs` dùng Qwen3 8B từ đầu và chèn hai phản hồi rỗng. Kiểm tra giao diện hiện bộ đếm, chỉ tìm một lần, đọc một lần và dẫn đúng URL đã đọc.
- `node scripts/check-web-retry.mjs --after-search` dùng kịch bản cho các lệnh đến hết bước tìm nguồn. Từ lúc phục hồi, Qwen3 8B tự gọi công cụ và trả lời.
- `node scripts/check-web-retry.mjs --limit` mô phỏng model trả rỗng bốn lần. Kiểm tra đủ ba lần thử, thông báo hết lượt, không phát lệnh đọc và vẫn hiện nút tiếp tục.

## Kiểm tra định tuyến tin tức bằng Qwen3 8B

Dùng endpoint Ollama thử nghiệm trong biến `APEX_QWEN_TEST_BASE_URL` và chạy `cargo test --manifest-path src-tauri/Cargo.toml --lib live_qwen_news_route -- --ignored --nocapture` từ thư mục `AgentHarnessLocal-fe` với môi trường native của dự án. Bộ thử gửi các câu hỏi tiếng Việt trong những phiên tách biệt và truy cập web thật. Mỗi ca kiểm tra thứ tự mở hướng dẫn phân tích, chọn Web, đọc Skill, mở hướng dẫn công cụ, đọc nguồn và trích dẫn. Đối chiếu riêng ngày đăng và nội dung bài viết vì khớp URL không đảm bảo tin đúng ngày.

## Kiểm tra model có đọc repo trên Colab

1. Kết nối Qwen3 1.7B theo [hướng dẫn Colab](../AgentHarnessLocal-fe/README.md), chọn dự án và mở chat mới. Ô **Thử phản hồi** không cấp công cụ.
2. Gửi “view qua repo cho tôi và nhận xét”. Trong **Hoạt động công cụ**, kiểm tra `project_selected=true` ở `runtime_environment`.
3. Xem các dòng **Model gọi**. `read_prompt_document(item=analysis)` thành công chỉ xác nhận model nhận được hướng dẫn phân tích. Nếu model dừng ở đây và lặp lại các câu hỏi trong hướng dẫn, lượt thử chưa đạt.
4. Với công cụ trực tiếp, tìm `read_tool_catalog(branch=code)`, `read_tool_guide` và lệnh thực thi. `list_files` cho biết cấu trúc thư mục. Để xác nhận đã đọc nội dung, kiểm tra đường dẫn và kết quả `read_file` hoặc thao tác đọc tương ứng trong `code_mode`.
5. Đối chiếu nhận xét với các tệp đã đọc và kiểm tra ngôn ngữ trả lời.

## Web Research Skill

Trong VS Code, mở [danh mục tiếng Việt](../system-prompts-vie/web/web-tool-index.md) hoặc [danh mục tiếng Anh](../system-prompts-en/web/web-tool-index.md). Mỗi bản có một cây thư mục duy nhất cho từng nhánh.

```text
├── code/
│   ├── code-tool-index.md
│   └── tools/
└── web/
    ├── web-tool-index.md
    ├── tools/
    └── skills/
        ├── web-skills.md
        ├── ... (6 hướng dẫn)
        └── examples/news.md
```

Từ [query-analysis.md](../system-prompts-vie/query-analysis.md), model gọi `read_tool_catalog({"branch":"web"})`. [web-tool-index.md](../system-prompts-vie/web/web-tool-index.md) chứa quy trình tra cứu và các nhánh để chọn theo yêu cầu. Bốn lớp là cách sắp xếp tài liệu. Model có thể mở thẳng một hướng dẫn hoặc ví dụ sau khi nhận danh mục.

```text
web-tool-index.md
├── read_tool_guide(branch="web", tool="web_search") → tools/web-search.md → web_search
├── read_tool_guide(branch="web", tool="web_fetch")  → tools/web-fetch.md  → web_fetch
├── read_skill(skill="web-research", section="verification") → skills/verification.md
└── read_skill(skill="web-research", section="news") → skills/examples/news.md
```

| Lớp | Tài liệu tiếng Việt | Cách mở |
| --- | --- | --- |
| 1 | [Danh mục](../system-prompts-vie/web/skills/web-skills.md) | `read_tool_catalog({"branch":"web"})` |
| 2 | [Khai báo và quy trình](../system-prompts-vie/web/web-tool-index.md) | Trả về cùng danh mục web, trong `document.content` |
| 3 | [Tìm kiếm](../system-prompts-vie/web/skills/search-strategy.md), [chọn nguồn](../system-prompts-vie/web/skills/source-selection.md), [đọc nội dung](../system-prompts-vie/web/skills/content-extraction.md), [kiểm chứng](../system-prompts-vie/web/skills/verification.md), [trích dẫn](../system-prompts-vie/web/skills/citation.md), [xử lý lỗi](../system-prompts-vie/web/skills/error-recovery.md) | Đọc trực tiếp theo tên tệp bỏ đuôi `.md`, ví dụ `read_skill({"skill":"web-research","section":"verification"})` |
| 4 | [Ví dụ tin tức](../system-prompts-vie/web/skills/examples/news.md) | `read_skill({"skill":"web-research","section":"news"})` |

`skillCatalog` đi kèm danh mục web. Model đọc khai báo `web-research` ngay trong `web-tool-index.md`. Khi cần hướng dẫn, model truyền cả `skill` và `section` cho `read_skill`. Thiếu `section`, BE trả `INVALID_ARGUMENT` kèm hướng dẫn sửa. Trước khi dùng một công cụ lần đầu trong lượt, model vẫn cần đọc hướng dẫn của công cụ đó. Đọc kỹ năng không cấp quyền thực thi và không được tính là đã đọc nguồn.

Bản chạy dùng XML nhúng từ [danh mục web](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/web/web-tool-index.md). Có thể xem cùng sơ đồ trong [bản tiếng Anh](../system-prompts-en/web/web-tool-index.md) và [bản tiếng Việt](../system-prompts-vie/web/web-tool-index.md). Kiểm tra cấu trúc và liên kết bằng `python3 AgentHarnessLocal-fe/tests/web-skill-xml.py` ở thư mục gốc.

Nhật ký ghi từng lệnh và XML đã trả cho model. `webProgress.skill` và `sections` chỉ xuất hiện sau khi đọc thành công. Lặp lại trong lượt trả `already_read`. Lượt mới có trạng thái độc lập.

Khi model đã mở danh mục web và tìm nguồn, trang danh sách có liên kết bài viết được ghi vào `indexUrls`. Nếu mới đọc trang danh sách, `choose_article` đề nghị model chọn `articles[].url` và mở bài bằng `web_fetch`. Apex không tự chọn liên kết. Nếu model định kết thúc ngay, Apex nhắc một lần để model xem lại mục tiêu. Model vẫn có thể tóm tắt chính trang danh sách nếu người dùng yêu cầu. Khi đã đọc bài riêng, `citationLinks` ưu tiên URL của các bài đó.

Khi đọc bài, `web_fetch.publishedAt` lấy ngày đăng do trang khai báo trong `article:published_time` hoặc `datePublished` ở phần `head`. Nếu thiếu ngày hợp lệ, trường này bằng `null`. Model đối chiếu ngày đăng, thời điểm sự kiện và khoảng thời gian người dùng hỏi. Trích đoạn dùng cho model bỏ các thẻ tin liên quan có tiêu đề liên kết ngắn nằm trong bài. Nhật ký HTML gốc vẫn giữ các thẻ đó.

Khi sửa trích dẫn sau khi mở bài từ một trang danh sách, bản gửi lại giữ câu hỏi, nội dung các bài và liên kết tương ứng. Kết quả tìm kiếm và trang danh sách chỉ giữ trạng thái hoàn thành. Kiểm tra URL cho biết model có dẫn trang đã mở. Model vẫn cần đối chiếu từng nhận định với nội dung bài.
