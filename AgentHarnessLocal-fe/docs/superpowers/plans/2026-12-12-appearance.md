# Appearance Implementation Plan

**Goal:** Persist Light/Dark/System/Scheduled theme and English/Vietnamese UI preferences locally.
**Architecture:** Validated static preference DTO and pure time/theme helpers, one shared UI preference store using the existing native settings persistence queue, DOM effects for system media changes/schedule/locale and cross-window updates. Settings page owns the Appearance form; presentational controls receive values. Central English-to-Vietnamese catalog, preserving project names, paths and file contents.
**Decisions:** Existing dark/English defaults; scheduled day 07:00 and night 19:00 editable using device local time. Equal boundaries are invalid. Active settings apply immediately. Persist only changed keys so folder modes and other preferences survive. Browser fallback uses localStorage; native SQLite is authoritative in desktop.

- [x] Test validation, normal/overnight schedules, exact boundaries and translation fallback.
- [x] Implement preferences persistence/hydration, cross-window refresh and lifecycle cleanup.
- [x] Add light palette and Appearance controls, localized UI labels.
- [x] Verify live theme/system/time/language changes, persistence/restart and isolated native storage; build/package and update Desktop.
