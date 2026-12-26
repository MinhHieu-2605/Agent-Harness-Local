```xml
<tool_guide name="read_file" level="3" branch="code">
  <purpose>Read UTF-8 text from a project file.</purpose>
  <usage_conditions>A project must be selected. Call this tool directly before edit_file in the current turn.</usage_conditions>
  <parameters>
    <parameter name="path" type="string" required="true">File path relative to the project root.</parameter>
    <parameter name="offset" type="integer" required="false">One-based starting line. Defaults to 1.</parameter>
    <parameter name="limit" type="integer" required="false">Positive number of lines to read.</parameter>
  </parameters>
  <call_format><native modes="standard code">
      <command name="read_file">
        <argument name="path" type="string" required="true"/>
        <argument name="offset" type="integer" required="false"/>
        <argument name="limit" type="integer" required="false"/>
      </command>
      Call the function through the connection tool interface, passing the declared values in arguments.
    </native> Python SDK: read_file(path, start_line=1, end_line=None). Both endpoints are one-based and inclusive.</call_format>
  <response_format>
    Returned fields depend on the result. A failure or denial may omit output or exitCode.
    <fields>
      <field name="status" type="string">Operation status. Possible values include succeeded, error, blocked, denied, and not_run.</field>
      <field name="output" type="string">Numbered lines and their text.</field>
      <field name="exitCode" type="integer or null">Exit code, usually null for read operations.</field>
    </fields>
    <interpretation>The Python SDK returns objects with line and text. Each read returns up to 200 lines of up to 2,000 characters each.</interpretation>
  </response_format>
  <constraints>Direct output is limited to 8 KiB. Use a direct read before edit_file even if the sandbox has already read the file.</constraints>
  <error_handling>Check the path and line range. If output was shortened, read the missing portion. Respect denials.</error_handling>
  <next_action>Use the text you read to continue. Read the entire file before replacing it.</next_action>
</tool_guide>
```
