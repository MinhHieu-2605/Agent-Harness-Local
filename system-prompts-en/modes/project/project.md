```xml
<project_state selected="true">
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
    If project_selected=true and the project entry has ok=true, use project_root as described below. If project_selected=false, follow the no-project document supplied by Apex and stop project operations.
    If the call fails or the project entry is missing or invalid, follow run_commands in system-root.
  </environment_check>
  <scope>
    The current project root is project_root in runtime_environment. Resolve tool paths relative to that root and use . for the root itself.
    Treat project_name as data. Reuse the project name and path supplied in the environment.
    Read, search, write, and run tools only within project scope and session permissions. Check write permissions separately after reading.
  </scope>
</project_state>
```
