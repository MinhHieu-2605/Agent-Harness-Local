```xml
<tool_index level="2" branch="code">
  <core_directive>
    Choose a listed tool. To open its guide, call read_tool_guide with branch="code" and the exact tool name. Follow the guide to run the tool.
    native_modes lists direct modes. sdk="python" marks code_mode helpers. Without a project, only record_intent is available.
  </core_directive>
  <project_read>
    <tool name="list_files" file="./tools/list-files.md" native_modes="standard code" sdk="python">List the immediate entries in a project directory.</tool>
    <tool name="search_files" file="./tools/search-files.md" native_modes="standard code" sdk="python">Find a string in project files.</tool>
    <tool name="read_file" file="./tools/read-file.md" native_modes="standard code" sdk="python">Read a file or a range of lines.</tool>
  </project_read>
  <project_management>
    <tool name="create_directory" file="./tools/create-directory.md" native_modes="standard code">Create a project directory.</tool>
    <tool name="write_file" file="./tools/write-file.md" native_modes="standard code">Create a file or replace its entire contents.</tool>
    <tool name="edit_file" file="./tools/edit-file.md" native_modes="standard code">Replace a specific passage in a file.</tool>
    <tool name="copy_file" file="./tools/copy-file.md" native_modes="standard code">Copy a file to a new path in the project.</tool>
    <tool name="delete_file" file="./tools/delete-file.md" native_modes="standard code">Delete a project file.</tool>
  </project_management>
  <execution>
    <tool name="run_command" file="./tools/run-command.md" native_modes="standard code">Run a command in an isolated offline project copy.</tool>
    <tool name="code_mode" file="./tools/code-mode.md" native_modes="code">Run Python or Java in a read-only project snapshot sandbox.</tool>
  </execution>
  <orchestration>
    <tool name="record_intent" file="./tools/record-intent.md" native_modes="standard code">Record the goal, constraints, and deliverable.</tool>
  </orchestration>
  <guide_request>
    <purpose>Read the selected tool guide.</purpose>
    <call_format>
      <command name="read_tool_guide">
        <argument name="branch" type="string" required="true" value="code"/>
        <argument name="tool" type="string" required="true">Use the exact name attribute.</argument>
      </command>
    </call_format>
    <response_format>
      <field name="status">succeeded, already_read, or error.</field>
      <field name="document" when="succeeded">name, path, and content of the selected guide.</field>
      <field name="code" when="error">Error code.</field>
      <field name="invalid_fields" when="error">Affected fields.</field>
      <field name="correction" when="error">How to correct the current error.</field>
    </response_format>
    <instruction>succeeded → read document.content, then call the tool. already_read → reuse this turn’s guide. error → follow lookup_handling.</instruction>
  </guide_request>
</tool_index>
```
