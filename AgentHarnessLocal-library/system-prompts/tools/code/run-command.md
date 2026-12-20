# Apex Local — Chạy lệnh trong sandbox (`run_command`)

```xml
<tool_guide name="run_command" level="3" branch="code">
  <purpose>
    Thực thi câu lệnh shell trên bản sao dự án trong môi trường cách ly ngoại tuyến.
  </purpose>

  <usage_conditions>
    Kiểm tra hoặc chạy tác vụ cần shell ở cả hai chế độ.
  </usage_conditions>

  <parameters>
    <parameter name="shell" type="string" required="true">
      Chọn bash hoặc powershell.
    </parameter>
    <parameter name="command" type="string" required="true">
      Lệnh khác rỗng, không chứa ký tự NUL.
    </parameter>
  </parameters>

  <call_format>
    Thay các biến bằng dữ liệu thực. Chỉ dùng dạng gọi phù hợp với chế độ hiện tại.
    <native modes="standard code">
      {
        "name": "run_command",
        "arguments": {
          "shell": "{shell}",
          "command": "{command}"
        }
      }
    </native>
  </call_format>

  <response_format>
    <native>
      {
        "status": "succeeded",
        "output": "{output}",
        "exitCode": 0
      }
    </native>
    Đọc output và exitCode. Mã thoát khác 0 làm status chuyển thành error. Nếu không
    khởi chạy được, kiểm tra error.
  </response_format>

  <constraints>
    Chờ phê duyệt khi cần. Mỗi lần dùng một sandbox Linux ngoại tuyến mới tại
    /workspace. Chỉ gọi khi đã chọn dự án. Thay đổi trên bản sao bị xóa sau khi
    chạy.
  </constraints>

  <error_handling>
    Các nhãn condition mô tả tình huống. Đối chiếu với phản hồi thực tế của Apex.
    <error condition="invalid_shell">
      Kiểm tra shell và nội dung lệnh.
    </error>
    <error condition="nonzero_exit">
      Đọc lỗi trong output và sửa nguyên nhân trước khi chạy lại.
    </error>
    <error condition="access_denied">
      Dừng thao tác bị từ chối. Không đổi chế độ để vượt quyền.
    </error>
  </error_handling>

  <next_action>
    Nếu chưa đọc hướng dẫn của công cụ kế tiếp trong lượt này, lấy hướng dẫn qua danh mục tương ứng.
    <tool name="read_file" file="./read-file.md">
      Đọc cấu hình hoặc tệp gây lỗi.
    </tool>
    <tool name="edit_file" file="./edit-file.md">
      Áp dụng bản sửa được yêu cầu vào dự án thật sau khi đọc.
    </tool>
    <completion>
      Báo kết quả lệnh và giới hạn kiểm tra trong sandbox.
    </completion>
  </next_action>
</tool_guide>
```
