```xml
<tool_guide name="run_command" level="3" branch="code">
  <purpose>Run a shell command in an isolated project copy.</purpose>
  <usage_conditions>A project must be selected. Wait for approval under the session policy.</usage_conditions>
  <parameters>
    <parameter name="shell" type="string" required="true">Choose bash or powershell.</parameter>
    <parameter name="command" type="string" required="true">Nonempty shell command without NUL characters.</parameter>
  </parameters>
  <call_format><native modes="standard code">
      <command name="run_command">
        <argument name="shell" type="string" required="true"/>
        <argument name="command" type="string" required="true"/>
      </command>
      Call the function through the connection tool interface, passing the declared values in arguments.
    </native></call_format>
  <response_format>
    Returned fields depend on the result. A failure or denial may omit output or exitCode.
    <fields>
      <field name="status" type="string">Operation status. Possible values include succeeded, error, blocked, denied, and not_run.</field>
      <field name="output" type="string">Command output.</field>
      <field name="exitCode" type="integer or null, when present">Process exit code.</field>
      <field name="error" type="string, when present">Error details.</field>
    </fields>
  </response_format>
  <constraints>Each call uses a fresh offline sandbox. Changes to the copy do not persist to the original project.</constraints>
  <error_handling>Read output and exitCode to diagnose failures. Respect denials and avoid repeating denied operations.</error_handling>
  <next_action>Report the command result and what was verified in the project copy.</next_action>
</tool_guide>
```
