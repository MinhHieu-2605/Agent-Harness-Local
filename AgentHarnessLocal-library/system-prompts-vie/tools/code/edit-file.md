<tool_guide name="edit_file" level="3" branch="code">
  <purpose>Thay đoạn văn bản chính xác trong file dự án.</purpose>
  <usage_conditions>Cần đọc file bằng read_file trực tiếp trong lượt hiện tại; chờ phê duyệt khi cần.</usage_conditions>
  <parameters>
    <parameter name="path" type="string" required="true">Đường dẫn file tương đối.</parameter>
    <parameter name="old_string" type="string" required="true">Đoạn gốc không rỗng, giữ nguyên khoảng trắng và bỏ số dòng.</parameter>
    <parameter name="new_string" type="string" required="true">Văn bản thay thế; chuỗi rỗng dùng để xóa đoạn.</parameter>
    <parameter name="replace_all" type="boolean" required="false">Mặc định false; true thay mọi vị trí khớp.</parameter>
  </parameters>
  <call_format><native modes="standard code">
      <command name="edit_file">
        <argument name="path" type="string" required="true"/>
        <argument name="old_string" type="string" required="true"/>
        <argument name="new_string" type="string" required="true"/>
        <argument name="replace_all" type="boolean" required="false"/>
      </command>
      Gọi hàm với arguments gồm các giá trị theo parameters, sử dụng cơ chế công cụ của kết nối.
    </native></call_format>
  <response_format>
    Các trường phụ thuộc kết quả thực tế; khi lỗi hoặc bị từ chối có thể không có output hay exitCode.
    <fields>
      <field name="status" type="string">Trạng thái thực tế, có thể là succeeded, error, blocked, denied hoặc not_run.</field>
      <field name="changed" type="boolean, khi có">Đã thay đổi file hay chưa.</field>
      <field name="verified" type="boolean, khi có">Thay đổi đã được xác minh hay chưa.</field>
      <field name="path" type="string, khi có">Đường dẫn file.</field>
      <field name="outcome" type="string, khi có">Mã kết quả hoặc tình huống lỗi.</field>
      <field name="error" type="string, khi có">Chi tiết lỗi.</field>
      <field name="guidance" type="string, khi có">Chỉ dẫn xử lý lỗi.</field>
      <field name="nextTool" type="object, khi có">Lệnh đọc vùng file được đề xuất sau lỗi khớp đoạn.</field>
    </fields>
  </response_format>
  <constraints>Đoạn gốc phải khớp duy nhất trừ khi replace_all=true; tuân thủ quyền và giới hạn file.</constraints>
  <error_handling>Nếu đoạn không khớp hoặc nội dung thay đổi, đọc lại và chọn đoạn chính xác. Không lặp đoạn đã bị từ chối.</error_handling>
  <next_action>Kiểm tra trạng thái verified và đọc lại khi cần.</next_action>
</tool_guide>
