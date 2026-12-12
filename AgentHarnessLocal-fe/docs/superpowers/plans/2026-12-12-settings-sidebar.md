# Settings Sidebar Implementation Plan

**Goal:** Add a searchable grouped Settings panel matching the reference layout.
**Architecture:** Static section metadata in config; presentational sidebar filters its local search. URL query selects the section and the Settings page heading. Reuse the existing panel container and resize mechanism. No chat content in Settings.
**Scope:** Application (General, Appearance, Models, Permissions, Keyboard shortcuts), Data & privacy (Storage), Apex Local (About). English labels, existing color/spacing tokens. This step builds navigation, not configuration forms.

- [x] Verify default and invalid section selection; grouped search and active item rendering.
- [x] Add section config, lookup utility, sidebar component and Settings heading.
- [x] Integrate Settings into existing panel; default open and independent close state.
- [x] Check search, selection, collapse/reopen and Home isolation in renderer; run tests/build and update Desktop package.
