# Apex Local — Copy a file (`copy_file`)

```xml
<tool_guide name="copy_file" level="3" branch="code">
  <purpose>
    Copy a file to a new path within the project.
  </purpose>

  <usage_conditions>
    Duplicate a regular file in the same project without resending its contents.
  </usage_conditions>

  <parameters>
    <parameter name="source" type="string" required="true">
      Relative path to the source file.
    </parameter>
    <parameter name="destination" type="string" required="true">
      Relative path including the new destination filename.
    </parameter>
  </parameters>

  <call_format>
    Replace placeholders with actual values. Use the call form for the active mode.
    <native modes="standard code">
      {
        "name": "copy_file",
        "arguments": {
          "source": "{source}",
          "destination": "{destination}"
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
    The output field contains a JSON string. Check destination and bytesCopied to
    verify the target and byte count.
  </response_format>

  <constraints>
    Stay within the selected project. Wait for approval when required.
    The destination must be new and its parent directory must exist.
  </constraints>

  <error_handling>
    The condition labels describe situations. Match them against the actual Apex
    response.
    <error condition="destination_exists">
      Preserve the existing file and check the requested destination name.
    </error>
    <error condition="missing_parent">
      Check the destination directory.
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
    <tool name="list_files" file="./list-files.md">
      Check the source and destination names.
    </tool>
    <tool name="create_directory" file="./create-directory.md">
      Create the parent directory if needed.
    </tool>
    <completion>
      Check the destination path against the request.
    </completion>
  </next_action>
</tool_guide>
```
