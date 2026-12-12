# Per-run Linux code sandbox
User requires a real separate box: each Run gets a fresh project copy; completion/Stop removes the box and retains only output/exit status. No write-back to the project. Existing inline result/collapse behavior stays.

Implementation:
1. `services/code_sandbox.rs` constructs a private 0700 directory in the app cache on home storage, copies regular project files with new inodes (no hardlinks), preserves safe project symlinks without following external links, and supplies writable `/workspace`. Independent chats get an empty workspace, never a home snapshot. Source project is not mounted into the sandbox.
2. Bubblewrap starts a fresh user/PID/mount/network/IPC/UTS namespace, drops caps, creates private home/tmp/proc/dev, clears inherited environment, mounts system runtimes read-only and binds only the private project copy for writes. Missing/unavailable sandbox fails closed; no host execution fallback.
3. `terminal_run.rs` writes the snippet inside the copy and launches Python/Bash/PowerShell/Node inside the box via existing gated PTY. Runtime files are mounted read-only; JS imports resolve in copied project. UI says Sandbox/Preparing box.
4. Session-owned cleanup guard runs on native process exit/Stop/close, independently of UI output polling. Core keeps bounded output/exit status and releases PTY as before. Stale boxes from dead app instances are cleaned on later startup.
5. Regression checks: original files remain unchanged, writes land only in copy, host home/environment/neighbor sentinels are inaccessible, runs have isolated state/network, supported runtimes work, Stop/exit remove directories, output survives cleanup, malformed/unsupported inputs do not create boxes. No visible app windows during checks.

The sandbox shares the host kernel; this is namespace/filesystem isolation, not a virtual machine. Network is separate/offline by default. Existing project dependencies are copied; no automatic package installation.

Completed verification: 145 frontend tests, 62 native tests, TypeScript/Vite build. Real Python/Bash/PowerShell/Node execution, automatic cleanup including chmod-locked directories, fresh copies, network isolation, and concurrent parent-symlink replacement regression passed. Independent read-only code review approved after pinning snapshot directory descriptors.
