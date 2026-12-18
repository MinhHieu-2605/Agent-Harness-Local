# Apex Local — Edit a text range (`edit_file`)

```xml
<tool_guide name="edit_file" level="3" branch="code">
  <purpose>
    Replace a specific passage in an existing file.
  </purpose>

  <usage_conditions>
    Call the native read_file tool on this file in the current turn. Locate the
    replacement using the latest text.
  </usage_conditions>

  <parameters>
    <parameter name="path" type="string" required="true">
      Relative file path within the selected project.
    </parameter>
    <parameter name="old_string" type="string" required="true">
      Nonempty original text. Preserve whitespace and omit line numbers added by the
      tool.
    </parameter>
    <parameter name="new_string" type="string" required="true">
      Replacement text. An empty string removes the matched passage.
    </parameter>
    <parameter name="replace_all" type="boolean" required="false">
      Defaults to false. Set to true only to replace every occurrence.
    </parameter>
  </parameters>

  <call_format>
    Replace placeholders with actual values. Use the call form for the active mode.
    <native modes="standard code">
      {
        "name": "edit_file",
        "arguments": {
          "path": "{path}",
          "old_string": "{old_string}",
          "new_string": "{new_string}"
        }
      }
    </native>
    Add optional fields to arguments only when needed. Use the declared data types.
  </call_format>

  <response_format>
    <native>
      {
        "status": "succeeded",
        "changed": true,
        "verified": true,
        "path": "{path}",
        "output": "File edited and verified."
      }
    </native>
    Check verified and changed after an edit. If outcome is unchanged, the content
    already matches. Do not repeat the edit.
  </response_format>

  <constraints>
    Stay within the selected project. Wait for approval when required. Exclude NUL
    characters. The edited file must be at most 1 MiB.
  </constraints>

  <error_handling>
    The condition labels describe situations. Match them against the actual Apex
    response.
    <error condition="edit_text_not_found">
      Read the range suggested by nextTool and choose new source text. Do not resubmit
      the rejected passage.
    </error>
    <error condition="ambiguous_match">
      Include enough surrounding text to identify a unique match.
    </error>
    <error condition="verification_failed">
      Read the file again before deciding whether another edit is necessary.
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
    <tool name="read_file" file="./read-file.md">
      Read again before the next edit or when the result is unclear.
    </tool>
    <completion>
      Confirm verification or identify the step that remains unverified.
    </completion>
  </next_action>
</tool_guide>
```
