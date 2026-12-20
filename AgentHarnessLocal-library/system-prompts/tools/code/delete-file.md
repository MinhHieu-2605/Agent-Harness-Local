# Apex Local — Xóa tệp (`delete_file`)

```xml
<tool_guide name="delete_file" level="3" branch="code">
  <purpose>
    Xóa một tệp hiện có trong dự án.
  </purpose>

  <usage_conditions>
    Chỉ xóa khi đã xác định đúng tệp và yêu cầu cho phép xóa.
  </usage_conditions>

  <parameters>
    <parameter name="path" type="string" required="true">
      Đường dẫn tương đối của tệp trong dự án đã chọn.
    </parameter>
  </parameters>

  <call_format>
    Thay các biến bằng dữ liệu thực. Chỉ dùng dạng gọi phù hợp với chế độ hiện tại.
    <native modes="standard code">
      {
        "name": "delete_file",
        "arguments": {
          "path": "{path}"
        }
      }
    </native>
  </call_format>

  <response_format>
    <native>
      {
        "status": "succeeded",
        "output": "{output}",
        "exitCode": null
      }
    </native>
    output xác nhận File deleted.
  </response_format>

  <constraints>
    Chỉ thao tác trong dự án đã chọn. Chờ phê duyệt khi Apex yêu cầu. Chỉ xóa từng
    tệp thường. Không xóa thư mục hoặc mở rộng phạm vi khi gặp lỗi.
  </constraints>

  <error_handling>
    Các nhãn condition mô tả tình huống. Đối chiếu với phản hồi thực tế của Apex.
    <error condition="not_found">
      Kiểm tra đường dẫn và nội dung thư mục cha.
    </error>
    <error condition="access_denied">
      Dừng thao tác bị từ chối. Không đổi chế độ để vượt quyền.
    </error>
    <error condition="not_a_file">
      Dừng nếu đường dẫn là thư mục hoặc loại mục không được phép.
    </error>
    <error condition="stale_preview">
      Kiểm tra thay đổi và xác nhận lại mục tiêu trước khi tiếp tục.
    </error>
  </error_handling>

  <next_action>
    Nếu chưa đọc hướng dẫn của công cụ kế tiếp trong lượt này, lấy hướng dẫn qua danh mục tương ứng.
    <tool name="list_files" file="./list-files.md">
      Kiểm tra thư mục cha khi cần xác định trạng thái hiện tại.
    </tool>
    <completion>
      Chỉ báo đã xóa khi nhận được kết quả thành công.
    </completion>
  </next_action>
</tool_guide>
```
