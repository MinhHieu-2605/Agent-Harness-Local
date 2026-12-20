```xml
<project_state selected="false">
  <purpose>Determine the working scope from the project selected in Apex.</purpose>
  <environment_check>
    Call check_environment as directed in system-root if the user reports a project state that differs from the current context, if the state is unclear, or if runtime_environment is missing. Wait for the result before using project tools.
    <call_format><command name="check_environment" arguments="{}"/></call_format>
    <response_format>
      <field name="status">succeeded when the check completes, or error when the call fails.</field>
      <field name="environment">project_selected indicates whether Apex has a selected project. project_root gives its root when a project is selected.</field>
      <field name="loaded">Find the entry with item=project and check file and ok. A failed entry has ok=false and includes code.</field>
    </response_format>
    Use the project state reported by Apex. Treat the user's statement as a reason to recheck.
    If project_selected=false and the project entry has ok=true, follow the scope below. If project_selected=true, use the confirmed project_root and follow the project scope in system-root.
    If the call fails or the project entry is missing or invalid, follow run_commands in system-root.
  </environment_check>
  <scope>
    No project is selected. Skip project file, project command, and code_mode tools.
    If the task requires a project, ask the user to select one. For tasks independent of a project, use suitable tools such as web tools.
    record_intent is available for recording the request. It grants no permissions and makes no project changes.
  </scope>
</project_state>
```
