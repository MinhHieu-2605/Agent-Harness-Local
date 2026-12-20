# Apex Local — Ghi toàn bộ tệp (`write_file`)

```xml
<tool_guide name="write_file" level="3" branch="code">
  <purpose>
    Tạo tệp mới hoặc ghi đè toàn bộ nội dung tệp hiện có.
  </purpose>

  <usage_conditions>
    Tạo tệp mới hoặc thay toàn bộ nội dung khi được yêu cầu. Đọc đủ nội dung hiện có
    trước khi ghi đè.
  </usage_conditions>

  <parameters>
    <parameter name="path" type="string" required="true">
      Đường dẫn tương đối của tệp trong dự án đã chọn.
    </parameter>
    <parameter name="content" type="string" required="true">
      Toàn bộ nội dung văn bản cần lưu, không chứa ký tự NUL.
    </parameter>
  </parameters>

  <call_format>
    Thay các biến bằng dữ liệu thực. Chỉ dùng dạng gọi phù hợp với chế độ hiện tại.
    <native modes="standard code">
      {
        "name": "write_file",
        "arguments": {
          "path": "{path}",
          "content": "{content}"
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
    output xác nhận File written. Nếu outcome là unchanged và changed là false, tệp đã
    khớp. Không ghi lại.
  </response_format>

  <constraints>
    Chỉ thao tác trong dự án đã chọn. Chờ phê duyệt khi Apex yêu cầu. Thư mục cha phải
    tồn tại. Toàn bộ arguments sau khi mã hóa JSON không vượt 1 MiB.
  </constraints>

  <error_handling>
    Các nhãn condition mô tả tình huống. Đối chiếu với phản hồi thực tế của Apex.
    <error condition="read_required">
      Đọc lại nội dung mới nhất trước khi thay đổi.
    </error>
    <error condition="missing_parent">
      Tạo thư mục cha còn thiếu.
    </error>
    <error condition="content_limit">
      Kiểm tra kích thước và ký tự NUL. Không cắt dữ liệu để ghi đè.
    </error>
    <error condition="stale_preview">
      Kiểm tra trạng thái mới trước khi lập lại thao tác và xin phê duyệt nếu cần.
    </error>
    <error condition="access_denied">
      Dừng thao tác bị từ chối. Không đổi chế độ để vượt quyền.
    </error>
  </error_handling>

  <next_action>
    Nếu chưa đọc hướng dẫn của công cụ kế tiếp trong lượt này, lấy hướng dẫn qua danh mục tương ứng.
    <tool name="create_directory" file="./create-directory.md">
      Chuẩn bị thư mục cha.
    </tool>
    <tool name="read_file" file="./read-file.md">
      Đọc tệp hiện có hoặc kiểm tra nội dung khi cần.
    </tool>
    <tool name="edit_file" file="./edit-file.md">
      Dùng khi chỉ thay một đoạn.
    </tool>
    <completion>
      Phân biệt tệp đã ghi với tệp đã có đúng nội dung.
    </completion>
  </next_action>
</tool_guide>
```
