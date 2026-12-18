# Apex Local — Run a sandbox command (`run_command`)

```xml
<tool_guide name="run_command" level="3" branch="code">
  <purpose>
    Run a shell command on a project copy in an isolated offline environment.
  </purpose>

  <usage_conditions>
    Check or perform a task that requires a shell in either mode.
  </usage_conditions>

  <parameters>
    <parameter name="shell" type="string" required="true">
      Choose bash or powershell.
    </parameter>
    <parameter name="command" type="string" required="true">
      A nonempty command without NUL characters.
    </parameter>
  </parameters>

  <call_format>
    Replace placeholders with actual values. Use the call form for the active mode.
    <native modes="standard code">
      {
        "name": "run_command",
        "arguments": {
          "shell": "{shell}",
          "command": "{command}"
        }
      }
    </native>
  </call_format>

  <response_format>
    <native>
      {
        "status": "succeeded",
        "output": "{output}",
        "exitCode": 0
      }
    </native>
    Read output and exitCode. A nonzero exit code sets status to error. If the command
    failed to start, check error.
  </response_format>

  <constraints>
    Wait for approval when required. Each call starts a fresh offline Linux sandbox at
    /workspace. Select a project before calling this tool. Changes to the copy are
    discarded when the command ends.
  </constraints>

  <error_handling>
    The condition labels describe situations. Match them against the actual Apex
    response.
    <error condition="invalid_shell">
      Check the shell and command text.
    </error>
    <error condition="nonzero_exit">
      Read the error in output and address its cause before retrying.
    </error>
    <error condition="access_denied">
      Stop the denied operation. Never change modes to bypass permissions.
    </error>
  </error_handling>

  <next_action>
    If the next tool’s guide has not been read this turn, request it through its catalog.
    <tool name="read_file" file="./read-file.md">
      Read the configuration or file involved in the failure.
    </tool>
    <tool name="edit_file" file="./edit-file.md">
      Apply the requested fix to the actual project after reading the file.
    </tool>
    <completion>
      Report the command result and the limits of verification in the sandbox.
    </completion>
  </next_action>
</tool_guide>
```
