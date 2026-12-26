```xml
<tool_index level="2" branch="web">
  <guide file="web-research.md" response="researchGuide"/>
  <tool name="web_search" file="./web/web-search.md" native_modes="standard code">Tìm nguồn công khai liên quan.</tool>
  <tool name="web_inspect" file="./web/web-inspect.md" native_modes="standard code">Đọc tiêu đề và các đề mục để chọn phần cần xem.</tool>
  <tool name="web_fetch" file="./web/web-fetch.md" native_modes="standard code">Đọc trang web hoặc một phần trang để kiểm chứng.</tool>
  <tool name="web_api" file="./web/web-api.md" native_modes="standard code">Đọc JSON, RSS hoặc Atom công khai.</tool>
  <tool name="web_browser" file="./web/web-browser.md" native_modes="standard code">Hiển thị trang JavaScript công khai trong trình duyệt cách ly.</tool>
  <guide_request>Đọc hướng dẫn con trước khi dùng công cụ. Gọi read_tool_guide với branch="web" và tool là tên trong danh mục.</guide_request>
</tool_index>
```
