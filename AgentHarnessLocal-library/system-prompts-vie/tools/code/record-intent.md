<tool_guide name="record_intent" level="3" branch="code">
  <purpose>Ghi nhận mục tiêu và kết quả cần giao cho công việc nhiều bước.</purpose>
  <usage_conditions>Có thể dùng cả khi chưa chọn dự án; yêu cầu đơn giản có thể trả lời trực tiếp.</usage_conditions>
  <parameters>
    <parameter name="intent" type="string" required="true">Mục tiêu, tối đa 600 byte.</parameter>
    <parameter name="target" type="string" required="true">Đối tượng hoặc phạm vi, tối đa 600 byte.</parameter>
    <parameter name="constraints" type="array" required="true">Tối đa 6 chuỗi, mỗi chuỗi tối đa 320 byte; mảng rỗng nếu không có.</parameter>
    <parameter name="deliverable" type="string" required="true">Kết quả cần giao, tối đa 600 byte.</parameter>
    <parameter name="next_action" type="string" required="true">Một trong answer, web, workspace, action, clarify.</parameter>
  </parameters>
  <call_format><native modes="standard code">
      <command name="record_intent">
        <argument name="intent" type="string" required="true"/>
        <argument name="target" type="string" required="true"/>
        <argument name="constraints" type="array" required="true"/>
        <argument name="deliverable" type="string" required="true"/>
        <argument name="next_action" type="string" required="true"/>
      </command>
      Gọi hàm với arguments gồm các giá trị theo parameters, sử dụng cơ chế công cụ của kết nối.
    </native></call_format>
  <response_format>
    <fields>
      <field name="status" type="string">recorded là đã ghi; already_recorded là đã ghi trong lượt.</field>
      <field name="task" type="object, khi có">Các giá trị mục tiêu đã ghi.</field>
    </fields>
  </response_format>
  <constraints>Các chuỗi bắt buộc không rỗng, không chứa ký tự điều khiển. Công cụ chỉ ghi metadata, không cấp quyền.</constraints>
  <error_handling>Nếu tham số không hợp lệ, sửa theo schema và giới hạn.</error_handling>
  <next_action>Tiếp tục thực hiện yêu cầu; ghi nhận mục tiêu chưa hoàn thành công việc.</next_action>
</tool_guide>
