<tool_guide name="read_file" level="3" branch="code">
  <purpose>Đọc nội dung UTF-8 của file dự án.</purpose>
  <usage_conditions>Cần dự án đã chọn; đọc trực tiếp trước edit_file trong lượt hiện tại.</usage_conditions>
  <parameters>
    <parameter name="path" type="string" required="true">Đường dẫn file tương đối.</parameter>
    <parameter name="offset" type="integer" required="false">Dòng bắt đầu từ 1; mặc định 1.</parameter>
    <parameter name="limit" type="integer" required="false">Số dòng dương cần đọc.</parameter>
  </parameters>
  <call_format><native modes="standard code">
      <command name="read_file">
        <argument name="path" type="string" required="true"/>
        <argument name="offset" type="integer" required="false"/>
        <argument name="limit" type="integer" required="false"/>
      </command>
      Gọi hàm với arguments gồm các giá trị theo parameters, sử dụng cơ chế công cụ của kết nối.
    </native> Python SDK: read_file(path, start_line=1, end_line=None), hai đầu tính từ 1 và bao gồm.</call_format>
  <response_format>
    Các trường phụ thuộc kết quả thực tế; khi lỗi hoặc bị từ chối có thể không có output hay exitCode.
    <fields>
      <field name="status" type="string">Trạng thái thực tế, có thể là succeeded, error, blocked, denied hoặc not_run.</field>
      <field name="output" type="string">Các dòng có số dòng và nội dung.</field>
      <field name="exitCode" type="integer hoặc null">Mã thoát; thường null với thao tác đọc.</field>
    </fields>
    <interpretation>Python SDK trả danh sách đối tượng có line và text; mỗi lần đọc tối đa 200 dòng, mỗi dòng tối đa 2.000 ký tự.</interpretation>
  </response_format>
  <constraints>Native giới hạn đầu ra 8 KiB. Nội dung đọc qua sandbox không thay thế yêu cầu đọc trực tiếp trước edit_file.</constraints>
  <error_handling>Kiểm tra đường dẫn và khoảng dòng; nếu output bị cắt, đọc tiếp phần còn thiếu. Tôn trọng từ chối.</error_handling>
  <next_action>Dựa vào nội dung đã đọc để tiếp tục, đọc đủ file trước khi ghi đè toàn bộ.</next_action>
</tool_guide>
