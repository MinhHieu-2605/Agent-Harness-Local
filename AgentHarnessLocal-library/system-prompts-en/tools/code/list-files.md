```xml
<tool_guide name="list_files" level="3" branch="code">
  <purpose>List the immediate entries in a project directory.</purpose>
  <usage_conditions>A project must be selected.</usage_conditions>
  <parameters>
    <parameter name="path" type="string" required="true">Directory path relative to the project root. Use . for the root.</parameter>
  </parameters>
  <call_format><native modes="standard code">
      <command name="list_files">
        <argument name="path" type="string" required="true"/>
      </command>
      Call the function through the connection tool interface, passing the declared values in arguments.
    </native> Python SDK: list_files(path=".", limit=40), up to 200 entries.</call_format>
  <response_format>
    Returned fields depend on the result. A failure or denial may omit output or exitCode.
    <fields>
      <field name="status" type="string">Operation status. Possible values include succeeded, error, blocked, denied, and not_run.</field>
      <field name="output" type="string">Paths in the directory. A trailing / identifies a subdirectory.</field>
      <field name="exitCode" type="integer or null">Exit code, usually null for read operations.</field>
    </fields>
    <interpretation>The Python SDK returns a list of objects with path and kind.</interpretation>
  </response_format>
  <constraints>The direct tool reads one directory level and limits entries scanned and output to 8 KiB. The result may be incomplete.</constraints>
  <error_handling>Check the parent directory if the path is wrong. Stop the operation if denied.</error_handling>
  <next_action>Read the selected file or narrow the scope if output was shortened.</next_action>
</tool_guide>
```
