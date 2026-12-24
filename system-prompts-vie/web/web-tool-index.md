```xml
<tool_index level="2" branch="web">
  <core_directive>
    Chỉ gửi dữ liệu công khai. Trước khi dùng mỗi công cụ lần đầu, gọi read_tool_guide với branch="web" và tên công cụ.
    Khi tiếp tục, dùng dữ liệu đã lưu. Khi xác minh lại, đọc nguồn trong lượt mới.
  </core_directive>
  <skill name="web-research" layer="2">
    <scope>Tìm và kiểm chứng thông tin công khai, đối chiếu nguồn và dẫn bài gốc.</scope>
    <references sections="search-strategy source-selection content-extraction verification citation error-recovery news"/>
  </skill>
  <working_memory tool="update_memory">
    <instruction>Sau mỗi bước có kết quả, khi được yêu cầu, ghi một thẻ ngắn. Giữ mã cần cho bước sau. S là nguồn gợi ý, E là nội dung đã đọc, I là mục lục. Chỉ dẫn nguồn đã kiểm chứng.</instruction>
    <example>{"summary":"Đã tìm thấy bài phù hợp","next_action":"Đọc bài S2","refs":["S2"]}</example>
  </working_memory>
  <workflow>
    <scope>Xác định chủ đề, địa điểm và khoảng thời gian theo múi giờ của phiên.</scope>
    <step section="search-strategy">Đã có URL thì mở nguồn. Nếu thiếu nguồn, dùng web_search.</step>
    <step section="source-selection">Chọn bài gốc phù hợp. Dùng tiêu đề và đoạn trích để tìm bài.</step>
    <step section="content-extraction">Đọc bài bằng web_fetch. Dùng web_api cho dữ liệu công khai hoặc web_browser nếu trang cần JavaScript.</step>
    <step section="verification">Đối chiếu từng nhận định với nội dung bài. Kiểm tra ngày đăng, thời điểm sự kiện, địa điểm và đơn vị.</step>
    <step section="citation">Trả lời theo ngôn ngữ người dùng. Dẫn đúng URL đã đọc cạnh từng nhận định.</step>
    <on_error section="error-recovery">Nếu thiếu bằng chứng, thử nguồn khác. Nêu rõ phần chưa xác minh.</on_error>
    <example section="news">Ví dụ điểm tin theo thời gian.</example>
  </workflow>
  <skill_request>
    <purpose>Khi cần hướng dẫn, gọi read_skill với tên kỹ năng và section của bước đó.</purpose>
    <call_format><command name="read_skill"><argument name="skill" type="string" required="true" value="web-research"/><argument name="section" type="string" required="true">Dùng tên section ở trên.</argument></command></call_format>
    <example>{"name":"read_skill","arguments":{"skill":"web-research","section":"verification"}}</example>
    <instruction>Đọc document.content rồi tiếp tục bước đang làm.</instruction>
  </skill_request>
  <web_discovery>
    <tool name="web_search" file="./tools/web-search.md" native_modes="standard code">Tìm nguồn công khai liên quan.</tool>
  </web_discovery>
  <web_inspection>
    <tool name="web_inspect" file="./tools/web-inspect.md" native_modes="standard code">Đọc tiêu đề và các đề mục để chọn phần cần xem.</tool>
  </web_inspection>
  <web_content>
    <tool name="web_fetch" file="./tools/web-fetch.md" native_modes="standard code">Đọc trang web hoặc một phần trang để kiểm chứng.</tool>
    <tool name="web_api" file="./tools/web-api.md" native_modes="standard code">Đọc JSON, RSS hoặc Atom công khai.</tool>
    <tool name="web_browser" file="./tools/web-browser.md" native_modes="standard code">Hiển thị trang JavaScript công khai trong trình duyệt cách ly.</tool>
  </web_content>
  <guide_request>
    <purpose>Đọc hướng dẫn của công cụ đã chọn.</purpose>
    <call_format>
      <command name="read_tool_guide">
        <argument name="branch" type="string" required="true" value="web"/>
        <argument name="tool" type="string" required="true">Dùng đúng tên trong name.</argument>
      </command>
    </call_format>
    <response_format>
      <field name="status">succeeded, already_read hoặc error.</field>
      <field name="document" when="succeeded">name, path và content của guide được chọn.</field>
      <field name="code" when="error">Mã lỗi.</field>
      <field name="invalid_fields" when="error">Các trường liên quan.</field>
      <field name="correction" when="error">Hướng sửa cho lỗi hiện tại.</field>
    </response_format>
    <instruction>succeeded → đọc document.content rồi gọi công cụ. already_read → dùng lại hướng dẫn trong lượt. error → làm theo lookup_handling.</instruction>
  </guide_request>
</tool_index>
```

### Công cụ

[web_search](tools/web-search.md) · [web_inspect](tools/web-inspect.md) · [web_fetch](tools/web-fetch.md) · [web_api](tools/web-api.md) · [web_browser](tools/web-browser.md)

### Kỹ năng

- [Danh mục kỹ năng web](skills/web-skills.md)
- [Chiến lược tìm kiếm](skills/search-strategy.md)
- [Chọn nguồn](skills/source-selection.md)
- [Trích xuất nội dung](skills/content-extraction.md)
- [Kiểm chứng](skills/verification.md)
- [Trích dẫn](skills/citation.md)
- [Xử lý lỗi](skills/error-recovery.md)
- [Ví dụ tin tức](skills/examples/news.md)
