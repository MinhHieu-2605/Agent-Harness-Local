# Apex Local — Chỉnh sửa một đoạn văn bản (`edit_file`)

```xml
<tool_guide name="edit_file" level="3" branch="code">
  <purpose>
    Chỉnh sửa có mục tiêu một đoạn nội dung trong tệp hiện có.
  </purpose>

  <usage_conditions>
    Gọi trực tiếp read_file trên cùng tệp trong lượt này. Dùng đoạn văn bản mới nhất để
    xác định vị trí thay.
  </usage_conditions>

  <parameters>
    <parameter name="path" type="string" required="true">
      Đường dẫn tương đối của tệp trong dự án đã chọn.
    </parameter>
    <parameter name="old_string" type="string" required="true">
      Đoạn gốc khác rỗng, giữ nguyên khoảng trắng, bỏ số dòng do công cụ hiển thị.
    </parameter>
    <parameter name="new_string" type="string" required="true">
      Nội dung thay thế. Chuỗi rỗng xóa đoạn đã khớp.
    </parameter>
    <parameter name="replace_all" type="boolean" required="false">
      Mặc định false. Chỉ đặt true khi cần thay mọi lần xuất hiện.
    </parameter>
  </parameters>

  <call_format>
    Thay các biến bằng dữ liệu thực. Chỉ dùng dạng gọi phù hợp với chế độ hiện tại.
    <native modes="standard code">
      {
        "name": "edit_file",
        "arguments": {
          "path": "{path}",
          "old_string": "{old_string}",
          "new_string": "{new_string}"
        }
      }
    </native>
    Chỉ thêm trường tùy chọn vào arguments khi cần. Giữ đúng kiểu dữ liệu đã khai báo.
  </call_format>

  <response_format>
    <native>
      {
        "status": "succeeded",
        "changed": true,
        "verified": true,
        "path": "{path}",
        "output": "File edited and verified."
      }
    </native>
    Khi có thay đổi, kiểm tra verified và changed. Nếu outcome là unchanged, nội dung đã
    khớp và không cần sửa lại.
  </response_format>

  <constraints>
    Chỉ thao tác trong dự án đã chọn. Chờ phê duyệt khi Apex yêu cầu. Không dùng ký tự
    NUL. Kích thước tệp sau khi sửa tối đa 1 MiB.
  </constraints>

  <error_handling>
    Các nhãn condition mô tả tình huống. Đối chiếu với phản hồi thực tế của Apex.
    <error condition="edit_text_not_found">
      Đọc lại vùng do nextTool gợi ý rồi chọn đoạn gốc mới. Không gửi lại đoạn đã bị từ
      chối.
    </error>
    <error condition="ambiguous_match">
      Thêm ngữ cảnh để xác định duy nhất một vị trí.
    </error>
    <error condition="verification_failed">
      Đọc lại tệp trước khi quyết định có cần sửa thêm hay không.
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
    <tool name="read_file" file="./read-file.md">
      Đọc lại trước lần sửa tiếp theo hoặc khi kết quả chưa rõ.
    </tool>
    <completion>
      Xác nhận thay đổi đã được kiểm tra hoặc báo rõ bước chưa xác minh.
    </completion>
  </next_action>
</tool_guide>
```
