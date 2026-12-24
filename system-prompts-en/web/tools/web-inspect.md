```xml
<tool_guide name="web_inspect" level="3" branch="web">
  <purpose>Read a public page's title and headings.</purpose>
  <usage_conditions>Use to identify which part of a known page to read.</usage_conditions>
  <parameters>
    <parameter name="url" type="string" required="true">Public HTTPS URL on the default port.</parameter>
  </parameters>
  <call_format><native modes="standard code">
      <command name="web_inspect">
        <argument name="url" type="string" required="true"/>
      </command>
      Call the function through the connection tool interface, passing the declared values in arguments.
    </native></call_format>
  <response_format>
    Page, source, and data fields describe successful responses. On failure, use the fields actually returned.
    <fields>
      <field name="status" type="string">succeeded on completion or error on failure.</field>
      <field name="error" type="string, when present">Failure details.</field>
      <field name="repeatSkipped" type="boolean, when present">A repeated call was skipped.</field>
      <field name="code" type="string">Result code.</field>
      <field name="httpStatus" type="integer">HTTP status code.</field>
      <field name="title" type="string">Page title.</field>
      <field name="url" type="string">URL trang.</field>
      <field name="headings" type="array">Headings with id, level, and title.</field>
      <field name="articles" type="array">Article links found on the page.</field>
    </fields>
  </response_format>
  <constraints>Use each heading ID with its original URL. Read the section before treating its contents as evidence.</constraints>
  <error_handling>Check code and error. Use another source if the page is blocked or unreadable.</error_handling>
  <next_action>Pass id as section_id to web_fetch, or read the page directly if there are no headings.</next_action>
</tool_guide>
```
