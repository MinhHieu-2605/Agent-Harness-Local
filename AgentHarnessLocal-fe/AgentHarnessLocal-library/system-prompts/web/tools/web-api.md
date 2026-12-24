```xml
<tool_guide name="web_api" level="3" branch="web">
  <purpose>Read JSON, RSS, or Atom from a public HTTPS source.</purpose>
  <usage_conditions>Use an endpoint or feed relevant to the information being verified.</usage_conditions>
  <parameters>
    <parameter name="url" type="string" required="true">Public HTTPS URL without credentials.</parameter>
  </parameters>
  <call_format><native modes="standard code">
      <command name="web_api">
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
      <field name="format" type="string">Data format.</field>
      <field name="url" type="string">Source URL.</field>
      <field name="retrievedAt" type="string">Retrieval time in UTC.</field>
      <field name="serverDate" type="string or null">Date provided by the server.</field>
      <field name="data" type="JSON">A JSON value or an array of feed entries.</field>
    </fields>
  </response_format>
  <constraints>Distinguish retrieval time from the quote or publication time. RSS and Atom return up to five entries.</constraints>
  <error_handling>Check code and error. Respect access limits and choose another source when needed.</error_handling>
  <next_action>Verify units, data timestamp, and source before answering.</next_action>
</tool_guide>
```
