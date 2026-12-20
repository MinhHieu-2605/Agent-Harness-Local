# Apex Local — Sao chép tệp (`copy_file`)

```xml
<tool_guide name="copy_file" level="3" branch="code">
  <purpose>
    Sao chép tệp sang một đường dẫn mới trong dự án.
  </purpose>

  <usage_conditions>
    Nhân bản tệp thường trong cùng dự án mà không cần truyền lại nội dung.
  </usage_conditions>

  <parameters>
    <parameter name="source" type="string" required="true">
      Đường dẫn tương đối của tệp nguồn.
    </parameter>
    <parameter name="destination" type="string" required="true">
      Đường dẫn tương đối gồm tên tệp đích mới.
    </parameter>
  </parameters>

  <call_format>
    Thay các biến bằng dữ liệu thực. Chỉ dùng dạng gọi phù hợp với chế độ hiện tại.
    <native modes="standard code">
      {
        "name": "copy_file",
        "arguments": {
          "source": "{source}",
          "destination": "{destination}"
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
    output là chuỗi JSON chứa destination và bytesCopied. Đọc hai trường này để kiểm tra
    đích và số byte đã chép.
  </response_format>

  <constraints>
    Chỉ thao tác trong dự án đã chọn. Chờ phê duyệt khi Apex yêu cầu.
    Đích phải chưa tồn tại và có thư mục cha.
  </constraints>

  <error_handling>
    Các nhãn condition mô tả tình huống. Đối chiếu với phản hồi thực tế của Apex.
    <error condition="destination_exists">
      Giữ nguyên tệp đích. Xác định lại tên đích theo yêu cầu.
    </error>
    <error condition="missing_parent">
      Kiểm tra thư mục chứa tệp đích.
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
    <tool name="list_files" file="./list-files.md">
      Kiểm tra tên nguồn và đích.
    </tool>
    <tool name="create_directory" file="./create-directory.md">
      Tạo thư mục cha khi cần.
    </tool>
    <completion>
      Đối chiếu đường dẫn đích với yêu cầu.
    </completion>
  </next_action>
</tool_guide>
```
