<tool_guide name="code_mode" level="3" branch="code">
  <purpose>Chạy Python hoặc Java để đọc và xử lý bản chụp dự án.</purpose>
  <usage_conditions>Chỉ khả dụng ở Code Mode khi đã chọn dự án.</usage_conditions>
  <parameters>
    <parameter name="language" type="string" required="true">Chọn python hoặc java.</parameter>
    <parameter name="code" type="string" required="true">Mã nguồn thực thi không rỗng, không chứa NUL và không có hàng rào Markdown.</parameter>
  </parameters>
  <call_format><native modes="code">
      <command name="code_mode">
        <argument name="language" type="string" required="true"/>
        <argument name="code" type="string" required="true"/>
      </command>
      Gọi hàm với arguments gồm các giá trị theo parameters, sử dụng cơ chế công cụ của kết nối.
    </native> Python cung cấp list_files(path=".", limit=40), search_files(query, path=".", limit=12), read_file(path, start_line=1, end_line=None) và parallel(*calls) cho tối đa 16 hàm không tham số. Java dùng một file nguồn có public static void main(String[] args), đọc /workspace qua java.nio.file và in bằng System.out.println; cần JDK 17 trở lên.</call_format>
  <response_format>
    Các trường phụ thuộc kết quả thực tế; khi lỗi hoặc bị từ chối có thể không có output hay exitCode.
    <fields>
      <field name="status" type="string">Trạng thái thực thi.</field>
      <field name="output" type="string, khi có">Đầu ra của chương trình.</field>
      <field name="exitCode" type="integer hoặc null, khi có">Mã thoát tiến trình.</field>
      <field name="projectFilesChanged" type="boolean, khi có">false cho biết dự án thật không bị sửa.</field>
      <field name="fallbackMode" type="string, khi có">Mode Apex chuyển sang sau lỗi.</field>
      <field name="error" type="string, khi có">Thông tin lỗi.</field>
      <field name="guidance" type="string, khi có">Chỉ dẫn khi chương trình thành công nhưng output trống.</field>
    </fields>
  </response_format>
  <constraints>Sandbox ngoại tuyến và bản chụp chỉ đọc. Giới hạn mã 16 KiB, đầu ra 4 KiB và thời gian 12 giây. Web và thay đổi file thật dùng công cụ riêng theo quyền phiên.</constraints>
  <error_handling>Đọc lỗi; sửa lỗi cú pháp Python một lần nếu Apex cho phép. Nếu Apex chuyển mode, theo tài liệu mode và giữ kết quả đã xác nhận. Tôn trọng hủy và từ chối.</error_handling>
  <next_action>Kiểm tra output; nếu trống, thay cách thực hiện và in kết quả. Đọc trực tiếp file trước edit_file.</next_action>
</tool_guide>
