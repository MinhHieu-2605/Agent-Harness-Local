<tool_index level="2" branch="web">
  <core_directive>
    Chọn công cụ theo việc cần làm. Đọc hướng dẫn trước lần dùng đầu tiên trong lượt.
    Chỉ gửi dữ liệu công khai. Biết URL thì đọc trực tiếp. Dùng đoạn trích để chọn nguồn, đọc trang gốc để xác minh.
  </core_directive>
  <web_discovery>
    <tool name="web_search" file="./web/web-search.md" native_modes="standard code">Tìm nguồn công khai liên quan.</tool>
  </web_discovery>
  <web_inspection>
    <tool name="web_inspect" file="./web/web-inspect.md" native_modes="standard code">Đọc tiêu đề và các đề mục để chọn phần cần xem.</tool>
  </web_inspection>
  <web_content>
    <tool name="web_fetch" file="./web/web-fetch.md" native_modes="standard code">Đọc trang web hoặc một phần trang để kiểm chứng.</tool>
    <tool name="web_api" file="./web/web-api.md" native_modes="standard code">Đọc JSON, RSS hoặc Atom công khai.</tool>
    <tool name="web_browser" file="./web/web-browser.md" native_modes="standard code">Hiển thị trang JavaScript công khai trong trình duyệt cách ly.</tool>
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
