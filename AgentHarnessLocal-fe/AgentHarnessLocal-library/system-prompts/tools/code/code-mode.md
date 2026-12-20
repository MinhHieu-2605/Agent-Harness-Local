```xml
<tool_guide name="code_mode" level="3" branch="code">
  <purpose>Run Python or Java to inspect and process a project snapshot.</purpose>
  <usage_conditions>Available only in Code Mode with a project selected.</usage_conditions>
  <parameters>
    <parameter name="language" type="string" required="true">Choose python or java.</parameter>
    <parameter name="code" type="string" required="true">Nonempty executable source without NUL characters or Markdown fences.</parameter>
  </parameters>
  <call_format><native modes="code">
      <command name="code_mode">
        <argument name="language" type="string" required="true"/>
        <argument name="code" type="string" required="true"/>
      </command>
      Call the function through the connection tool interface, passing the declared values in arguments.
    </native> Python provides list_files(path=".", limit=40), search_files(query, path=".", limit=12), read_file(path, start_line=1, end_line=None), and parallel(*calls) for up to 16 zero-argument functions. For Java, supply a single source file with public static void main(String[] args), read /workspace with java.nio.file, and print with System.out.println. Java requires JDK 17 or later.</call_format>
  <response_format>
    Returned fields depend on the result. A failure or denial may omit output or exitCode.
    <fields>
      <field name="status" type="string">Execution status.</field>
      <field name="output" type="string, when present">Program output.</field>
      <field name="exitCode" type="integer or null, when present">Process exit code.</field>
      <field name="projectFilesChanged" type="boolean, when present">false indicates that the original project was left untouched.</field>
      <field name="fallbackMode" type="string, when present">Mode selected by Apex after a failure.</field>
      <field name="error" type="string, when present">Error details.</field>
      <field name="guidance" type="string, when present">Guidance when execution succeeds with empty output.</field>
    </fields>
  </response_format>
  <constraints>The sandbox is offline and the snapshot is read-only. Limits are 16 KiB of source, 4 KiB of output, and 12 seconds. Use dedicated tools for web access and project changes under the session's permissions.</constraints>
  <error_handling>Read the error. Correct a Python syntax error once if Apex allows it. If Apex switches modes, follow the mode instructions and retain confirmed results. Respect cancellations and denials.</error_handling>
  <next_action>Check output. If empty, adjust the approach and print the result. Read the file with the direct tool before edit_file.</next_action>
</tool_guide>
```
