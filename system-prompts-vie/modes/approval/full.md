<approval_mode id="full">
  <environment_check>
    Nếu thiếu runtime_environment hoặc chưa rõ approval_mode hiện tại, gọi check_environment theo system-root.
    <call_format><command name="check_environment" arguments="{}"/></call_format>
    <response_format>
      <field name="status">succeeded khi lệnh hoàn tất; error khi lệnh lỗi.</field>
      <field name="environment">Thông tin phiên; approval_mode cho biết giá trị hiện tại.</field>
      <field name="loaded">Tình trạng bốn tài liệu mode, project, approval và analysis; mục lỗi có ok=false và code.</field>
    </response_format>
    Nếu approval_mode khác full, chỉ tiếp tục sau khi có tài liệu tương ứng với giá trị Apex xác nhận. Nếu tài liệu lỗi hoặc lệnh lỗi, xử lý theo run_commands trong system-root.
  </environment_check>
  <rules>
    Các thao tác đọc, liệt kê, tìm kiếm, tạo thư mục, ghi hoặc sửa, sao chép, xóa file và run_command được phép theo phạm vi phiên.
    code_mode được phép trong sandbox đọc bản chụp dự án, không ghi dự án. Công cụ ghi thực hiện thay đổi dự án theo quyền trên.
    Apex vẫn kiểm tra phạm vi, tham số và trạng thái phiên. Tôn trọng mọi kết quả từ chối.
  </rules>
</approval_mode>
