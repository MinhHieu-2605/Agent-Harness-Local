```xml
<tool_guide name="write_file" level="3" branch="code">
  <purpose>Create a file or replace its entire contents.</purpose>
  <usage_conditions>A project must be selected. Read an existing file in full before overwriting it and wait for approval when required.</usage_conditions>
  <parameters>
    <parameter name="path" type="string" required="true">File path relative to the project root.</parameter>
    <parameter name="content" type="string" required="true">Complete UTF-8 content to write, without NUL characters.</parameter>
  </parameters>
  <call_format><native modes="standard code">
      <command name="write_file">
        <argument name="path" type="string" required="true"/>
        <argument name="content" type="string" required="true"/>
      </command>
      Call the function through the connection tool interface, passing the declared values in arguments.
    </native></call_format>
  <response_format>
    Returned fields depend on the result. A failure or denial may omit output or exitCode.
    <fields>
      <field name="status" type="string">Operation status. Possible values include succeeded, error, blocked, denied, and not_run.</field>
      <field name="output" type="string, when present">Write result.</field>
      <field name="outcome" type="string, when present">unchanged indicates that the existing content already matches.</field>
      <field name="changed" type="boolean, when present">false indicates that no change was made.</field>
      <field name="error" type="string, when present">Error details.</field>
    </fields>
  </response_format>
  <constraints>The parent directory must exist. Read the full contents before overwriting. Respect size limits and session permissions.</constraints>
  <error_handling>If a fresh read is required or the file changed, read the current file and reassess. Respect denials.</error_handling>
  <next_action>Determine whether the file was written or already matched.</next_action>
</tool_guide>
```
