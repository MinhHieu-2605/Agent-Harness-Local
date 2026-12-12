# Chat toolbar

Implement the supplied screenshots in the existing English Electron UI. Right side of the File/Folder topbar gets a right-panel outline toggle; it shows/hides the current tree without resetting it. The chat header gets an overflow menu for the active chat: Rename, Pin/Unpin, Branch from chat, Copy submenu (text/Markdown), Open in new window, Archive, red Delete with confirmation, then a divided project group with Move to project and Remove from project. Hide chat actions until a session exists. Archive is reversible through an Archived section; archived sessions leave Recent/Pinned/Projects. Branch copies history and settings into an independent new session. A detached window uses a same-origin React portal, retaining live shared data and File references rather than serializing a stale copy. No backend/model execution is introduced.

## Approaches

Reuse the current props-driven menu/dialogs and core session hook. This preserves the two rules and single source of data. Separate duplicated session state or placeholder menu actions would produce inconsistent behavior, so those approaches are excluded. Keep current memory-only lifetime and existing English UI.
