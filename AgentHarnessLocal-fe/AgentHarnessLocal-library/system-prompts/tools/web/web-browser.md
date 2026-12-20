```xml
<tool_guide name="web_browser" level="3" branch="web">
  <purpose>Read a public JavaScript page in an isolated browser.</purpose>
  <usage_conditions>Use when static content is insufficient and the page URL is known.</usage_conditions>
  <parameters>
    <parameter name="url" type="string" required="true">Public HTTPS URL without credentials.</parameter>
  </parameters>
  <call_format><native modes="standard code">
      <command name="web_browser">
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
      <field name="url" type="string">URL trang.</field>
      <field name="title" type="string">Page title.</field>
      <field name="text" type="string">Rendered text.</field>
      <field name="retrievedAt" type="string">Retrieval time in UTC.</field>
      <field name="truncated" type="boolean">Whether content was shortened.</field>
    </fields>
  </response_format>
  <constraints>Read-only access. Avoid sign-in, interaction, and CAPTCHA bypass. The browser supports same-origin GET resources.</constraints>
  <error_handling>Check code and error. Try another appropriate source if access is blocked or the required data is missing.</error_handling>
  <next_action>Base conclusions on the returned text and cite the source.</next_action>
</tool_guide>
```
