```xml
<tool_guide name="edit_file" level="3" branch="code">
  <purpose>Replace an exact passage in a project file.</purpose>
  <usage_conditions>Read the file directly with read_file in this turn. Wait for approval when required.</usage_conditions>
  <parameters>
    <parameter name="path" type="string" required="true">File path relative to the project root.</parameter>
    <parameter name="old_string" type="string" required="true">Nonempty original text with exact whitespace and without line number prefixes.</parameter>
    <parameter name="new_string" type="string" required="true">Replacement text. An empty string removes the matched passage.</parameter>
    <parameter name="replace_all" type="boolean" required="false">Defaults to false. Set true to replace all matches.</parameter>
  </parameters>
  <call_format><native modes="standard code">
      <command name="edit_file">
        <argument name="path" type="string" required="true"/>
        <argument name="old_string" type="string" required="true"/>
        <argument name="new_string" type="string" required="true"/>
        <argument name="replace_all" type="boolean" required="false"/>
      </command>
      Call the function through the connection tool interface, passing the declared values in arguments.
    </native></call_format>
  <response_format>
    Returned fields depend on the result. A failure or denial may omit output or exitCode.
    <fields>
      <field name="status" type="string">Operation status. Possible values include succeeded, error, blocked, denied, and not_run.</field>
      <field name="changed" type="boolean, when present">Whether the file changed.</field>
      <field name="verified" type="boolean, when present">Whether the change was verified.</field>
      <field name="path" type="string, when present">File path.</field>
      <field name="outcome" type="string, when present">Outcome or failure category.</field>
      <field name="error" type="string, when present">Error details.</field>
      <field name="guidance" type="string, when present">Recovery guidance.</field>
      <field name="nextTool" type="object, when present">Suggested call to read a range after a match failure.</field>
    </fields>
  </response_format>
  <constraints>The original text must match exactly once unless replace_all=true. Respect permissions and file limits.</constraints>
  <error_handling>If the passage does not match or the file changed, read it again and select exact text. Avoid resubmitting a rejected passage.</error_handling>
  <next_action>Check verified and read the file again if needed.</next_action>
</tool_guide>
```
