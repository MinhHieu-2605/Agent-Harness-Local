# Apex Local — Read a file (`read_file`)

```xml
<tool_guide name="read_file" level="3" branch="code">
  <purpose>
    Read a whole file or a range of lines.
  </purpose>

  <usage_conditions>
    Read the relevant content. Call read_file directly in this turn before editing.
  </usage_conditions>

  <parameters>
    <parameter name="path" type="string" required="true">
      Relative file path within the selected project.
    </parameter>
    <parameter name="offset" type="integer" required="false">
      First line to read, numbered from 1. Defaults to 1.
    </parameter>
    <parameter name="limit" type="integer" required="false">
      Positive number of lines to read. Omit to read to the end within the output
      limit.
    </parameter>
  </parameters>

  <call_format>
    Replace placeholders with actual values. Use the call form for the active mode.
    <native modes="standard code">
      {
        "name": "read_file",
        "arguments": {
          "path": "{path}"
        }
      }
    </native>
    Add optional fields to arguments only when needed. Use the declared data types.
    <code_mode language="python">
      <signature>read_file(path, start_line=1, end_line=None)</signature>
      In code_mode, both endpoints are one-based and inclusive. Limits are 200 lines,
      2,000 characters per line, and 1 MiB per file.
    </code_mode>
  </call_format>

  <response_format>
    <native>
      {
        "status": "succeeded",
        "output": "{output}",
        "exitCode": null
      }
    </native>
    Each output line contains a line number, a tab, and the text. Check for notices
    about empty files, offsets past the end, or shortened output.
    <code_mode language="python">
      A list of objects with line and text. A sandbox read does not satisfy the native
      read requirement for editing.
    </code_mode>
  </response_format>

  <constraints>
    Read only within the selected project. Skip protected locations. Native output is
    limited to 8 KiB. Read UTF-8 text. Never overwrite an entire file based on a
    partial read.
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
    <error condition="invalid_range">
      Use positive offset and limit values. Adjust offset to the actual line count.
    </error>
    <error condition="partial_view">
      Resume at the first incomplete line with a smaller limit.
    </error>
  </error_handling>

  <next_action>
    If the next tool’s guide has not been read this turn, request it through its catalog.
    <tool name="read_file" file="./read-file.md">
      Retrieve the missing range.
    </tool>
    <tool name="edit_file" file="./edit-file.md">
      Replace the exact passage after removing the line number prefix.
    </tool>
    <tool name="write_file" file="./write-file.md">
      Replace the entire file only after reading it fully and confirming the request
      allows replacement.
    </tool>
    <completion>
      Compare the file contents with the request.
    </completion>
  </next_action>
</tool_guide>
```
