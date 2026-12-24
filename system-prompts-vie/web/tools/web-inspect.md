<tool_guide name="web_inspect" level="3" branch="web">
  <purpose>Đọc tiêu đề và đề mục của trang công khai.</purpose>
  <usage_conditions>Dùng khi cần xác định phần cần đọc trên trang đã biết.</usage_conditions>
  <parameters>
    <parameter name="url" type="string" required="true">URL HTTPS công khai trên cổng mặc định.</parameter>
  </parameters>
  <call_format><native modes="standard code">
      <command name="web_inspect">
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
      <field name="title" type="string">Tiêu đề trang.</field>
      <field name="url" type="string">URL trang.</field>
      <field name="headings" type="array">Các đề mục gồm id, level và title.</field>
      <field name="articles" type="array">Các liên kết bài viết được phát hiện.</field>
    </fields>
  </response_format>
  <constraints>ID đề mục chỉ dùng với URL gốc. Đề mục không xác minh nội dung chưa đọc.</constraints>
  <error_handling>Kiểm tra code và error; khi trang bị chặn hoặc không đọc được, chọn nguồn khác.</error_handling>
  <next_action>Dùng id làm section_id cho web_fetch hoặc đọc trang trực tiếp nếu không có heading.</next_action>
</tool_guide>
