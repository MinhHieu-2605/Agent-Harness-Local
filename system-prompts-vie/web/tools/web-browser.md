<tool_guide name="web_browser" level="3" branch="web">
  <purpose>Đọc nội dung trang JavaScript công khai bằng trình duyệt cách ly.</purpose>
  <usage_conditions>Dùng khi nội dung tĩnh không đủ và có URL trang.</usage_conditions>
  <parameters>
    <parameter name="url" type="string" required="true">URL HTTPS công khai không chứa thông tin xác thực.</parameter>
  </parameters>
  <call_format><native modes="standard code">
      <command name="web_browser">
        <argument name="url" type="string" required="true"/>
      </command>
      Gọi hàm với arguments gồm các giá trị theo parameters, sử dụng cơ chế công cụ của kết nối.
    </native></call_format>
  <response_format>
    Các trường nội dung trang, nguồn và dữ liệu bên dưới mô tả kết quả thành công; khi lỗi chỉ đọc các trường thực tế được trả.
    <fields>
      <field name="status" type="string">succeeded khi hoàn tất; error khi có lỗi.</field>
      <field name="error" type="string, khi có">Chi tiết lỗi khi thao tác thất bại.</field>
      <field name="repeatSkipped" type="boolean, khi có">Lần gọi lặp được bỏ qua.</field>
      <field name="code" type="string">Mã kết quả.</field>
      <field name="httpStatus" type="integer">Mã HTTP.</field>
      <field name="url" type="string">URL trang.</field>
      <field name="title" type="string">Tiêu đề trang.</field>
      <field name="text" type="string">Nội dung đã hiển thị.</field>
      <field name="retrievedAt" type="string">Thời điểm lấy theo UTC.</field>
      <field name="truncated" type="boolean">Nội dung có bị cắt hay không.</field>
    </fields>
  </response_format>
  <constraints>Chỉ đọc, không đăng nhập hoặc tương tác, không vượt CAPTCHA; tài nguyên hỗ trợ GET cùng origin.</constraints>
  <error_handling>Kiểm tra code và error; nếu trang chặn hoặc thiếu dữ liệu, chọn nguồn phù hợp khác.</error_handling>
  <next_action>Chỉ kết luận từ nội dung thực sự có trong text và ghi nguồn.</next_action>
</tool_guide>
