# Apex Local — Create a directory (`create_directory`)

```xml
<tool_guide name="create_directory" level="3" branch="code">
  <purpose>
    Create a directory in the project.
  </purpose>

  <usage_conditions>
    Use when a directory on the target path is missing. Check the parent first.
  </usage_conditions>

  <parameters>
    <parameter name="path" type="string" required="true">
      Relative path to the new directory.
    </parameter>
  </parameters>

  <call_format>
    Replace placeholders with actual values. Use the call form for the active mode.
    <native modes="standard code">
      {
        "name": "create_directory",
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
    The output field confirms Folder created.
  </response_format>

  <constraints>
    Stay within the selected project. Wait for approval when required. Create one
    level at a time, starting with the parent.
  </constraints>

  <error_handling>
    The condition labels describe situations. Match them against the actual Apex
    response.
    <error condition="missing_parent">
      Create the missing parent first.
    </error>
    <error condition="already_exists">
      Check whether the existing entry is a file or directory before proceeding.
    </error>
    <error condition="access_denied">
      Stop the denied operation. Never change modes to bypass permissions.
    </error>
  </error_handling>

  <next_action>
    If the next tool’s guide has not been read this turn, request it through its catalog.
    <tool name="create_directory" file="./create-directory.md">
      Create any missing subdirectory.
    </tool>
    <tool name="write_file" file="./write-file.md">
      Create the file once the directory is ready.
    </tool>
    <completion>
      Report creation only after Apex confirms success.
    </completion>
  </next_action>
</tool_guide>
```
