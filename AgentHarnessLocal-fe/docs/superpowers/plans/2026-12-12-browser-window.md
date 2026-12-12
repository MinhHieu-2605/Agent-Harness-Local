# Integrated Browser Workspace

**Goal:** A real Linux browser integrated directly in the center workspace, alongside Chat/Code. Desktop content fills the workspace. An explicit icon detaches the browser into a rounded standalone window; Return to app and the window close button dock all tabs back without discarding history.

## Layout and viewport
- `BrowserChrome` owns the full-size tab strip, address/search field, navigation, site information and bookmarks. It stays above the canvas in both embedded and standalone layouts.
- Desktop follows available workspace dimensions. Tablet (768 × 1024) and Mobile (390 × 844), or custom input dimensions, keep their logical CSS viewport and uniformly fit only the website area into the canvas.
- `useBrowserViewport` measures the content area after toolbar layout. Native bounds use physical display pixels; WebKit zoom preserves the logical website dimensions. Static presets and limits remain in FE/native config; styling uses tokens.
- The standalone chrome has explicit minimize/maximize/close icons. Transparent native background plus root clipping provides rounded corners; maximized windows fill the screen.

## Ownership and lifecycle
- Each tab has a separate remote WebKit webview with independent history. Remote content cannot invoke trusted chat/file APIs.
- Native session ownership is explicit. Detach reparents all pages; dock shows/unminimizes the main window and emits the handoff event. The old chrome is destroyed only after the main canvas acknowledges its bounds through a GTK event-loop fence.
- Main close while detached flushes data and hides the main window, retaining a docking target. Standalone close and OS close dock back. Native visibility is reconciled with the desired DOM viewport so repeated detach/dock does not leave the page hidden.
- No session mutex is held across native reparent/close calls, because favicon notifications may arrive during GTK operations.

## Website identity and persistence
- WebKit reads each website's real favicon, caches it privately in the application cache and sends a bounded PNG to the trusted UI. Missing/invalid images fall back to a generic globe.
- Bookmarks use the existing Rust/SQLite settings and survive process restart. The standalone UI receives preferences and bookmarks, never chat bodies or file access.

## Verification
- Full embedded desktop viewport, responsive tablet/mobile CSS dimensions from website JS, real local and HTTPS browsing, actual Gemini favicon, tab/history preservation, app overlays and route switches.
- Hidden main window recovery, closing the main window while detached, toolbar return, custom close button, OS close, repeated detach/dock, blank browser handoff and private IPC rejection.
- Rounded native pixels, bookmark add/remove/open/restart, TypeScript/Vite build, Node tests, Rust tests and Linux package checksums before Desktop delivery.
