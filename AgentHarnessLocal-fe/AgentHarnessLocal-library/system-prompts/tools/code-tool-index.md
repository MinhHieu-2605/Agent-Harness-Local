# Apex Local — Code tool index

```xml
<tool_index level="2" branch="code">
  <core_directive>
    Choose by purpose. Copy the exact name attribute from a tool entry.
    Before first use in this turn, request the guide and wait for success.
    Reuse guides read in this turn. Failed lookups do not count.
    native_modes lists direct call modes. sdk="python" identifies helpers inside code_mode.
    Without a selected project, only record_intent is available in this branch.
  </core_directive>

  <project_read>
    ## Read and search the project

    <tool name="list_files" file="./code/list-files.md" native_modes="standard code" sdk="python">
      List the immediate files and subdirectories of a directory.
    </tool>

    <tool name="search_files" file="./code/search-files.md" native_modes="standard code" sdk="python">
      Find a literal string in project files.
    </tool>

    <tool name="read_file" file="./code/read-file.md" native_modes="standard code" sdk="python">
      Read a whole file or a range of lines.
    </tool>
  </project_read>

  <project_management>
    ## Manage files and directories

    <tool name="create_directory" file="./code/create-directory.md" native_modes="standard code">
      Create a directory in the project.
    </tool>

    <tool name="write_file" file="./code/write-file.md" native_modes="standard code">
      Create a file or replace all contents of an existing file.
    </tool>

    <tool name="edit_file" file="./code/edit-file.md" native_modes="standard code">
      Replace a specific passage in an existing file.
    </tool>

    <tool name="copy_file" file="./code/copy-file.md" native_modes="standard code">
      Copy a file to a new path within the project.
    </tool>

    <tool name="delete_file" file="./code/delete-file.md" native_modes="standard code">
      Delete an existing project file.
    </tool>
  </project_management>

  <execution>
    ## Run code and commands

    <tool name="run_command" file="./code/run-command.md" native_modes="standard code">
      Run a shell command on a project copy in an isolated offline environment.
    </tool>

    <tool name="code_mode" file="./code/code-mode.md" native_modes="code">
      Write and run code in an isolated environment to process data and coordinate
      multiple operations.
    </tool>
  </execution>

  <orchestration>
    ## Coordinate tasks

    <tool name="record_intent" file="./code/record-intent.md" native_modes="standard code">
      Record the goal, target, constraints, deliverable, and next action.
    </tool>
  </orchestration>

  <guide_request>
    <command>{"name":"read_tool_guide","arguments":{"branch":"code","tool":"{tool}"}}</command>
    <instruction>Replace {tool} with the tool name. Omit file paths, tag names, and level.</instruction>
  </guide_request>
</tool_index>
```
