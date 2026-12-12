# Real chat API and independent Terminal paste fix

User authorized real model chat using saved connections, preserving earlier scope exclusions for agent/tool execution. Initial baseline was non-streaming. Superseded by [real streaming chat](2026-12-12-chat-streaming.md): one explicit user turn and full saved text history with progressive response updates. UTF-8/code attachments are included from their persisted bytes; unsupported binary input is rejected before consuming the draft.

A per-session native lease is acquired before the draft is consumed; it snapshots the configured endpoint and Thinking choice. The renderer persists the outgoing user message before chat_generate reads history. Rust uses async reqwest and a cancellation receiver so Stop drops the HTTP request. The lease remains held until the assistant response has passed the existing revision-aware storage queue. Failure/cancel leaves an unanswered user turn and explicit Retry, without duplicate user messages or automatic network retries.

Main/detached UI observes native jobs through refresh-on-event; replies are routed to their original session. Closed/reloaded owner windows and deleted sessions cancel their jobs. Native API resolves keys from the local store, and broadcasts only sanitized job IDs/owners. HTTP/status errors map to fixed messages. Output is text, never evaluated or executed. Thinking support follows each server's capabilities; unsupported off/effort reports a clear error rather than silently enabling provider-default reasoning.

Separate user-reported Terminal paste issue: Linux WebKit clipboard restrictions require native GTK clipboard IPC. User key gestures reach xterm.paste; readonly/exited/disposed guards and Ctrl+C interrupt behavior remain intact.

User explicitly forbids GUI popups/focus stealing: all verification is background Node/Rust/loopback HTTP tests and build checks. No real model key/provider is used in automated tests.
