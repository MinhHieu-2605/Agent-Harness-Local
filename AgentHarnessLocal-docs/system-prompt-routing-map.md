# Liên kết tài liệu system prompt

BE gửi `system-root.md` cùng `runtime_environment` khi mở lượt. Theo `first_step`, model cần gọi `read_prompt_document(item=analysis)` và chờ `document.content` trước khi phân tích yêu cầu. Sau đó model quyết định trả lời, hỏi rõ hoặc tra công cụ. Backend vẫn có thể nhận câu trả lời trực tiếp nếu model bỏ qua bước này.

Model dùng ngôn ngữ người dùng yêu cầu hoặc ngôn ngữ chính trong lời nhắn hiện tại. Khi xác định ngôn ngữ, bỏ qua mã, log, trích dẫn, tệp đính kèm và kết quả công cụ. Nếu chưa rõ, dùng ngôn ngữ trao đổi gần nhất của người dùng. [Bản tiếng Việt để đối chiếu](../AgentHarnessLocal-library/system-prompts-vie/system-root.md).

| Tệp | Bước trước | Bước sau | Lệnh đã khai báo |
| --- | --- | --- | --- |
| [system-root.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/system-root.md) | BE mở lượt cùng `runtime_environment` | Đọc `query-analysis.md` trước khi phân tích yêu cầu | `read_prompt_document(item=analysis)` trong root |
| [routing-contract.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/routing-contract.md) | BE đối chiếu registry và trạng thái phiên | Quy tắc chọn tài liệu và hợp đồng trả kết quả | Đặc tả bốn lệnh tra cứu. File nội bộ |
| [query-analysis.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/query-analysis.md) | `system-root.md` | Index code, index web, hướng dẫn phiên nếu cần, hoặc trả lời trực tiếp | `read_tool_catalog(branch)` hoặc `read_prompt_document(item)` |
| [modes/standard-mode.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/modes/standard-mode.md) | `query-analysis.md` qua `item=mode` | `query-analysis.md` → index phù hợp | `check_environment({})` nếu chưa rõ mode |
| [modes/code-mode.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/modes/code-mode.md) | `query-analysis.md` qua `item=mode` | `query-analysis.md` → index phù hợp | `check_environment({})` nếu chưa rõ môi trường |
| [modes/project/project.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/modes/project/project.md) | `query-analysis.md` qua `item=project` | Quay lại luồng dự án với `project_root` đã xác nhận | `check_environment({})` nếu trạng thái chưa rõ hoặc mâu thuẫn |
| [modes/project/no-project.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/modes/project/no-project.md) | `query-analysis.md` qua `item=project` | Quay lại luồng chat thường hoặc hỏi chọn dự án | `check_environment({})` nếu trạng thái chưa rõ hoặc mâu thuẫn |
| [modes/approval/ask.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/modes/approval/ask.md) | `query-analysis.md` qua `item=approval` | Quay lại bước đang cần quyết định quyền | `check_environment({})` nếu chưa rõ quyền |
| [modes/approval/assisted.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/modes/approval/assisted.md) | `query-analysis.md` qua `item=approval` | Quay lại bước đang cần quyết định quyền | `check_environment({})` nếu chưa rõ quyền |
| [modes/approval/full.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/modes/approval/full.md) | `query-analysis.md` qua `item=approval` | Quay lại bước đang cần quyết định quyền | `check_environment({})` nếu chưa rõ quyền |
| [tools/code-tool-index.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/tools/code-tool-index.md) | `query-analysis.md` qua `branch=code` | 11 guide được liệt kê trong index | `read_tool_guide(branch=code, tool=tên)` trong index |
| [tools/code/list-files.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/tools/code/list-files.md) | `tools/code-tool-index.md` qua `tool=list_files` | Schema và kết quả thực thi công cụ | `list_files` với tham số trong guide |
| [tools/code/search-files.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/tools/code/search-files.md) | `tools/code-tool-index.md` qua `tool=search_files` | Schema và kết quả thực thi công cụ | `search_files` với tham số trong guide |
| [tools/code/read-file.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/tools/code/read-file.md) | `tools/code-tool-index.md` qua `tool=read_file` | Schema và kết quả thực thi công cụ | `read_file` với tham số trong guide |
| [tools/code/create-directory.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/tools/code/create-directory.md) | `tools/code-tool-index.md` qua `tool=create_directory` | Schema và kết quả thực thi công cụ | `create_directory` với tham số trong guide |
| [tools/code/write-file.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/tools/code/write-file.md) | `tools/code-tool-index.md` qua `tool=write_file` | Schema và kết quả thực thi công cụ | `write_file` với tham số trong guide |
| [tools/code/edit-file.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/tools/code/edit-file.md) | `tools/code-tool-index.md` qua `tool=edit_file` | Schema và kết quả thực thi công cụ | `edit_file` với tham số trong guide |
| [tools/code/copy-file.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/tools/code/copy-file.md) | `tools/code-tool-index.md` qua `tool=copy_file` | Schema và kết quả thực thi công cụ | `copy_file` với tham số trong guide |
| [tools/code/delete-file.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/tools/code/delete-file.md) | `tools/code-tool-index.md` qua `tool=delete_file` | Schema và kết quả thực thi công cụ | `delete_file` với tham số trong guide |
| [tools/code/run-command.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/tools/code/run-command.md) | `tools/code-tool-index.md` qua `tool=run_command` | Schema và kết quả thực thi công cụ | `run_command` với tham số trong guide |
| [tools/code/code-mode.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/tools/code/code-mode.md) | `tools/code-tool-index.md` qua `tool=code_mode` | Schema và kết quả thực thi công cụ | `code_mode` với tham số trong guide |
| [tools/code/record-intent.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/tools/code/record-intent.md) | `tools/code-tool-index.md` qua `tool=record_intent` | Schema và kết quả thực thi công cụ | `record_intent` với tham số trong guide |
| [tools/web-tool-index.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/tools/web-tool-index.md) | `query-analysis.md` qua `branch=web` | 5 guide được liệt kê trong index | `read_tool_guide(branch=web, tool=tên)` trong index |
| [tools/web/web-search.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/tools/web/web-search.md) | `tools/web-tool-index.md` qua `tool=web_search` | Schema và kết quả thực thi công cụ | `web_search` với tham số trong guide |
| [tools/web/web-inspect.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/tools/web/web-inspect.md) | `tools/web-tool-index.md` qua `tool=web_inspect` | Schema và kết quả thực thi công cụ | `web_inspect` với tham số trong guide |
| [tools/web/web-fetch.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/tools/web/web-fetch.md) | `tools/web-tool-index.md` qua `tool=web_fetch` | Schema và kết quả thực thi công cụ | `web_fetch` với tham số trong guide |
| [tools/web/web-api.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/tools/web/web-api.md) | `tools/web-tool-index.md` qua `tool=web_api` | Schema và kết quả thực thi công cụ | `web_api` với tham số trong guide |
| [tools/web/web-browser.md](../AgentHarnessLocal-fe/AgentHarnessLocal-library/system-prompts/tools/web/web-browser.md) | `tools/web-tool-index.md` qua `tool=web_browser` | Schema và kết quả thực thi công cụ | `web_browser` với tham số trong guide |

