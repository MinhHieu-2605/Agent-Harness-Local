```xml
<tool_guide name="delete_file" level="3" branch="code">
  <purpose>Delete a regular project file.</purpose>
  <usage_conditions>A project must be selected. Wait for approval when required.</usage_conditions>
  <parameters>
    <parameter name="path" type="string" required="true">File path relative to the project root.</parameter>
  </parameters>
  <call_format><native modes="standard code">
      <command name="delete_file">
        <argument name="path" type="string" required="true"/>
      </command>
      Call the function through the connection tool interface, passing the declared values in arguments.
    </native></call_format>
  <response_format>
    Returned fields depend on the result. A failure or denial may omit output or exitCode.
    <fields>
      <field name="status" type="string">Operation status. Possible values include succeeded, error, blocked, denied, and not_run.</field>
      <field name="output" type="string, when present">Deletion result.</field>
      <field name="error" type="string, when present">Error details.</field>
    </fields>
  </response_format>
  <constraints>Use this tool only for files within project scope. Directories are excluded.</constraints>
  <error_handling>If the file is missing or changed, check its current state. Stop if the operation is denied.</error_handling>
  <next_action>Report the observed deletion result.</next_action>
</tool_guide>
```
