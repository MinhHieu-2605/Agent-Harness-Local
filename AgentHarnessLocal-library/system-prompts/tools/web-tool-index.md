# Apex Local — Danh mục công cụ Internet

```xml
<tool_index level="2" branch="web">
  <core_directive>
    Chọn công cụ theo tác dụng. Dùng đúng giá trị name của thẻ tool.
    Trước lần dùng đầu tiên trong lượt, tự lấy hướng dẫn và chờ thành công.
    Dùng lại hướng dẫn đã đọc trong lượt. Lần đọc thất bại không được tính.
    Kết quả tìm kiếm chỉ giúp chọn nguồn. Để kiểm chứng, đọc nội dung liên quan.
    Khi đã có URL, có thể đọc trực tiếp. Chỉ khảo sát nếu cần chọn đề mục.
  </core_directive>

  <web_discovery>
    ## Tìm kiếm nguồn thông tin

    <tool name="web_search" file="./web/web-search.md" native_modes="standard code">
      Tìm kiếm thông tin trên Internet và thu thập danh sách nguồn công khai có liên quan.
    </tool>
  </web_discovery>

  <web_inspection>
    ## Khảo sát cấu trúc trang

    <tool name="web_inspect" file="./web/web-inspect.md" native_modes="standard code">
      Đọc tiêu đề, cấu trúc đề mục và xác định các phần nội dung cần truy xuất.
    </tool>
  </web_inspection>

  <web_content>
    ## Truy xuất nội dung

    <tool name="web_fetch" file="./web/web-fetch.md" native_modes="standard code">
      Đọc nội dung trang web hoặc một phần nội dung cụ thể để phân tích, đối chiếu và kiểm chứng thông tin.
    </tool>
    <tool name="web_api" file="./web/web-api.md" native_modes="standard code">
      Đọc JSON, RSS hoặc Atom công khai. Ưu tiên API báo giá trực tiếp cho giá hiện tại.
    </tool>
    <tool name="web_browser" file="./web/web-browser.md" native_modes="standard code">
      Đọc trang JavaScript công khai trong trình duyệt cách ly khi văn bản tĩnh chưa đủ.
    </tool>
  </web_content>

  <guide_request>
    <command>{"name":"read_tool_guide","arguments":{"branch":"web","tool":"{tool}"}}</command>
    <instruction>Thay {tool} bằng tên công cụ. Không gửi đường dẫn, tên thẻ hay trường level.</instruction>
  </guide_request>
</tool_index>
```
