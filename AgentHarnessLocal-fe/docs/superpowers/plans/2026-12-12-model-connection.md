# Model connection backend plan

- [x] Add failing Rust contract tests for adapters, exact manual IDs and safe errors.
- [x] Implement validation, bounded HTTP, metadata and model probes in approved services tree.
- [x] Expose only two fixed commands to trusted app windows.
- [x] Connect Test connection/Test model to forms through API callbacks and native bridge.
- [x] Translate feedback and invalidate stale requests/results on draft changes.
- [x] Review backend and UI; fix stale feedback on A → B → A edits.
- [x] Finish headless checks and update Linux Desktop package without launching windows.

Validation:118 Node tests and37 Rust tests passed. Rust tests issue real HTTP requests to isolated loopback fixtures for all three adapters, exact manually entered IDs, auth, malformed success, redirects, response bounds, read timeout and explicit token-parameter fallback. Release/deb built; installed binary SHA256 verified; no GUI windows or real provider requests were opened by testing.
