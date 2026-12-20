<tool_guide name="write_file" level="3" branch="code">
  <purpose>Tạo file hoặc thay toàn bộ nội dung file.</purpose>
  <usage_conditions>Cần dự án; đọc đầy đủ file hiện có trước khi ghi đè và chờ phê duyệt khi cần.</usage_conditions>
  <parameters>
    <parameter name="path" type="string" required="true">Đường dẫn file tương đối.</parameter>
    <parameter name="content" type="string" required="true">Toàn bộ nội dung UTF-8 cần ghi, không chứa NUL.</parameter>
  </parameters>
  <call_format><native modes="standard code">
      <command name="write_file">
        <argument name="path" type="string" required="true"/>
        <argument name="content" type="string" required="true"/>
      </command>
      Gọi hàm với arguments gồm các giá trị theo parameters, sử dụng cơ chế công cụ của kết nối.
    </native></call_format>
  <response_format>
    Các trường phụ thuộc kết quả thực tế; khi lỗi hoặc bị từ chối có thể không có output hay exitCode.
    <fields>
      <field name="status" type="string">Trạng thái thực tế, có thể là succeeded, error, blocked, denied hoặc not_run.</field>
      <field name="output" type="string, khi có">Kết quả ghi.</field>
      <field name="outcome" type="string, khi có">unchanged cho biết nội dung đã khớp.</field>
      <field name="changed" type="boolean, khi có">false cho biết không thay đổi.</field>
      <field name="error" type="string, khi có">Thông tin lỗi.</field>
    </fields>
  </response_format>
  <constraints>Thư mục cha phải tồn tại. Không dùng nội dung đọc một phần để ghi đè. Tuân thủ giới hạn kích thước và quyền phiên.</constraints>
  <error_handling>Nếu cần đọc lại hoặc nội dung đã thay đổi, đọc file hiện tại rồi đánh giá lại. Tôn trọng từ chối.</error_handling>
  <next_action>Kiểm tra kết quả và phân biệt ghi thành công với không có thay đổi.</next_action>
</tool_guide>
