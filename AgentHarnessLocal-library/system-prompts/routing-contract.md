# Apex Local — Quy ước gọi tài liệu

Apex tự nạp [prompt tổng](query-analysis.md) và runtime_environment. Model tự gọi từ read_mode trở đi.

```xml
<routing_contract>
  <runtime_environment source="apex">
    <field name="mode" values="standard code"/>
    <field name="approval_mode" values="ask assisted full"/>
    <field name="project_selected" type="boolean"/>
    <field name="project_name" type="string"/>
    <field name="project_root" type="string"/>
    <field name="current_date" type="date"/>
    <field name="timezone" type="string"/>
  </runtime_environment>

  <operation name="read_mode">
    <command>{"name":"read_mode","arguments":{"mode":"{mode}"}}</command>
    <route mode="standard" file="modes/standard-mode.md"/>
    <route mode="code" file="modes/code-mode.md"/>
    <result status="success">
      <field name="mode" type="string" source="runtime_environment.mode"/>
      <document source="route"/>
      <next_action name="read_tool_catalog">
        <description>Đọc danh mục phù hợp với nhiệm vụ.</description>
      </next_action>
    </result>
  </operation>

  <operation name="read_tool_catalog">
    <command>{"name":"read_tool_catalog","arguments":{"branch":"{branch}"}}</command>
    <result status="success">
      <field name="branch" type="string" source="arguments.branch"/>
      <document source="mode/tool_catalogs/catalog"/>
      <next_action name="read_tool_guide">
      </next_action>
    </result>
  </operation>

  <operation name="read_tool_guide">
    <command>{"name":"read_tool_guide","arguments":{"branch":"{branch}","tool":"{tool}"}}</command>
    <result status="success">
      <field name="branch" type="string" source="arguments.branch"/>
      <field name="tool" type="string" source="arguments.tool"/>
      <document source="tool_index//tool"/>
    </result>
  </operation>

  <document_fields>
    <field name="name" type="string">Tên tệp kèm đuôi .md.</field>
    <field name="path" type="string">Đường dẫn tương đối từ gốc bộ prompt.</field>
    <field name="content" type="string">Nội dung tài liệu. Với danh mục, chỉ giữ các mục khả dụng.</field>
  </document_fields>

  <rules>
    Lấy mode từ phiên, kể cả khi chưa chọn dự án. Chỉ nhận mode khớp với runtime_environment.
    Dùng nhánh model chọn và tra đúng tên đã đăng ký trong nhánh đó.
    Chỉ trả các mục khả dụng theo chế độ và trạng thái dự án. Giữ nguyên nội dung từng mục.
    Model làm theo system prompt. Việc tra tài liệu và gợi ý next_action không ràng buộc thực thi hay ép model trả lời.
    Nếu đã đọc hướng dẫn trong lượt, dùng lại. Tra cứu không thực thi thao tác hay cấp quyền.
    Khi lỗi, trả status="error", mã lỗi, trường sai và chỉ dẫn cho đúng bước hiện tại.
    Khi chế độ thay đổi, dùng runtime_environment mới và đọc hướng dẫn của chế độ mới.
  </rules>
</routing_contract>
```
