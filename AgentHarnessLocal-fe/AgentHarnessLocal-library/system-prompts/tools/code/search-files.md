# Apex Local — Search project files (`search_files`)

```xml
<tool_guide name="search_files" level="3" branch="code">
  <purpose>
    Find a literal string in project files.
  </purpose>

  <usage_conditions>
    Locate matching files and lines before reading them in detail.
  </usage_conditions>

  <parameters>
    <parameter name="path" type="string" required="true">
      Directory path relative to the project root. Use "." for the root.
    </parameter>
    <parameter name="query" type="string" required="true">
      A nonempty, case-sensitive literal string.
    </parameter>
  </parameters>

  <call_format>
    Replace placeholders with actual values. Use the call form for the active mode.
    <native modes="standard code">
      {
        "name": "search_files",
        "arguments": {
          "path": "{path}",
          "query": "{query}"
        }
      }
    </native>
    <code_mode language="python">
      <signature>search_files(query, path=".", limit=12)</signature>
      In code_mode, path may refer to a file or directory. Limits are 200 results,
      2,000 files, 16 MiB of data, and 1 MiB per file.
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
    Each output line contains a path, a one-based line number, and matching text
    separated by colons.
    <code_mode language="python">
      A list of objects containing path, line, and text. Each text value contains up
      to 2,000 characters.
    </code_mode>
  </response_format>

  <constraints>
    Read only within the selected project. Skip protected locations. Native output is
    limited to 8 KiB. Search subdirectories up to 2,000 entries and 200 matching
    lines. Regular expressions are unsupported.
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
    <error condition="invalid_query">
      Make sure query is nonempty.
    </error>
    <error condition="partial_results">
      Narrow the directory or choose a more specific string.
    </error>
  </error_handling>

  <next_action>
    If the next tool’s guide has not been read this turn, request it through its catalog.
    <tool name="read_file" file="./read-file.md">
      Read the lines surrounding the match.
    </tool>
    <tool name="list_files" file="./list-files.md">
      Check the search scope when no matches appear.
    </tool>
    <completion>
      Limit conclusions to the scope actually searched.
    </completion>
  </next_action>
</tool_guide>
```
