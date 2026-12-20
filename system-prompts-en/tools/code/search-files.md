```xml
<tool_guide name="search_files" level="3" branch="code">
  <purpose>Find a literal string in project files.</purpose>
  <usage_conditions>A project must be selected.</usage_conditions>
  <parameters>
    <parameter name="path" type="string" required="true">Directory path relative to the project root. Use . for the root.</parameter>
    <parameter name="query" type="string" required="true">Nonempty case-sensitive search string.</parameter>
  </parameters>
  <call_format><native modes="standard code">
      <command name="search_files">
        <argument name="path" type="string" required="true"/>
        <argument name="query" type="string" required="true"/>
      </command>
      Call the function through the connection tool interface, passing the declared values in arguments.
    </native> Python SDK: search_files(query, path=".", limit=12). The path may be a file or directory.</call_format>
  <response_format>
    Returned fields depend on the result. A failure or denial may omit output or exitCode.
    <fields>
      <field name="status" type="string">Operation status. Possible values include succeeded, error, blocked, denied, and not_run.</field>
      <field name="output" type="string">Paths, line numbers, and matching text.</field>
      <field name="exitCode" type="integer or null">Exit code, usually null for read operations.</field>
    </fields>
    <interpretation>path, line, text.</interpretation>
  </response_format>
  <constraints>Regular expressions are unsupported. The direct tool caps the scan and result counts and limits output to 8 KiB.</constraints>
  <error_handling>Correct an invalid query or path. Stop the operation if denied.</error_handling>
  <next_action>Read the relevant range and limit conclusions to the scope actually searched.</next_action>
</tool_guide>
```
