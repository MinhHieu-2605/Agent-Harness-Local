# Apex Local — Tìm chuỗi trong dự án (`search_files`)

```xml
<tool_guide name="search_files" level="3" branch="code">
  <purpose>
    Tìm kiếm chuỗi ký tự trong nội dung các tệp dự án.
  </purpose>

  <usage_conditions>
    Xác định tệp và dòng chứa chuỗi cần tìm trước khi đọc chi tiết.
  </usage_conditions>

  <parameters>
    <parameter name="path" type="string" required="true">
      Đường dẫn thư mục tương đối từ gốc dự án. Dùng dấu "." cho thư mục gốc.
    </parameter>
    <parameter name="query" type="string" required="true">
      Chuỗi nguyên văn khác rỗng, phân biệt chữ hoa và chữ thường.
    </parameter>
  </parameters>

  <call_format>
    Thay các biến bằng dữ liệu thực. Chỉ dùng dạng gọi phù hợp với chế độ hiện tại.
    <native modes="standard code">
      {
        "name": "search_files",
        "arguments": {
          "path": "{path}",
          "query": "{query}"
        }
      }
    </native>
    <code_mode language="python">
      <signature>search_files(query, path=".", limit=12)</signature>
      Trong code_mode, path có thể là tệp hoặc thư mục. Tối đa 200 kết quả, 2.000 tệp,
      16 MiB dữ liệu và 1 MiB mỗi tệp.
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
    Mỗi dòng trong output gồm đường dẫn, số dòng tính từ 1 và nội dung, phân cách bằng
    dấu hai chấm.
    <code_mode language="python">
      Danh sách đối tượng gồm path, line và text. Mỗi đoạn text tối đa 2.000 ký tự.
    </code_mode>
  </response_format>

  <constraints>
    Chỉ đọc trong dự án đã chọn. Bỏ qua vùng được bảo vệ. Đầu ra trực tiếp giới hạn 8
    KiB. Duyệt cả thư mục con, tối đa 2.000 mục và 200 dòng khớp. Không dùng biểu thức
    chính quy.
  </constraints>

  <error_handling>
    Các nhãn condition mô tả tình huống. Đối chiếu với phản hồi thực tế của Apex.
    <error condition="not_found">
      Kiểm tra đường dẫn và nội dung thư mục cha.
    </error>
    <error condition="access_denied">
      Dừng thao tác bị từ chối. Không đổi chế độ để vượt quyền.
    </error>
    <error condition="invalid_query">
      Kiểm tra query và loại bỏ chuỗi rỗng.
    </error>
    <error condition="partial_results">
      Thu hẹp thư mục hoặc chọn chuỗi cụ thể hơn.
    </error>
  </error_handling>

  <next_action>
    Nếu chưa đọc hướng dẫn của công cụ kế tiếp trong lượt này, lấy hướng dẫn qua danh mục tương ứng.
    <tool name="read_file" file="./read-file.md">
      Đọc các dòng trước và sau vị trí khớp.
    </tool>
    <tool name="list_files" file="./list-files.md">
      Kiểm tra phạm vi nếu không thấy kết quả.
    </tool>
    <completion>
      Chỉ kết luận trong phạm vi đã khảo sát.
    </completion>
  </next_action>
</tool_guide>
```
