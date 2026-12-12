# UI Frame Rate Implementation Plan
> For agentic workers: use superpowers:executing-plans inline.

**Goal:** Persisted30/60/120 FPS setting with real UI frame pacing.
**Architecture:** Config owns values/types; core owns pure callback queue; effects adapt native RAF and animation objects; props-only settings component; native storage/events propagate preference. Optional native WebKit feature enabled only in local UI.
**Tech Stack:** React/TypeScript, Web Animations, Tauri/Rust/WebKitGTK.
**Spec:** docs/superpowers/specs/2026-12-12-frame-rate-design.md

- [x] Test preference normalization/persistence, frame pacing at varied display rates, cancellation/reentrancy/idle/errors; implement config/core.
- [x] Add global UI scheduler and animation controller with cleanup/fallback, native optional feature API, and Appearance radio UI/i18n.
- [x] Native check real pacing, CSS animation rate, instant change, persistence/restart, standalone preferences, reduced motion and functional Terminal/browser.
- [x] Review, run appropriate checks, build Linux/deb and update Desktop binary atomically.

## Verification / review
- Independent code review found no Important/Critical issue; bounded scope excludes newly created script animations without a subsequent mutation/preference update (current UI source uses CSS animations).
-102 Node tests and28 Rust tests passed; includes callback pacing/cancellation, coalesced drag paints, CSS fallback cleanup, preference migration and stale bootstrap protection.
- Two dedicated native processes passed30/60/120 selection, native Animation.frameRate, unmodified animation duration, persistence across restart and live standalone Terminal synchronization.
- Measurements about30/60/62 callbacks per second for targets30/60/120. WebKit reports maximumFrameRate60 in this environment.120 is a configured upper limit, not a claim of120 physical frames.

- Full browser/terminal/storage native regression passed in two isolated processes. Linux production/deb built successfully; Desktop executable and packaged copy verified by SHA256. Running user app left open; restarting from Desktop loads the new version.
