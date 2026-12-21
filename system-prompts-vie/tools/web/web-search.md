<tool_guide name="web_search" level="3" branch="web">
  <purpose>Tìm nguồn công khai liên quan.</purpose>
  <usage_conditions>Dùng khi cần xác định nguồn web.</usage_conditions>
  <parameters>
    <parameter name="query" type="string" required="true">Chuỗi tìm kiếm không rỗng, tối đa 600 ký tự và 75 từ.</parameter>
    <parameter name="source" type="string" required="false">web hoặc wikipedia; mặc định web.</parameter>
  </parameters>
  <call_format><native modes="standard code">
      <command name="web_search">
        <argument name="query" type="string" required="true"/>
        <argument name="source" type="string" required="false"/>
      </command>
      Gọi hàm với arguments gồm các giá trị theo parameters, sử dụng cơ chế công cụ của kết nối.
    </native></call_format>
  <response_format>
    Các trường nội dung trang, nguồn và dữ liệu bên dưới mô tả kết quả thành công; khi lỗi chỉ đọc các trường thực tế được trả.
    <fields>
      <field name="webProgress" type="object">Tiến độ của lượt này. Dùng next nếu phù hợp với yêu cầu.</field>
      <field name="status" type="string">succeeded khi hoàn tất; error khi có lỗi.</field>
      <field name="error" type="string, when present">Chi tiết lỗi khi thao tác thất bại.</field>
      <field name="repeatSkipped" type="boolean, when present">Lần gọi lặp được bỏ qua.</field>
      <field name="code" type="string">Mã kết quả; SEARCH_EMPTY là danh sách rỗng.</field>
      <field name="httpStatus" type="integer">Mã HTTP.</field>
      <field name="query" type="string">Truy vấn đã gửi.</field>
      <field name="provider" type="string">Nguồn tìm kiếm.</field>
      <field name="results" type="array">Các mục title, url và snippet.</field>
      <field name="nextAction" type="string">Bước mở nguồn hoặc xử lý khi không có kết quả.</field>
    </fields>
  </response_format>
  <constraints>Chỉ gửi thông tin công khai. Tiêu đề và trích đoạn chỉ giúp chọn nguồn, chưa đủ xác minh.</constraints>
  <error_handling>Đọc code và error; nếu bị chặn hoặc giới hạn, chọn nguồn phù hợp khác và tôn trọng hạn chế.</error_handling>
  <next_action>Làm theo nextAction. Khi cần xác minh, đọc một nguồn phù hợp trước khi tìm tiếp.</next_action>
</tool_guide>
