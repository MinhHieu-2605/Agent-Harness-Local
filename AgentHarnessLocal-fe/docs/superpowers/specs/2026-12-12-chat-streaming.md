# Real streaming chat
User requests progressive responses rather than waiting for the complete model response. Extend the existing single-turn chat path; retain its saved configuration, validation, cancellation and lease protection. No agent/tools scope.

Rust requests stream:true and incrementally decodes OpenAI-compatible/Anthropic SSE and Ollama NDJSON. Buffer raw UTF-8 until complete records, bound input/output, require a valid completion marker and publish snapshots only to trusted main/chat webviews. Coalesce UI events to 16 ms while keeping every delta in the runtime. Include session/request/sequence IDs. Plain JSON remains a compatibility fallback.

UI previews only the matching active request; ignore stale sequences. Keep partial text/thinking on Stop/error and replace it on Retry without repeating the user message. Keep the native lease until persistence completes. On native owner close, atomically cancel/remove jobs and persist snapshots with parent-message and revision checks. Never overwrite a completed answer or resurrect deleted sessions.

Validation: byte-fragmented multilingual SSE, protocol completion/thinking/error records, delayed real HTTP streaming before completion, stop snapshot/lease, guarded partial storage, controller preview/stale routing/stop/retry and existing complete suites. Background checks only; never open app windows or steal user focus.

Updated 2026-12-13: user removes the total chat generation deadline. No request timeout/read timeout or lease age expiry. Keep explicit Stop, ownership/session cleanup and release-after-save; connection establishment remains bounded separately. Regression test advances Tokio time by 600 seconds on a real open SSE connection, verifies it is not cancelled, then completes the stream.
