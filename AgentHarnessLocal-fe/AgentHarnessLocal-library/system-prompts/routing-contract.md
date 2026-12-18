# Apex Local — Document lookup contract

Apex supplies the [root prompt](query-analysis.md) and runtime_environment. The model initiates read_mode and all subsequent calls.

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
        <description>Read the catalog relevant to the task.</description>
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
    <field name="name" type="string">File name including .md.</field>
    <field name="path" type="string">Path relative to the prompt root.</field>
    <field name="content" type="string">Document contents. For indexes, include only available entries.</field>
  </document_fields>

  <rules>
    Resolve mode from the session even without a project. Accept only the mode supplied in runtime_environment.
    Use the model-selected branch and resolve the exact registered name in that branch.
    Return only entries available for this mode and project selection. Preserve each entry verbatim.
    The model follows the system prompt. Document lookups and next_action hints never gate execution or force a final answer.
    Reuse guides read in this turn. Lookups grant no permissions and execute no actions.
    On failure, return status="error", the error code, invalid fields, and only the current correction.
    After a mode change, use the updated runtime_environment and read the new mode instructions.
  </rules>
</routing_contract>
```
