# Shared UI motion
FPS already controls update cadence. User now requested actual movement when opening windows/functions. Add independent Appearance Motion full/reduced/off (defaultfull), persisted and shared with trusted windows. Full uses subtle180ms ease-out, reduced uses short opacity fades, off is immediate; OS reduced-motion overrides full.

Use shared effects for panel presence/inert state, route entry, dialog entry and noninteractive exit snapshots. Native popovers use starting-style/discrete display+overlay transitions when supported. Grid width transitions align panel layout; manual resizing remains direct. Register programmatic motion with the FPS controller. Keep native browser hidden through overlay exits. No changes to OS/window-manager animations or page website content.

Alternatives: FPS alone does not add transitions; per-component animation code duplicates configuration. Central CSS/effects provides the requested common behavior and preserves actions, focus, IO and data.
