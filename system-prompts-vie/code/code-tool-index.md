<tool_index level="2" branch="code">
  <core_directive>
    Chọn công cụ trong danh mục. Để mở hướng dẫn, gọi read_tool_guide với branch="code" và đúng tên công cụ. Làm theo hướng dẫn để chạy công cụ.
    native_modes cho biết mode gọi trực tiếp. sdk="python" dùng được trong code_mode. Khi chưa chọn dự án, chỉ có record_intent.
  </core_directive>
  <project_read>
    <tool name="list_files" file="./tools/list-files.md" native_modes="standard code" sdk="python">Liệt kê các mục trực tiếp trong thư mục dự án.</tool>
    <tool name="search_files" file="./tools/search-files.md" native_modes="standard code" sdk="python">Tìm chuỗi trong file dự án.</tool>
    <tool name="read_file" file="./tools/read-file.md" native_modes="standard code" sdk="python">Đọc file hoặc một khoảng dòng.</tool>
  </project_read>
  <project_management>
    <tool name="create_directory" file="./tools/create-directory.md" native_modes="standard code">Tạo thư mục dự án.</tool>
    <tool name="write_file" file="./tools/write-file.md" native_modes="standard code">Tạo hoặc thay toàn bộ nội dung file.</tool>
    <tool name="edit_file" file="./tools/edit-file.md" native_modes="standard code">Thay đoạn văn bản cụ thể trong file.</tool>
    <tool name="copy_file" file="./tools/copy-file.md" native_modes="standard code">Sao chép file trong dự án tới đường dẫn mới.</tool>
    <tool name="delete_file" file="./tools/delete-file.md" native_modes="standard code">Xóa file dự án.</tool>
  </project_management>
  <execution>
    <tool name="run_command" file="./tools/run-command.md" native_modes="standard code">Chạy lệnh trong bản sao dự án cách ly, ngoại tuyến.</tool>
    <tool name="code_mode" file="./tools/code-mode.md" native_modes="code">Chạy Python hoặc Java trong sandbox đọc bản chụp dự án.</tool>
  </execution>
  <orchestration>
    <tool name="record_intent" file="./tools/record-intent.md" native_modes="standard code">Ghi nhận mục tiêu, ràng buộc và kết quả cần giao.</tool>
  </orchestration>
  <guide_request>
    <purpose>Đọc hướng dẫn của công cụ đã chọn.</purpose>
    <call_format>
      <command name="read_tool_guide">
        <argument name="branch" type="string" required="true" value="code"/>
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
