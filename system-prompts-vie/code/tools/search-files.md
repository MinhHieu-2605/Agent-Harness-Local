<tool_guide name="search_files" level="3" branch="code">
  <purpose>Tìm chuỗi nguyên văn trong file dự án.</purpose>
  <usage_conditions>Cần dự án đã chọn.</usage_conditions>
  <parameters>
    <parameter name="path" type="string" required="true">Thư mục tương đối, dùng . cho gốc.</parameter>
    <parameter name="query" type="string" required="true">Chuỗi tìm không rỗng, phân biệt chữ hoa thường.</parameter>
  </parameters>
  <call_format><native modes="standard code">
      <command name="search_files">
        <argument name="path" type="string" required="true"/>
        <argument name="query" type="string" required="true"/>
      </command>
      Gọi hàm với arguments gồm các giá trị theo parameters, sử dụng cơ chế công cụ của kết nối.
    </native> Python SDK: search_files(query, path=".", limit=12), path có thể là file hoặc thư mục.</call_format>
  <response_format>
    Các trường phụ thuộc kết quả thực tế; khi lỗi hoặc bị từ chối có thể không có output hay exitCode.
    <fields>
      <field name="status" type="string">Trạng thái thực tế, có thể là succeeded, error, blocked, denied hoặc not_run.</field>
      <field name="output" type="string">Đường dẫn, số dòng và văn bản khớp.</field>
      <field name="exitCode" type="integer hoặc null">Mã thoát; thường null với thao tác đọc.</field>
    </fields>
    <interpretation>path, line, text.</interpretation>
  </response_format>
  <constraints>Không hỗ trợ biểu thức chính quy. Native giới hạn số mục và kết quả, đầu ra tối đa 8 KiB.</constraints>
  <error_handling>Nếu truy vấn hoặc đường dẫn sai, điều chỉnh. Khi bị từ chối, dừng thao tác.</error_handling>
  <next_action>Đọc vùng liên quan và giới hạn kết luận theo phạm vi đã tìm.</next_action>
</tool_guide>
