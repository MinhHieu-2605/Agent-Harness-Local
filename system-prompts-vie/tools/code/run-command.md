<tool_guide name="run_command" level="3" branch="code">
  <purpose>Chạy lệnh shell trong bản sao dự án cách ly.</purpose>
  <usage_conditions>Cần dự án; chờ phê duyệt theo quyền phiên.</usage_conditions>
  <parameters>
    <parameter name="shell" type="string" required="true">Chọn bash hoặc powershell.</parameter>
    <parameter name="command" type="string" required="true">Lệnh shell không rỗng, không chứa NUL.</parameter>
  </parameters>
  <call_format><native modes="standard code">
      <command name="run_command">
        <argument name="shell" type="string" required="true"/>
        <argument name="command" type="string" required="true"/>
      </command>
      Gọi hàm với arguments gồm các giá trị theo parameters, sử dụng cơ chế công cụ của kết nối.
    </native></call_format>
  <response_format>
    Các trường phụ thuộc kết quả thực tế; khi lỗi hoặc bị từ chối có thể không có output hay exitCode.
    <fields>
      <field name="status" type="string">Trạng thái thực tế, có thể là succeeded, error, blocked, denied hoặc not_run.</field>
      <field name="output" type="string">Đầu ra của lệnh.</field>
      <field name="exitCode" type="integer hoặc null, khi có">Mã thoát tiến trình.</field>
      <field name="error" type="string, khi có">Thông tin lỗi.</field>
    </fields>
  </response_format>
  <constraints>Sandbox ngoại tuyến mới cho mỗi lần gọi; thay đổi trong bản sao không ghi về dự án thật.</constraints>
  <error_handling>Đọc output và exitCode để xử lý lỗi; tôn trọng từ chối và không lặp thao tác bị từ chối.</error_handling>
  <next_action>Báo kết quả lệnh và phạm vi xác minh trong bản sao.</next_action>
</tool_guide>
