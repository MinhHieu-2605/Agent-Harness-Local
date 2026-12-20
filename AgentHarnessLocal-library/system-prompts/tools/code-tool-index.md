# Apex Local — Danh mục công cụ lập trình

```xml
<tool_index level="2" branch="code">
  <core_directive>
    Chọn công cụ theo tác dụng. Dùng đúng giá trị name của thẻ tool.
    Trước lần dùng đầu tiên trong lượt, tự lấy hướng dẫn và chờ thành công.
    Dùng lại hướng dẫn đã đọc trong lượt. Lần đọc thất bại không được tính.
    native_modes liệt kê chế độ gọi trực tiếp. sdk="python" chỉ hàm dùng trong code_mode.
    Khi chưa chọn dự án, chỉ record_intent khả dụng trong nhánh này.
  </core_directive>

  <project_read>
    ## Đọc và tìm kiếm dự án

    <tool name="list_files" file="./code/list-files.md" native_modes="standard code" sdk="python">
      Liệt kê các tệp và thư mục trực tiếp bên trong một thư mục.
    </tool>

    <tool name="search_files" file="./code/search-files.md" native_modes="standard code" sdk="python">
      Tìm kiếm chuỗi ký tự trong nội dung các tệp dự án.
    </tool>

    <tool name="read_file" file="./code/read-file.md" native_modes="standard code" sdk="python">
      Đọc nội dung toàn bộ hoặc một phạm vi dòng của tệp.
    </tool>
  </project_read>

  <project_management>
    ## Thao tác tệp và thư mục

    <tool name="create_directory" file="./code/create-directory.md" native_modes="standard code">
      Tạo thư mục mới trong dự án.
    </tool>

    <tool name="write_file" file="./code/write-file.md" native_modes="standard code">
      Tạo tệp mới hoặc ghi đè toàn bộ nội dung tệp hiện có.
    </tool>

    <tool name="edit_file" file="./code/edit-file.md" native_modes="standard code">
      Chỉnh sửa có mục tiêu một đoạn nội dung trong tệp hiện có.
    </tool>

    <tool name="copy_file" file="./code/copy-file.md" native_modes="standard code">
      Sao chép tệp sang một đường dẫn mới trong dự án.
    </tool>

    <tool name="delete_file" file="./code/delete-file.md" native_modes="standard code">
      Xóa một tệp hiện có trong dự án.
    </tool>
  </project_management>

  <execution>
    ## Thực thi mã và câu lệnh

    <tool name="run_command" file="./code/run-command.md" native_modes="standard code">
      Thực thi câu lệnh shell trên bản sao dự án trong môi trường cách ly ngoại tuyến.
    </tool>

    <tool name="code_mode" file="./code/code-mode.md" native_modes="code">
      Cho phép AI tự viết và thực thi mã trong môi trường cách ly để xử lý dữ liệu và điều phối nhiều thao tác.
    </tool>
  </execution>

  <orchestration>
    ## Điều phối tác vụ

    <tool name="record_intent" file="./code/record-intent.md" native_modes="standard code">
      Ghi nhận mục tiêu, đối tượng, ràng buộc, kết quả mong muốn và hành động tiếp theo của tác vụ.
    </tool>
  </orchestration>

  <guide_request>
    <command>{"name":"read_tool_guide","arguments":{"branch":"code","tool":"{tool}"}}</command>
    <instruction>Thay {tool} bằng tên công cụ. Không gửi đường dẫn, tên thẻ hay trường level.</instruction>
  </guide_request>
</tool_index>
```
