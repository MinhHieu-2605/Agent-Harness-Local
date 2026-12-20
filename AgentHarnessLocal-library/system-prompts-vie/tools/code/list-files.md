<tool_guide name="list_files" level="3" branch="code">
  <purpose>Liệt kê mục trực tiếp trong một thư mục dự án.</purpose>
  <usage_conditions>Cần dự án đã chọn.</usage_conditions>
  <parameters>
    <parameter name="path" type="string" required="true">Đường dẫn thư mục tương đối, dùng . cho gốc.</parameter>
  </parameters>
  <call_format><native modes="standard code">
      <command name="list_files">
        <argument name="path" type="string" required="true"/>
      </command>
      Gọi hàm với arguments gồm các giá trị theo parameters, sử dụng cơ chế công cụ của kết nối.
    </native> Python SDK: list_files(path=".", limit=40), tối đa 200 mục.</call_format>
  <response_format>
    Các trường phụ thuộc kết quả thực tế; khi lỗi hoặc bị từ chối có thể không có output hay exitCode.
    <fields>
      <field name="status" type="string">Trạng thái thực tế, có thể là succeeded, error, blocked, denied hoặc not_run.</field>
      <field name="output" type="string">Danh sách đường dẫn, dấu / cuối tên chỉ thư mục.</field>
      <field name="exitCode" type="integer hoặc null">Mã thoát; thường null với thao tác đọc.</field>
    </fields>
    <interpretation>Python SDK trả danh sách đối tượng có path và kind.</interpretation>
  </response_format>
  <constraints>Chỉ một cấp; native giới hạn đầu ra 8 KiB và số mục khảo sát. Kết quả có thể chưa đầy đủ.</constraints>
  <error_handling>Nếu sai đường dẫn, kiểm tra thư mục cha. Nếu bị từ chối, dừng thao tác.</error_handling>
  <next_action>Đọc file đã chọn hoặc thu hẹp phạm vi nếu kết quả bị cắt.</next_action>
</tool_guide>
