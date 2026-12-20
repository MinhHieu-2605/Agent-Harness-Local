# Apex Local — Tạo thư mục (`create_directory`)

```xml
<tool_guide name="create_directory" level="3" branch="code">
  <purpose>
    Tạo thư mục mới trong dự án.
  </purpose>

  <usage_conditions>
    Dùng khi đường dẫn đích còn thiếu một thư mục. Kiểm tra thư mục cha trước.
  </usage_conditions>

  <parameters>
    <parameter name="path" type="string" required="true">
      Đường dẫn tương đối của thư mục mới.
    </parameter>
  </parameters>

  <call_format>
    Thay các biến bằng dữ liệu thực. Chỉ dùng dạng gọi phù hợp với chế độ hiện tại.
    <native modes="standard code">
      {
        "name": "create_directory",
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
    output xác nhận Folder created.
  </response_format>

  <constraints>
    Chỉ thao tác trong dự án đã chọn. Chờ phê duyệt khi Apex yêu cầu. Tạo từng cấp theo
    thứ tự từ cha đến con.
  </constraints>

  <error_handling>
    Các nhãn condition mô tả tình huống. Đối chiếu với phản hồi thực tế của Apex.
    <error condition="missing_parent">
      Tạo thư mục cha còn thiếu trước.
    </error>
    <error condition="already_exists">
      Kiểm tra mục hiện có là thư mục hay tệp trước khi tiếp tục.
    </error>
    <error condition="access_denied">
      Dừng thao tác bị từ chối. Không đổi chế độ để vượt quyền.
    </error>
  </error_handling>

  <next_action>
    Nếu chưa đọc hướng dẫn của công cụ kế tiếp trong lượt này, lấy hướng dẫn qua danh mục tương ứng.
    <tool name="create_directory" file="./create-directory.md">
      Tạo cấp con nếu còn thiếu.
    </tool>
    <tool name="write_file" file="./write-file.md">
      Tạo tệp trong thư mục đã sẵn sàng.
    </tool>
    <completion>
      Chỉ xác nhận thư mục đã tạo sau khi Apex báo thành công.
    </completion>
  </next_action>
</tool_guide>
```
