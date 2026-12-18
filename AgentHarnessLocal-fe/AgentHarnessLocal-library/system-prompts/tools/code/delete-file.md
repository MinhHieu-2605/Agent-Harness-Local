# Apex Local — Delete a file (`delete_file`)

```xml
<tool_guide name="delete_file" level="3" branch="code">
  <purpose>
    Delete an existing project file.
  </purpose>

  <usage_conditions>
    Delete only when the target is clear and the user has authorized deletion.
  </usage_conditions>

  <parameters>
    <parameter name="path" type="string" required="true">
      Relative file path within the selected project.
    </parameter>
  </parameters>

  <call_format>
    Replace placeholders with actual values. Use the call form for the active mode.
    <native modes="standard code">
      {
        "name": "delete_file",
        "arguments": {
          "path": "{path}"
        }
      }
    </native>
  </call_format>

  <response_format>
    <native>
      {
        "status": "succeeded",
        "output": "{output}",
        "exitCode": null
      }
    </native>
    The output field confirms File deleted.
  </response_format>

  <constraints>
    Stay within the selected project. Wait for approval when required. Delete one regular file
    at a time. Never delete directories or expand the scope
    after an error.
  </constraints>

  <error_handling>
    The condition labels describe situations. Match them against the actual Apex
    response.
    <error condition="not_found">
      Check the path and the contents of its parent directory.
    </error>
    <error condition="access_denied">
      Stop the denied operation. Never change modes to bypass permissions.
    </error>
    <error condition="not_a_file">
      Stop if the path points to a directory or an unsupported entry type.
    </error>
    <error condition="stale_preview">
      Review changes and confirm the target again before proceeding.
    </error>
  </error_handling>

  <next_action>
    If the next tool’s guide has not been read this turn, request it through its catalog.
    <tool name="list_files" file="./list-files.md">
      Check the parent directory if the current state is unclear.
    </tool>
    <completion>
      Report deletion only after a successful result.
    </completion>
  </next_action>
</tool_guide>
```
