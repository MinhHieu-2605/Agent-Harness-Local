# Apex Local — Liệt kê tệp và thư mục (`list_files`)

```xml
<tool_guide name="list_files" level="3" branch="code">
  <purpose>
    Liệt kê các tệp và thư mục trực tiếp bên trong một thư mục.
  </purpose>

  <usage_conditions>
    Khảo sát một thư mục để chọn nơi tìm kiếm, đọc tệp hoặc kiểm tra đường dẫn.
  </usage_conditions>

  <parameters>
    <parameter name="path" type="string" required="true">
      Đường dẫn thư mục tương đối từ gốc dự án. Dùng dấu "." cho thư mục gốc.
    </parameter>
  </parameters>

  <call_format>
    Thay các biến bằng dữ liệu thực. Chỉ dùng dạng gọi phù hợp với chế độ hiện tại.
    <native modes="standard code">
      {
        "name": "list_files",
        "arguments": {
          "path": "{path}"
        }
      }
    </native>
    <code_mode language="python">
      <signature>list_files(path=".", limit=40)</signature>
      Gọi bên trong code_mode. limit là số nguyên dương, tối đa 200 mục.
    </code_mode>
  </call_format>

  <response_format>
    <native>
      {
        "status": "succeeded",
        "output": "{output}",
        "exitCode": null
      }
    </native>
    Mỗi dòng trong output là một đường dẫn tương đối. Dấu / cuối dòng chỉ thư mục.
    <code_mode language="python">
      Danh sách đối tượng gồm path và kind (file hoặc directory), xếp theo tên.
    </code_mode>
  </response_format>

  <constraints>
    Chỉ đọc trong dự án đã chọn. Bỏ qua vùng được bảo vệ. Đầu ra trực tiếp giới hạn 8
    KiB. Mỗi lần chỉ xét một cấp, tối đa 2.000 mục trước khi lọc. Kết quả có thể thiếu
    mục.
  </constraints>

  <error_handling>
    Các nhãn condition mô tả tình huống. Đối chiếu với phản hồi thực tế của Apex.
    <error condition="not_found">
      Kiểm tra đường dẫn và nội dung thư mục cha.
    </error>
    <error condition="access_denied">
      Dừng thao tác bị từ chối. Không đổi chế độ để vượt quyền.
    </error>
    <error condition="not_a_directory">
      Nếu đường dẫn chỉ tới tệp, dùng read_file để đọc.
    </error>
    <error condition="output_truncated">
      Chọn thư mục hẹp hơn hoặc tìm theo nội dung.
    </error>
  </error_handling>

  <next_action>
    Nếu chưa đọc hướng dẫn của công cụ kế tiếp trong lượt này, lấy hướng dẫn qua danh mục tương ứng.
    <tool name="list_files" file="./list-files.md">
      Khảo sát một thư mục con chưa đọc.
    </tool>
    <tool name="read_file" file="./read-file.md">
      Đọc tệp đã chọn.
    </tool>
    <tool name="search_files" file="./search-files.md">
      Tìm chuỗi trong phạm vi vừa xác định.
    </tool>
    <completion>
      Dừng khi đã xác định đủ cấu trúc cần thiết.
    </completion>
  </next_action>
</tool_guide>
```
