# Apex Local — Write a complete file (`write_file`)

```xml
<tool_guide name="write_file" level="3" branch="code">
  <purpose>
    Create a file or replace all contents of an existing file.
  </purpose>

  <usage_conditions>
    Create a new file or replace the whole file when requested. Read the existing
    contents in full before overwriting.
  </usage_conditions>

  <parameters>
    <parameter name="path" type="string" required="true">
      Relative file path within the selected project.
    </parameter>
    <parameter name="content" type="string" required="true">
      The complete text to save, without NUL characters.
    </parameter>
  </parameters>

  <call_format>
    Replace placeholders with actual values. Use the call form for the active mode.
    <native modes="standard code">
      {
        "name": "write_file",
        "arguments": {
          "path": "{path}",
          "content": "{content}"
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
    The output field confirms File written. If outcome is unchanged and changed is
    false, the file already matches. Do not rewrite it.
  </response_format>

  <constraints>
    Stay within the selected project. Wait for approval when required. The parent
    directory must exist. JSON-encoded arguments must fit within 1 MiB.
  </constraints>

  <error_handling>
    The condition labels describe situations. Match them against the actual Apex
    response.
    <error condition="read_required">
      Read the latest contents before making changes.
    </error>
    <error condition="missing_parent">
      Create the missing parent directory.
    </error>
    <error condition="content_limit">
      Check size and NUL characters. Never truncate data to overwrite a file.
    </error>
    <error condition="stale_preview">
      Check the current state before retrying and request approval again if required.
    </error>
    <error condition="access_denied">
      Stop the denied operation. Never change modes to bypass permissions.
    </error>
  </error_handling>

  <next_action>
    If the next tool’s guide has not been read this turn, request it through its catalog.
    <tool name="create_directory" file="./create-directory.md">
      Prepare the parent directory.
    </tool>
    <tool name="read_file" file="./read-file.md">
      Read the existing file or verify its contents as needed.
    </tool>
    <tool name="edit_file" file="./edit-file.md">
      Use for a targeted replacement.
    </tool>
    <completion>
      Distinguish a successful write from a file that already matched.
    </completion>
  </next_action>
</tool_guide>
```
