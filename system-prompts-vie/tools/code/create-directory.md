<tool_guide name="create_directory" level="3" branch="code">
  <purpose>Tạo thư mục dự án.</purpose>
  <usage_conditions>Cần dự án và quyền phiên; chờ phê duyệt khi được yêu cầu.</usage_conditions>
  <parameters>
    <parameter name="path" type="string" required="true">Đường dẫn thư mục tương đối.</parameter>
  </parameters>
  <call_format><native modes="standard code">
      <command name="create_directory">
        <argument name="path" type="string" required="true"/>
      </command>
      Gọi hàm với arguments gồm các giá trị theo parameters, sử dụng cơ chế công cụ của kết nối.
    </native></call_format>
  <response_format>
    Các trường phụ thuộc kết quả thực tế; khi lỗi hoặc bị từ chối có thể không có output hay exitCode.
    <fields>
      <field name="status" type="string">Trạng thái thực tế, có thể là succeeded, error, blocked, denied hoặc not_run.</field>
      <field name="output" type="string, khi có">Kết quả tạo hoặc thư mục đã có.</field>
      <field name="outcome" type="string, khi có">already_exists cho biết thư mục đã tồn tại.</field>
      <field name="changed" type="boolean, khi có">false cho biết không thay đổi.</field>
    </fields>
  </response_format>
  <constraints>Thư mục cha phải tồn tại. Công cụ chịu phạm vi dự án và chính sách quyền.</constraints>
  <error_handling>Kiểm tra thư mục cha và xung đột file. Nếu bị từ chối, dừng thao tác.</error_handling>
  <next_action>Sau khi thành công mới tạo file hoặc thư mục con phụ thuộc.</next_action>
</tool_guide>
