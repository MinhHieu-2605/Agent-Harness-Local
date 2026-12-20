```xml
<approval_mode id="assisted">
  <environment_check>
    If runtime_environment is missing or the current approval_mode is unclear, call check_environment as directed in system-root.
    <call_format><command name="check_environment" arguments="{}"/></call_format>
    <response_format>
      <field name="status">succeeded when the check completes or error when the call fails.</field>
      <field name="environment">Session details. approval_mode gives the current value.</field>
      <field name="loaded">Status of the four documents: mode, project, approval, and analysis. A failed item has ok=false and a code.</field>
    </response_format>
    Use the approval_mode confirmed by Apex. If a document or the call fails, follow run_commands in system-root.
  </environment_check>
  <rules>
    You may read, list, and search project files within the session scope.
    Creating directories, writing, editing, copying, and run_command are allowed within session scope. Each deletion requires approval.
    code_mode may read a project snapshot in its sandbox. Use write tools under the permissions above for project changes.
    When Apex requests approval, wait for the decision before dependent steps. Respect denials and the access scope.
  </rules>
</approval_mode>
```
