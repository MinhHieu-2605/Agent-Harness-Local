```xml
<tool_guide name="record_intent" level="3" branch="code">
  <purpose>Record the goal and deliverable of a multi-step task.</purpose>
  <usage_conditions>Available even without a selected project. Simple requests can be answered directly.</usage_conditions>
  <parameters>
    <parameter name="intent" type="string" required="true">Goal, up to 600 bytes.</parameter>
    <parameter name="target" type="string" required="true">Target or scope, up to 600 bytes.</parameter>
    <parameter name="constraints" type="array" required="true">Up to 6 strings of up to 320 bytes each. Use an empty array when none apply.</parameter>
    <parameter name="deliverable" type="string" required="true">Expected deliverable, up to 600 bytes.</parameter>
    <parameter name="next_action" type="string" required="true">One of answer, web, workspace, action, clarify.</parameter>
  </parameters>
  <call_format><native modes="standard code">
      <command name="record_intent">
        <argument name="intent" type="string" required="true"/>
        <argument name="target" type="string" required="true"/>
        <argument name="constraints" type="array" required="true"/>
        <argument name="deliverable" type="string" required="true"/>
        <argument name="next_action" type="string" required="true"/>
      </command>
      Call the function through the connection tool interface, passing the declared values in arguments.
    </native></call_format>
  <response_format>
    <fields>
      <field name="status" type="string">recorded indicates a new record. already_recorded indicates a record exists for this turn.</field>
      <field name="task" type="object, when present">Recorded task values.</field>
    </fields>
  </response_format>
  <constraints>Required strings must be nonempty and contain no control characters. The tool records metadata without granting permissions.</constraints>
  <error_handling>For invalid arguments, check the schema and limits.</error_handling>
  <next_action>Continue with the request after recording the goal.</next_action>
</tool_guide>
```
