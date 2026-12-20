```xml
<tool_guide name="copy_file" level="3" branch="code">
  <purpose>Copy a file to a new path in the same project.</purpose>
  <usage_conditions>A project must be selected. Wait for approval when required.</usage_conditions>
  <parameters>
    <parameter name="source" type="string" required="true">Source file path relative to the project root.</parameter>
    <parameter name="destination" type="string" required="true">Destination path relative to the project root, including the filename.</parameter>
  </parameters>
  <call_format><native modes="standard code">
      <command name="copy_file">
        <argument name="source" type="string" required="true"/>
        <argument name="destination" type="string" required="true"/>
      </command>
      Call the function through the connection tool interface, passing the declared values in arguments.
    </native></call_format>
  <response_format>
    Returned fields depend on the result. A failure or denial may omit output or exitCode.
    <fields>
      <field name="status" type="string">Operation status. Possible values include succeeded, error, blocked, denied, and not_run.</field>
      <field name="output" type="string">A JSON string containing destination and bytesCopied.</field>
      <field name="error" type="string, when present">Error details.</field>
    </fields>
  </response_format>
  <constraints>The destination must be new and the parent directory must exist. Pass paths in arguments and omit file contents.</constraints>
  <error_handling>Check the destination if it exists or its parent is missing. Stop the operation if denied.</error_handling>
  <next_action>Verify destination and the number of bytes copied.</next_action>
</tool_guide>
```
