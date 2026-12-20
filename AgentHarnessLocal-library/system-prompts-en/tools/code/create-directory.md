```xml
<tool_guide name="create_directory" level="3" branch="code">
  <purpose>Create a project directory.</purpose>
  <usage_conditions>The operation requires a project and session permissions. Wait for approval when requested.</usage_conditions>
  <parameters>
    <parameter name="path" type="string" required="true">Directory path relative to the project root.</parameter>
  </parameters>
  <call_format><native modes="standard code">
      <command name="create_directory">
        <argument name="path" type="string" required="true"/>
      </command>
      Call the function through the connection tool interface, passing the declared values in arguments.
    </native></call_format>
  <response_format>
    Returned fields depend on the result. A failure or denial may omit output or exitCode.
    <fields>
      <field name="status" type="string">Operation status. Possible values include succeeded, error, blocked, denied, and not_run.</field>
      <field name="output" type="string, when present">Result of creation or confirmation that the directory exists.</field>
      <field name="outcome" type="string, when present">already_exists indicates the directory was already present.</field>
      <field name="changed" type="boolean, when present">false indicates that no change was made.</field>
    </fields>
  </response_format>
  <constraints>The parent directory must exist. Respect project scope and approval policy.</constraints>
  <error_handling>Check the parent directory and any file conflict. Stop the operation if denied.</error_handling>
  <next_action>Wait for success before creating dependent files or subdirectories.</next_action>
</tool_guide>
```
