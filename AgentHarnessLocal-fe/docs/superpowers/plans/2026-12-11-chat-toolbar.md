# Chat Toolbar Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans task by task.

**Goal:** Working right tree toggle and full active chat menu from the supplied reference.
**Architecture:** Session mutations in core, browser window lifecycle in effects, props-driven components and registered TSX icons. Detached chat renders via portal against the same hook data.
**Tech Stack:** Existing React, TypeScript, Electron, Node tests/Vite SSR.
**Spec:** docs/superpowers/specs/2026-12-11-chat-toolbar-design.md

## Constraints
English UI; token spacing (12px control inset); preserve Vietnamese layer comments and icon registry; no model placeholders or OS permission changes; no git repository available.

## Review Focus
- Archive/restore must preserve drafts, attachments and project; no lost sessions.
- Branch changes must not mutate original messages or attachments.
- Detached window targets original chat even when parent selection changes.
- Closing either child or parent must clean up listeners and child root.
- Cancel deletion and failed clipboard/window operations must retain data.

### Task 1: Panel toggle
- [x] Write SSR test and observe missing button failure.
- [x] Register panel-right TSX, add topbar toggle, preserve existing tree state.
### Task 2: Chat data/actions
- [x] Write failing core tests for branch/archive/restore and targeted actions.
- [x] Implement and verify core operations; filter sidebar groups, add Archived restore access.
### Task 3: Menu and detached window
- [x] Extend shared menu with submenu/group separator; add icons and active menu dialogs.
- [x] Implement copy text/Markdown and same-origin child portal lifecycle; allow only blank child windows in desktop.
- [x] Wire active actions and separate detached session context; test markup and browser behavior.
### Task 4: Delivery
- [x] Run all tests, TS/build, Electron smoke; inspect code changes.
- [x] Package AppImage and atomically update Desktop target. Preserve user's running app.


## Execution ledger

No git metadata is present; edits performed in the shared workspace. Panel test observed RED then GREEN. Core/action tests observed missing branchSession/ChatActions then GREEN. Review found accumulated parent closed listeners; a VM-backed Electron lifecycle regression test observed 2 versus 1 listeners, then passed after cleanup. Stable project action IDs prevent duplicate-name keys. Notices can be dismissed. Browser verified panel open/close (12px right gap), rename, branch, archive/restore, Copy submenu/Markdown success. Popup opened without an error message, but the host browser did not expose the child as an inspectable tab; end-to-end popup edits remain unverified. Core tests verify ID-bound callbacks and the desktop mock verifies safe window creation and cleanup.

Final: 35 tests pass; TS/Vite build and source/packaged Electron startup pass. ASAR dist/desktop byte-checked; Desktop AppImage atomically replaced. Popup interaction validation remains limited as recorded above.
