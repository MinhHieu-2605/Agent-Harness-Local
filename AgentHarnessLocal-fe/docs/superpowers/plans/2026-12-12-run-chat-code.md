# Inline code execution — final scope
User requests an explicit Run icon with real execution, then changes presentation to a collapsible result under the code rather than the app Terminal. Code also collapses independently. Keep user-message footer hover/focus behavior.

- [x] Hover-only footer with 12px nearby region, keyboard focus and touch fallback; preserve layout height.
- [x] Existing PTY service runs Python/Bash/PowerShell/JavaScript in a new private run. Native cwd comes from the saved chat folderId; core flushes pending session edits first.
- [x] Dedicated CodeRuns native manager and trusted main/chat commands isolate runs from formal Terminal tabs. Per-owner epochs prevent late creation after window close/reload.
- [x] Private script files, argument-safe launchers, actual stdout/stderr and exit code. JavaScript temporary hidden file in project root provides CJS/ESM imports; remove on completion, Stop or close. No automatic dependency install.
- [x] Code and output collapse independently. Output uses existing xterm effect; Stop kills the real process. React StrictMode cleanup replay preserves live runs; real unmount closes them.
- [x] Completed output is cached with a 1 MiB limit in core after draining late bytes. Native process/slot is released; cached result replays after collapse. Collapsed result polling drains even when exit code was already observed.
- [x] Node and Rust checks cover explicit-only execution, save-before-run, real PTY cwd/output/exit/cleanup, all supported runtimes and JavaScript imports, safe replay and StrictMode cleanup.
- [x] Package/install Linux without opening app windows.
