<tool_index level="2" branch="web">
  <core_directive>
    Chọn một công cụ bên dưới. Để mở hướng dẫn, gọi read_tool_guide với branch="web" và đúng tên công cụ.
    Để tìm nguồn, gọi read_tool_guide với {"branch":"web","tool":"web_search"}. Làm theo hướng dẫn để chạy web_search. Chỉ gửi dữ liệu công khai.
    Khi cần dữ liệu mới hoặc nguồn cho thông tin đã nêu, làm theo ba bước.
    Với tin tức, tìm theo chủ đề và ngày. Dùng current_date và timezone để đối chiếu thời điểm đăng với khoảng thời gian yêu cầu. Điểm tin ngắn gọn bằng ngôn ngữ của người dùng. Nêu rõ nếu chưa xác minh được ngày đăng.
    Khi được yêu cầu xác minh lại, xác định dữ kiện trước đó và đọc nguồn trong lượt này trước khi xác nhận.
    1. Nếu đã biết URL nguồn, chuyển thẳng sang bước 2. Nếu cần tìm nguồn, gọi web_search.
    2. Đọc nguồn bằng web_fetch. Dùng web_api cho nguồn cấp dữ liệu công khai hoặc web_browser khi trang cần JavaScript. Chỉ dùng web_inspect để tìm mục cần đọc.
    3. Đối chiếu thông tin với nội dung nguồn. Với giá, kiểm tra ngày, sản phẩm, đơn vị và chiều mua hoặc bán. Gắn liên kết trang cụ thể cạnh thông tin.
    Nếu nguồn không truy cập được hoặc thiếu dữ kiện, thử nguồn khác. Nêu rõ phần chưa xác minh.
    webProgress do Apex cập nhật theo lượt. goal là yêu cầu rút gọn. query là truy vấn. candidateUrl là nguồn dự kiến. readUrls là các trang đã đọc. missing và next cho biết việc còn thiếu và bước tiếp theo.
    Khi tiếp tục, nếu có đoạn trích đã đọc, dùng đoạn đó. Nếu chỉ có URL đã lưu, gọi web_fetch với đúng URL đó. Không tìm lại.
    Dẫn nguồn bằng [tiêu đề](URL) với URL trả về. Không suy ra dữ kiện từ tiêu đề hoặc đoạn trích kết quả tìm kiếm.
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
