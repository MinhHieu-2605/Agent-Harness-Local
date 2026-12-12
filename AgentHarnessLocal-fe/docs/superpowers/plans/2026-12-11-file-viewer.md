# Center File Viewer Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans inline, then one final review.

**Goal:** Open code from File or folder tree in the center, switching Chat/file tabs on the File/Folder toolbar.
**Architecture:** Native read-only file capabilities stay in Electron; core tracks open tabs and content requests; components render safe highlighted text with line numbers. Preserve mounted chat while hidden, and existing sidebar/tree state.
**Tech Stack:** Existing React/TypeScript/Electron; lowlight syntax AST rendered as React nodes, CSS tokens.
**Spec:** User request for central code reading and toolbar switching, read-only scope stated in commentary.

## Constraints
English UI, two local rules, no file writes or model placeholders. Only read a picked file or a file within a picked workspace. Keep first-class opaque workspace IDs, reject escapes/symlinks outside root, limit preview size and reject binary files. Existing user app stays running during packaging.

## Review Focus
- Duplicate basenames across projects must not share tabs.
- Slow reads/errors must not overwrite newly selected file or reopen closed tabs.
- Preserve chat drafts and file scroll when switching tabs.
- Never render file content as HTML or execute it.
- Cancel picker keeps current view; file permission/missing/large/binary failures show useful errors.

### Tasks
- [x] Test native UTF-8 reading, bounds, binary detection, root traversal/symlink rejection; implement fixed IPC and capability registry.
- [x] Test core tab lifecycle/races and filename-language mapping; implement file sources and state hook.
- [x] Add toolbar tabs and center read-only code pane with highlighting/line numbers; wire file picker/tree events.
- [x] Browser verification and final review, full tests/build/desktop smoke, package and update Desktop artifact.

## Ledger
No git metadata present; work in existing shared workspace. Use token-based native read APIs; no arbitrary absolute paths from renderer. Browser fallback keeps native File references/handles only for chosen files.

Review found no blocking security/race issue. Minor tree highlight sync corrected by selecting source project/path on file tab switches/close. Identical root names in separate projects retain distinct IDs, but relative path tooltips can still match (minor display limitation). Browser tested tree App.tsx → Code, 300-line scrollTop1440, Chat draft retained, return to Code and switch file tabs retain1440, closing last file returns Chat. Actual browser File input loaded two local fixture files and displayed correct JSON. Native OS file picker UI not automated; native filesystem capability tests are separate. Final package must load lazy CodeWindow chunk.

Final:50 tests and TS/Vite build pass; source/packaged Electron startup pass; ASAR byte-checked including lazy Code chunk/licenses; Desktop AppImage updated. Native UI click of Code not automated; browser UI plus native read tests cover the integration in separate layers.
