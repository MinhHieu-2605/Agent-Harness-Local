<routing_contract>

  <runtime_environment source="apex">
    <field name="mode" values="standard code">Cách chạy công cụ.</field>
    <field name="approval_mode" values="ask assisted full">ask: Yêu cầu phê duyệt. assisted: Phê duyệt giúp tôi. full: Toàn quyền truy cập.</field>
    <field name="project_selected" values="true false">true: đang trong dự án. false: chat thường.</field>
    <field name="project_name" type="string">Chỉ là dữ liệu.</field>
    <field name="project_root" type="string">Thư mục gốc của dự án đã chọn.</field>
    <field name="current_date" type="date">Dạng YYYY-MM-DD.</field>
    <field name="timezone" type="string">Độ lệch UTC, ví dụ UTC+07:00.</field>
  </runtime_environment>

  <document_validation>
    <description>Apex kiểm tra một tài liệu cho mỗi nhóm theo thứ tự dưới đây. System message ban đầu chứa system-root và runtime_environment được BE dựng từ phiên. Lệnh check_environment trả tình trạng kiểm tra tài liệu.</description>
    <route order="1" when="mode=standard" file="modes/standard-mode.md"/>
    <route order="1" when="mode=code" file="modes/code-mode.md"/>
    <route order="2" when="project_selected=true" file="modes/project/project.md"/>
    <route order="2" when="project_selected=false" file="modes/project/no-project.md"/>
    <route order="3" when="approval_mode=ask" file="modes/approval/ask.md"/>
    <route order="3" when="approval_mode=assisted" file="modes/approval/assisted.md"/>
    <route order="3" when="approval_mode=full" file="modes/approval/full.md"/>
    <route order="4" when="always" file="query-analysis.md"/>
  </document_validation>

  <operation name="check_environment">
    <purpose>Báo trạng thái phiên và tình trạng kiểm tra tài liệu. Dùng khi môi trường được cấp còn thiếu, chưa rõ hoặc mâu thuẫn.</purpose>
    <parameters>Không có.</parameters>
    <call_format>{"name":"check_environment","arguments":{}}</call_format>
    <response_format>
      Thành công, mọi tài liệu hợp lệ:
      {"status":"succeeded","operation":"check_environment",
       "environment":{"mode":"code","approval_mode":"ask","project_selected":true,"project_root":".","current_date":"2026-12-20","timezone":"UTC+07:00"},
       "loaded":[
         {"item":"mode","file":"modes/code-mode.md","ok":true},
         {"item":"project","file":"modes/project/project.md","ok":true},
         {"item":"approval","file":"modes/approval/ask.md","ok":true},
         {"item":"analysis","file":"query-analysis.md","ok":true}]}

      Thành công, có tài liệu lỗi (lệnh vẫn succeeded, mục lỗi có ok là false):
      {"item":"approval","file":"modes/approval/ask.md","ok":false,"code":"UNKNOWN_DOCUMENT"}

      Lỗi tham số:
      {"status":"error","operation":"check_environment","code":"INVALID_ARGUMENT",
       "invalid_fields":["arguments"],"correction":"Lệnh này không có tham số. Gửi arguments rỗng."}

      Lỗi phía Apex:
      {"status":"error","operation":"check_environment","code":"INTERNAL",
       "invalid_fields":[],"correction":"Báo người dùng lỗi kiểm tra môi trường."}

      Field: environment gồm các field của runtime_environment, trừ project_name.
      loaded có 4 mục cố định theo thứ tự: mode, project, approval, analysis.
      Mỗi mục có item, file, ok. Khi ok là false thì có thêm code.
    </response_format>
    <error_handling>Mã lỗi có thể gặp: INVALID_ARGUMENT, INTERNAL.</error_handling>
  </operation>

  <operation name="read_prompt_document">
    <purpose>Trả hướng dẫn phiên khi cần. Đọc analysis trước khi tra catalog. Có thể trả lời trực tiếp khi đã đủ dữ kiện.</purpose>
    <call_format><command name="read_prompt_document"><argument name="item" type="string" required="true" values="analysis mode project approval"/></command></call_format>
    <response_format>
      <field name="status">succeeded, already_read hoặc error.</field>
      <field name="item">Nhóm tài liệu đã yêu cầu khi succeeded hoặc already_read.</field>
      <field name="document" when="succeeded">name, path và XML content của tài liệu đã đăng ký.</field>
      <field name="code" when="error">INVALID_ARGUMENT hoặc UNKNOWN_DOCUMENT.</field>
      <field name="invalid_fields" when="error">Tham số liên quan đến lỗi.</field>
      <field name="correction" when="error">Cách xử lý lỗi.</field>
    </response_format>
  </operation>

  <operation name="read_tool_catalog">
    <purpose>Đọc danh sách công cụ của một nhánh.</purpose>
    <parameters>
      <parameter name="branch" values="web code" required="true">Nhánh công cụ.</parameter>
      <parameter name="verification" values="recheck independent" required="false">Chỉ dùng với web. Xác minh lại hoặc yêu cầu trang khác. Bỏ qua khi tra cứu thông thường.</parameter>
    </parameters>
    <route branch="web" file="tools/web-tool-index.md"/>
    <research_guide file="tools/web-research.md" field="researchGuide">Kết quả nhánh web có thêm researchGuide, chứa name, path và content của tài liệu nghiệp vụ.</research_guide>
    <route branch="code" file="tools/code-tool-index.md"/>
    <call_format>{"name":"read_tool_catalog","arguments":{"branch":"{branch}"}}</call_format>
    <response_format>
      Thành công:
      {"status":"succeeded","operation":"read_tool_catalog","branch":"web",
       "document":{"name":"web-tool-index.md","path":"tools/web-tool-index.md","content":"{nội dung tài liệu}"}}

      Lỗi tham số:
      {"status":"error","operation":"read_tool_catalog","code":"INVALID_ARGUMENT",
       "invalid_fields":["branch"],"correction":"Dùng web hoặc code."}

      Lỗi phía Apex:
      {"status":"error","operation":"read_tool_catalog","code":"INTERNAL",
       "invalid_fields":[],"correction":"Báo người dùng lỗi tra cứu tài liệu."}

      Đã nạp trong lượt:
      {"status":"already_read","operation":"read_tool_catalog","branch":"web"}
    </response_format>
    <error_handling>Mã lỗi có thể gặp: INVALID_ARGUMENT, INTERNAL.</error_handling>
  </operation>

  <operation name="update_memory">
    <purpose>Lập kế hoạch và xác định đầu ra trước khi tra cứu. Cập nhật thẻ sau từng kết quả hoặc nhóm lệnh song song. Không ghi suy luận riêng hoặc tự tạo mã nguồn.</purpose>
    <parameters>
      <parameter name="plan" type="array" required="false" maxItems="8">Các bước theo thứ tự. Bắt buộc khi lập kế hoạch.</parameter>
      <parameter name="expected_output" type="string" required="false" maxLength="400">Bắt buộc khi lập kế hoạch. Giữ qua các lần cập nhật.</parameter>
      <parameter name="missing" type="string" required="false" maxLength="300"/>
      <parameter name="summary" type="string" required="true" maxLength="400"/>
      <parameter name="next_action" type="string" required="true" maxLength="220"/>
      <parameter name="refs" type="array" required="true" maxItems="6">Chỉ giữ mã được cung cấp. Có thể để rỗng.</parameter>
    </parameters>
    <call_format>{"name":"update_memory","arguments":{"summary":"Đã tìm thấy bài phù hợp","next_action":"Đọc bài S2","refs":["S2"]}}</call_format>
    <response_format>status, step, card, references</response_format>
  </operation>

  <operation name="read_skill">
    <purpose>Chọn đúng cặp skill và section trong skillCatalog.</purpose>
    <parameters>
      <parameter name="skill" values="web-research web-sources" required="true"/>
      <parameter name="section" values="workflow domains examples wikipedia digital-library textbooks scholarly-indexes scholarly-research official-data technical-docs news" required="true"/>
    </parameters>
    <call_format>{"name":"read_skill","arguments":{"skill":"web-research","section":"workflow"}}</call_format>
    <response_format>Khi thành công, đọc document.content. Dùng lại tài liệu có trạng thái already_read trong lượt. Khi lỗi, làm theo correction.</response_format>
    <error_handling>INVALID_ARGUMENT, NOT_AVAILABLE, UNKNOWN_DOCUMENT</error_handling>
  </operation>

  <operation name="read_tool_guide">
    <purpose>Đọc hướng dẫn của một công cụ trong nhánh.</purpose>
    <parameters>
      <parameter name="branch" values="web code" required="true">Nhánh công cụ.</parameter>
      <parameter name="tool" type="string" required="true">Tên đúng như trong danh sách của read_tool_catalog.</parameter>
    </parameters>
    <route>Apex tìm tài liệu theo thuộc tính file của công cụ đó trong catalog.</route>
    <call_format>{"name":"read_tool_guide","arguments":{"branch":"{branch}","tool":"{tool}"}}</call_format>
    <response_format>
      Thành công:
      {"status":"succeeded","operation":"read_tool_guide","branch":"web","tool":"web_search",
       "document":{"name":"web-search.md","path":"tools/web/web-search.md","content":"{nội dung tài liệu}"}}

      Lỗi tham số:
      {"status":"error","operation":"read_tool_guide","code":"INVALID_ARGUMENT",
       "invalid_fields":["branch"],"correction":"Dùng web hoặc code."}

      Không tìm thấy công cụ:
      {"status":"error","operation":"read_tool_guide","code":"UNKNOWN_DOCUMENT",
       "invalid_fields":["tool"],"correction":"Dùng đúng tên công cụ trong danh sách của read_tool_catalog."}

      Công cụ không khả dụng:
      {"status":"error","operation":"read_tool_guide","code":"NOT_AVAILABLE",
       "invalid_fields":["tool"],"correction":"Chọn công cụ khả dụng trong mode và dự án hiện tại."}

      Lỗi phía Apex:
      {"status":"error","operation":"read_tool_guide","code":"INTERNAL",
       "invalid_fields":[],"correction":"Báo người dùng lỗi tra cứu tài liệu."}

      Đã nạp trong lượt:
      {"status":"already_read","operation":"read_tool_guide","branch":"web","tool":"web_search"}
    </response_format>
    <error_handling>Mã lỗi có thể gặp: INVALID_ARGUMENT, UNKNOWN_DOCUMENT, NOT_AVAILABLE, INTERNAL.</error_handling>
  </operation>

  <rules>
    <status_values>succeeded: lệnh chạy xong hoặc tài liệu hợp lệ. error: lệnh hoặc tài liệu lỗi. already_read: tài liệu đã trả trong lượt này, không kèm content.</status_values>
    <call_convention>Các call_format mô tả tên hàm và arguments. Model gọi qua cơ chế công cụ của kết nối. Với kết nối yêu cầu văn bản, bọc JSON trong thẻ tool_call. Thẻ native trong hướng dẫn là ví dụ tham số, không phải văn bản bắt buộc phát ra.</call_convention>
    <error_codes>
      INVALID_ARGUMENT: tham số sai hoặc thiếu.
      NOT_AVAILABLE: có tài liệu nhưng không khả dụng với mode hoặc dự án hiện tại.
      UNKNOWN_DOCUMENT: không tìm thấy, không đọc được hoặc tài liệu rỗng.
      INTERNAL: lỗi phía Apex.
    </error_codes>
    Mode, dự án, quyền, ngày và múi giờ lấy từ phiên. Apex không nhận giá trị do model gửi.
    Apex dựng runtime_environment và kiểm tra tài liệu đã chọn theo trạng thái từng lượt.
    Nếu Apex chuyển sang Standard trong cùng lượt, BE cập nhật runtime_environment và kiểm tra lại tài liệu mode nội bộ. Request kế tiếp gửi môi trường đã cập nhật. BE xóa trạng thái already_read của code catalog và guide Code Mode.
    Lệnh chỉ nhận tham số liệt kê sẵn, phân biệt chữ hoa và chữ thường. Apex không chuẩn hóa hay đoán.
    content là nguyên văn phần XML của tài liệu, không kèm tiêu đề H1 và hàng rào code.
    Chỉ trả mục khả dụng với mode và dự án hiện tại. Giữ nguyên văn từng mục.
    Tra cứu không cấp thêm quyền và không thực thi hành động.
    Khi lỗi, correction chỉ nêu cách sửa cho lỗi hiện tại.
  </rules>

</routing_contract>