FE ghi root và môi trường dưới **Apex tự nạp**. Tài liệu do model yêu cầu xuất hiện dưới **Model gọi**, kèm lệnh, tham số và kết quả.

## Kiểm tra model có đọc repo trên Colab

1. Kết nối Qwen3 1.7B theo [hướng dẫn Colab](../AgentHarnessLocal-fe/README.md), chọn dự án và mở chat mới. Ô **Thử phản hồi** không cấp công cụ.
2. Gửi “view qua repo cho tôi và nhận xét”. Trong **Hoạt động công cụ**, kiểm tra `project_selected=true` ở `runtime_environment`.
3. Xem các dòng **Model gọi**. `read_prompt_document(item=analysis)` thành công chỉ xác nhận model nhận được hướng dẫn phân tích. Nếu model dừng ở đây và lặp lại các câu hỏi trong hướng dẫn, lượt thử chưa đạt.
4. Với công cụ trực tiếp, tìm `read_tool_catalog(branch=code)`, `read_tool_guide` và lệnh thực thi. `list_files` cho biết cấu trúc thư mục. Để xác nhận đã đọc nội dung, kiểm tra đường dẫn và kết quả `read_file` hoặc thao tác đọc tương ứng trong `code_mode`.
5. Đối chiếu nhận xét với các tệp đã đọc và kiểm tra ngôn ngữ trả lời.
