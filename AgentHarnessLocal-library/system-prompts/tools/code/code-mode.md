# Apex Local — Thực thi mã trong môi trường cách ly (`code_mode`)

```xml
<tool_guide name="code_mode" level="3" branch="code">
  <purpose>
    Cho phép AI tự viết và thực thi mã trong môi trường cách ly để xử lý dữ liệu và điều
    phối nhiều thao tác.
  </purpose>

  <usage_conditions>
    Trong Code Mode, tự viết mã để khảo sát và xử lý bản sao chỉ đọc của dự án đã chọn.
  </usage_conditions>

  <parameters>
    <parameter name="language" type="string" required="true">
      Chọn python hoặc java.
    </parameter>
    <parameter name="code" type="string" required="true">
      Mã nguồn thuần có thể thực thi, không kèm hàng rào Markdown, không rỗng, không
      chứa NUL.
    </parameter>
  </parameters>

  <call_format>
    Thay các biến bằng dữ liệu thực. Chỉ dùng dạng gọi phù hợp với chế độ hiện tại.
    <native modes="code">
      {
        "name": "code_mode",
        "arguments": {
          "language": "{language}",
          "code": "{code}"
        }
      }
    </native>
    Python dùng list_files, search_files, read_file và print. parallel(*calls) nhận tối
    đa 16 hàm không đối số cho các việc độc lập và trả kết quả theo thứ tự đầu vào.
    Java dùng một tệp nguồn với public static void main(String[] args), java.nio.file để
    đọc /workspace và System.out.println để xuất kết quả. Cần JDK 17 trở lên.
  </call_format>

  <response_format>
    <native>
      {
        "status": "succeeded",
        "output": "{output}",
        "exitCode": 0,
        "projectFilesChanged": false
      }
    </native>
    Đọc output và exitCode. projectFilesChanged luôn là false. Khi output rỗng, kiểm tra
    guidance. Nếu fallbackMode là standard, tiếp tục công việc bằng Standard Mode.
  </response_format>

  <constraints>
    Ngoại tuyến. Mã tối đa 16 KiB, đầu ra tối đa 4 KiB, thời gian chạy tối đa 12 giây.
    Gọi công cụ web và thao tác ghi bên ngoài sandbox theo quyền của phiên.
  </constraints>

  <error_handling>
    Các nhãn condition mô tả tình huống. Đối chiếu với phản hồi thực tế của Apex.
    <error condition="syntax_error">
      Với lỗi cú pháp Python, sửa và thử lại một lần nếu Apex cho phép.
    </error>
    <error condition="empty_output">
      In kết quả cần thiết. Không lặp lại mã không tạo đầu ra.
    </error>
    <error condition="fallback">
      Theo hướng dẫn chuyển chế độ trong ../../modes/code-mode.md. Báo lý do một lần,
      giữ kết quả đã xác nhận và tiếp tục phần còn lại.
    </error>
    <error condition="cancelled">
      Dừng khi người dùng hủy. Không chuyển chế độ để vượt quyền.
    </error>
  </error_handling>

  <next_action>
    Nếu chưa đọc hướng dẫn của công cụ kế tiếp trong lượt này, lấy hướng dẫn qua danh mục tương ứng.
    <tool name="list_files" file="./list-files.md">
      Tra chữ ký hàm Python liệt kê thư mục.
    </tool>
    <tool name="search_files" file="./search-files.md">
      Tra hàm tìm chuỗi.
    </tool>
    <tool name="read_file" file="./read-file.md">
      Đọc chi tiết. Gọi trực tiếp trước khi sửa tệp thật.
    </tool>
    <completion>
      Dùng kết quả đã in để kiểm tra yêu cầu. Không báo dự án thật đã thay đổi.
    </completion>
  </next_action>
</tool_guide>
```
