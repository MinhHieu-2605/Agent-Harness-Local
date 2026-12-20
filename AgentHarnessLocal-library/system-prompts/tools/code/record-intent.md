# Apex Local — Ghi nhận mục tiêu tác vụ (`record_intent`)

```xml
<tool_guide name="record_intent" level="3" branch="code">
  <purpose>
    Ghi nhận mục tiêu, đối tượng, ràng buộc, kết quả mong muốn và hành động tiếp theo
    của tác vụ.
  </purpose>

  <usage_conditions>
    Khi cần ghi nhận mục tiêu của tác vụ phức tạp, gọi một lần trước hành động đầu tiên.
    Bỏ qua với yêu cầu đơn giản.
  </usage_conditions>

  <parameters>
    <parameter name="intent" type="string" required="true">
      Mục tiêu ngắn gọn bằng ngôn ngữ người dùng.
    </parameter>
    <parameter name="target" type="string" required="true">
      Đối tượng hoặc phạm vi xử lý.
    </parameter>
    <parameter name="constraints" type="array" required="true">
      Mảng tối đa 6 chuỗi, mỗi chuỗi tối đa 320 byte. Dùng [] nếu không có ràng buộc.
    </parameter>
    <parameter name="deliverable" type="string" required="true">
      Kết quả người dùng muốn nhận.
    </parameter>
    <parameter name="next_action" type="string" required="true">
      Chọn answer (trả lời), web (tra cứu), workspace (khảo sát dự án), action (thao
      tác) hoặc clarify (làm rõ).
    </parameter>
  </parameters>

  <call_format>
    Thay các biến bằng dữ liệu thực. Chỉ dùng dạng gọi phù hợp với chế độ hiện tại.
    <native modes="standard code">
      {
        "name": "record_intent",
        "arguments": {
          "intent": "{intent}",
          "target": "{target}",
          "constraints": [
            "{constraint}"
          ],
          "deliverable": "{deliverable}",
          "next_action": "{next_action}"
        }
      }
    </native>
  </call_format>

  <response_format>
    <native>
      {
        "status": "recorded",
        "task": {
          "intent": "{intent}",
          "target": "{target}",
          "constraints": [
            "{constraint}"
          ],
          "deliverable": "{deliverable}",
          "next_action": "{next_action}"
        },
        "guidance": "{guidance}"
      }
    </native>
    task chứa các trường đã ghi nhận. Nếu status là already_recorded, tiếp tục công việc
    mà không gọi lại.
  </response_format>

  <constraints>
    intent, target và deliverable có độ dài tối đa 600 byte mỗi trường. Chuỗi mô tả và
    từng ràng buộc phải khác rỗng, không có ký tự điều khiển. Ghi nhận mục tiêu không
    cấp quyền thực thi.
  </constraints>

  <error_handling>
    Các nhãn condition mô tả tình huống. Đối chiếu với phản hồi thực tế của Apex.
    <error condition="invalid_arguments">
      Kiểm tra đủ năm trường, độ dài, kiểu mảng và giá trị next_action.
    </error>
  </error_handling>

  <next_action>
    Nếu chưa đọc hướng dẫn của công cụ kế tiếp trong lượt này, lấy hướng dẫn qua danh mục tương ứng.
    <tool name="web_search" file="../web/web-search.md">
      Tìm nguồn khi cần thông tin công khai.
    </tool>
    <tool name="web_fetch" file="../web/web-fetch.md">
      Đọc URL công khai đã có.
    </tool>
    <tool name="list_files" file="./list-files.md">
      Khảo sát cấu trúc dự án khi cần.
    </tool>
    <completion>
      Tiếp tục hành động đã chọn. Việc ghi nhận mục tiêu chưa hoàn thành tác vụ.
    </completion>
  </next_action>
</tool_guide>
```
