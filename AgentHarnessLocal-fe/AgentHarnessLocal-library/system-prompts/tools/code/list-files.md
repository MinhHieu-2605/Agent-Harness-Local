# Apex Local — List files and directories (`list_files`)

```xml
<tool_guide name="list_files" level="3" branch="code">
  <purpose>
    List the immediate files and subdirectories of a directory.
  </purpose>

  <usage_conditions>
    Inspect a directory to choose where to search, select a file to read, or check a
    path.
  </usage_conditions>

  <parameters>
    <parameter name="path" type="string" required="true">
      Directory path relative to the project root. Use "." for the root.
    </parameter>
  </parameters>

  <call_format>
    Replace placeholders with actual values. Use the call form for the active mode.
    <native modes="standard code">
      {
        "name": "list_files",
        "arguments": {
          "path": "{path}"
        }
      }
    </native>
    <code_mode language="python">
      <signature>list_files(path=".", limit=40)</signature>
      Call inside code_mode. Use a positive integer for limit, up to 200 entries.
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
    Each output line is a relative path. A trailing / indicates a directory.
    <code_mode language="python">
      A list of objects with path and kind (file or directory), sorted by name.
    </code_mode>
  </response_format>

  <constraints>
    Read only within the selected project. Skip protected locations. Native output is
    limited to 8 KiB. Each call examines one level and up to 2,000 entries before
    filtering. Results may be incomplete.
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
    <error condition="not_a_directory">
      If the path points to a file, use read_file.
    </error>
    <error condition="output_truncated">
      Choose a narrower directory or search by content.
    </error>
  </error_handling>

  <next_action>
    If the next tool’s guide has not been read this turn, request it through its catalog.
    <tool name="list_files" file="./list-files.md">
      Inspect a subdirectory you have not yet examined.
    </tool>
    <tool name="read_file" file="./read-file.md">
      Read the selected file.
    </tool>
    <tool name="search_files" file="./search-files.md">
      Search for a string within the identified scope.
    </tool>
    <completion>
      Stop once you have enough information about the directory structure.
    </completion>
  </next_action>
</tool_guide>
```
