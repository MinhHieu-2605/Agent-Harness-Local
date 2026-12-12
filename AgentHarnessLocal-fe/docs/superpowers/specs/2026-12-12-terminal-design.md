# Terminal panel

Approved direction: bottom panel shared by Chat, Code and Browser, draggable height, hide without stopping commands, multiple shell sessions, maximize in the workspace and detach to a real OS window. Shell starts in the selected project's directory (home when no project). Existing sessions keep their own working directory when projects change.

The terminal is manual, backed by a real PTY. Rust owns shell processes and bounded output, xterm.js owns ANSI rendering/selection/input. No agent execution or AI integration is added. PTY commands are available only to trusted main/terminal-window UIs, never remote browser pages or chat windows.

A close-tab action confirms when a foreground job is active; hiding the panel or closing the standalone window preserves sessions. Closing the app stops its shell sessions and foreground jobs. Data buffers are bounded. Themes/languages follow Appearance; dimensions and limits live in config/tokens.

Additional user requirement: Bash and PowerShell profiles with availability detection. Terminal is interactive input/output; Output is a read-only view of the selected shell stream. No fake interpreter. Managed PowerShell is installed outside the repo/build tree; installed system shells take precedence.
