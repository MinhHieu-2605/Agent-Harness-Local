# Apex Local — Run code in a sandbox (`code_mode`)

```xml
<tool_guide name="code_mode" level="3" branch="code">
  <purpose>
    Write and run code in an isolated environment to process data and coordinate
    multiple operations.
  </purpose>

  <usage_conditions>
    In Code Mode, write code to inspect and process a read-only snapshot of the
    selected project.
  </usage_conditions>

  <parameters>
    <parameter name="language" type="string" required="true">
      Choose python or java.
    </parameter>
    <parameter name="code" type="string" required="true">
      Provide nonempty executable source without Markdown fences or NUL characters.
    </parameter>
  </parameters>

  <call_format>
    Replace placeholders with actual values. Use the call form for the active mode.
    <native modes="code">
      {
        "name": "code_mode",
        "arguments": {
          "language": "{language}",
          "code": "{code}"
        }
      }
    </native>
    In Python, use list_files, search_files, read_file, and print. parallel(*calls)
    accepts up to 16 zero-argument functions for independent tasks and returns results
    in input order.
    For Java, provide one source file with public static void main(String[] args). Use
    java.nio.file to read /workspace and System.out.println for output. Requires JDK
    17 or later.
  </call_format>

  <response_format>
    <native>
      {
        "status": "succeeded",
        "output": "{output}",
        "exitCode": 0,
        "projectFilesChanged": false
      }
    </native>
    Read output and exitCode. projectFilesChanged is always false. If output is empty,
    check guidance. If fallbackMode is standard, continue in Standard Mode.
  </response_format>

  <constraints>
    The sandbox is offline. Limits are 16 KiB of code, 4 KiB of output, and 12 seconds
    of runtime. Call web and write tools outside the sandbox under the session's
    permissions.
  </constraints>

  <error_handling>
    The condition labels describe situations. Match them against the actual Apex
    response.
    <error condition="syntax_error">
      For Python syntax errors, correct the code and retry once if Apex permits.
    </error>
    <error condition="empty_output">
      Print the required results. Do not repeat a script that produced no output.
    </error>
    <error condition="fallback">
      Follow the fallback instructions in ../../modes/code-mode.md. Explain the reason
      once, retain confirmed results, and continue the remaining work.
    </error>
    <error condition="cancelled">
      Stop when the user cancels. Never switch modes to bypass permissions.
    </error>
  </error_handling>

  <next_action>
    If the next tool’s guide has not been read this turn, request it through its catalog.
    <tool name="list_files" file="./list-files.md">
      Look up the Python directory listing function signature.
    </tool>
    <tool name="search_files" file="./search-files.md">
      Look up the text search function.
    </tool>
    <tool name="read_file" file="./read-file.md">
      Read the details. Call the native tool before editing the actual file.
    </tool>
    <completion>
      Check the printed results against the request. Do not report changes to the
      actual project.
    </completion>
  </next_action>
</tool_guide>
```
