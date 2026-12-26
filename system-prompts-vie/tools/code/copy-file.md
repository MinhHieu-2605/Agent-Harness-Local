<tool_guide name="copy_file" level="3" branch="code">
  <purpose>Sao chép file tới đường dẫn mới trong cùng dự án.</purpose>
  <usage_conditions>Cần dự án; chờ phê duyệt khi cần.</usage_conditions>
  <parameters>
    <parameter name="source" type="string" required="true">Đường dẫn file nguồn tương đối.</parameter>
    <parameter name="destination" type="string" required="true">Đường dẫn đích tương đối gồm tên file.</parameter>
  </parameters>
  <call_format><native modes="standard code">
      <command name="copy_file">
        <argument name="source" type="string" required="true"/>
        <argument name="destination" type="string" required="true"/>
      </command>
      Gọi hàm với arguments gồm các giá trị theo parameters, sử dụng cơ chế công cụ của kết nối.
    </native></call_format>
  <response_format>
    Các trường phụ thuộc kết quả thực tế; khi lỗi hoặc bị từ chối có thể không có output hay exitCode.
    <fields>
      <field name="status" type="string">Trạng thái thực tế, có thể là succeeded, error, blocked, denied hoặc not_run.</field>
      <field name="output" type="string">Chuỗi JSON có destination và bytesCopied.</field>
      <field name="error" type="string, khi có">Thông tin lỗi.</field>
    </fields>
  </response_format>
  <constraints>File đích phải chưa tồn tại và thư mục cha phải có sẵn. Không gửi nội dung file trong tham số.</constraints>
  <error_handling>Nếu đích đã tồn tại hoặc thiếu thư mục cha, kiểm tra lại. Nếu bị từ chối, dừng thao tác.</error_handling>
  <next_action>Đối chiếu destination và số byte đã sao chép.</next_action>
</tool_guide>
