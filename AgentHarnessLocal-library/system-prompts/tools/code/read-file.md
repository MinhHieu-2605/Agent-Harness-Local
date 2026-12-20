# Apex Local — Đọc nội dung tệp (`read_file`)

```xml
<tool_guide name="read_file" level="3" branch="code">
  <purpose>
    Đọc nội dung toàn bộ hoặc một phạm vi dòng của tệp.
  </purpose>

  <usage_conditions>
    Đọc nội dung cần kiểm tra. Trước khi sửa, gọi trực tiếp read_file trong lượt hiện
    tại.
  </usage_conditions>

  <parameters>
    <parameter name="path" type="string" required="true">
      Đường dẫn tương đối của tệp trong dự án đã chọn.
    </parameter>
    <parameter name="offset" type="integer" required="false">
      Dòng bắt đầu, tính từ 1. Mặc định là 1.
    </parameter>
    <parameter name="limit" type="integer" required="false">
      Số dòng cần đọc, nguyên dương. Bỏ qua để đọc tới cuối trong giới hạn đầu ra.
    </parameter>
  </parameters>

  <call_format>
    Thay các biến bằng dữ liệu thực. Chỉ dùng dạng gọi phù hợp với chế độ hiện tại.
    <native modes="standard code">
      {
        "name": "read_file",
        "arguments": {
          "path": "{path}"
        }
      }
    </native>
    Chỉ thêm trường tùy chọn vào arguments khi cần. Giữ đúng kiểu dữ liệu đã khai báo.
    <code_mode language="python">
      <signature>read_file(path, start_line=1, end_line=None)</signature>
      Trong code_mode, hai mốc đều tính từ 1 và bao gồm dòng cuối. Tối đa 200 dòng,
      2.000 ký tự mỗi dòng, tệp tối đa 1 MiB.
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
    output chứa số dòng, dấu tab và nội dung. Kiểm tra thông báo tệp rỗng, vượt dòng
    cuối hoặc kết quả bị rút gọn.
    <code_mode language="python">
      Danh sách đối tượng gồm line và text. Đọc trong sandbox không thay thế lần gọi
      trực tiếp trước khi chỉnh sửa.
    </code_mode>
  </response_format>

  <constraints>
    Chỉ đọc trong dự án đã chọn. Bỏ qua vùng được bảo vệ. Đầu ra trực tiếp giới hạn 8
    KiB. Đọc tệp văn bản UTF-8. Không ghi đè toàn bộ tệp dựa trên một phần nội dung.
  </constraints>

  <error_handling>
    Các nhãn condition mô tả tình huống. Đối chiếu với phản hồi thực tế của Apex.
    <error condition="not_found">
      Kiểm tra đường dẫn và nội dung thư mục cha.
    </error>
    <error condition="access_denied">
      Dừng thao tác bị từ chối. Không đổi chế độ để vượt quyền.
    </error>
    <error condition="invalid_range">
      Dùng offset và limit dương. Điều chỉnh offset theo số dòng thực tế.
    </error>
    <error condition="partial_view">
      Đọc tiếp từ dòng chưa nhận đủ với limit nhỏ hơn.
    </error>
  </error_handling>

  <next_action>
    Nếu chưa đọc hướng dẫn của công cụ kế tiếp trong lượt này, lấy hướng dẫn qua danh mục tương ứng.
    <tool name="read_file" file="./read-file.md">
      Lấy phạm vi còn thiếu.
    </tool>
    <tool name="edit_file" file="./edit-file.md">
      Thay đúng đoạn đã đọc, bỏ tiền tố số dòng.
    </tool>
    <tool name="write_file" file="./write-file.md">
      Thay toàn bộ tệp khi đã đọc đủ và yêu cầu cho phép.
    </tool>
    <completion>
      Dùng nội dung đã đọc để đối chiếu yêu cầu.
    </completion>
  </next_action>
</tool_guide>
```
