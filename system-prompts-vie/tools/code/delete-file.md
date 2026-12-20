<tool_guide name="delete_file" level="3" branch="code">
  <purpose>Xóa một file thông thường trong dự án.</purpose>
  <usage_conditions>Cần dự án; chờ phê duyệt khi chính sách yêu cầu.</usage_conditions>
  <parameters>
    <parameter name="path" type="string" required="true">Đường dẫn file tương đối.</parameter>
  </parameters>
  <call_format><native modes="standard code">
      <command name="delete_file">
        <argument name="path" type="string" required="true"/>
      </command>
      Gọi hàm với arguments gồm các giá trị theo parameters, sử dụng cơ chế công cụ của kết nối.
    </native></call_format>
  <response_format>
    Các trường phụ thuộc kết quả thực tế; khi lỗi hoặc bị từ chối có thể không có output hay exitCode.
    <fields>
      <field name="status" type="string">Trạng thái thực tế, có thể là succeeded, error, blocked, denied hoặc not_run.</field>
      <field name="output" type="string, khi có">Kết quả xóa.</field>
      <field name="error" type="string, khi có">Thông tin lỗi.</field>
    </fields>
  </response_format>
  <constraints>Chỉ áp dụng cho file trong phạm vi dự án, không dùng để xóa thư mục.</constraints>
  <error_handling>Nếu file thiếu hoặc thay đổi, kiểm tra lại. Không lặp thao tác bị từ chối.</error_handling>
  <next_action>Báo kết quả xóa thực tế.</next_action>
</tool_guide>
