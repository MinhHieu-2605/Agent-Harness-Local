# Streaming implementation
- [x] Add bounded UTF-8-safe SSE/NDJSON decoders and streamed HTTP body consumption; retain JSON compatibility fallback.
- [x] Keep request-scoped snapshots in Rust; target trusted UI webviews and coalesce event delivery.
- [x] Render active partial content/thinking, stop with authoritative snapshot, preserve interrupted responses and replace them on retry.
- [x] Persist interrupted native-owner snapshots with revision/parent checks; prevent stale preview duplication.
- [x] Validate 129 Node tests, 50 Rust tests and production FE build; read-only independent review found no important defect.
- [x] Package and atomically install Linux release without opening the app.
