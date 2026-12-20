<tool_guide name="web_api" level="3" branch="web">
  <purpose>Đọc JSON, RSS hoặc Atom từ nguồn HTTPS công khai.</purpose>
  <usage_conditions>Dùng endpoint hoặc feed phù hợp với thông tin cần kiểm chứng.</usage_conditions>
  <parameters>
    <parameter name="url" type="string" required="true">URL HTTPS công khai không chứa thông tin xác thực.</parameter>
  </parameters>
  <call_format><native modes="standard code">
      <command name="web_api">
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
      <field name="format" type="string">Loại dữ liệu.</field>
      <field name="url" type="string">URL nguồn.</field>
      <field name="retrievedAt" type="string">Thời điểm lấy theo UTC.</field>
      <field name="serverDate" type="string hoặc null">Ngày server cung cấp.</field>
      <field name="data" type="JSON">Giá trị JSON hoặc mảng các mục feed.</field>
    </fields>
  </response_format>
  <constraints>Phân biệt thời điểm lấy dữ liệu với thời điểm báo giá hoặc xuất bản. RSS và Atom trả tối đa 5 mục.</constraints>
  <error_handling>Kiểm tra code và error; tôn trọng giới hạn truy cập, chọn nguồn khác khi cần.</error_handling>
  <next_action>Đối chiếu đơn vị, thời điểm dữ liệu và nguồn trước khi trả lời.</next_action>
</tool_guide>
