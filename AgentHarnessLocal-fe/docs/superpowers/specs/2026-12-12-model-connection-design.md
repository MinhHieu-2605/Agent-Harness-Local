# Model connection backend — approved narrow scope

Use the Rust commands/services/models tree approved by the user. Implement only explicit Test connection and Test model actions through trusted native IPC. Keep existing local configuration storage; do not add chat integration, streaming UI, an agent loop, tools, model installation or automatic model selection.

Connections accept manual LAN/cloud base URLs and authentication. OpenAI-compatible, Ollama and Anthropic adapters build and validate their own JSON. Test connection validates metadata; Test model makes one short bounded inference request with the exact manually entered ID. Requests are never triggered by rendering or saving. Unknown protocols return an explicit unsupported-format error.

The backend validates input independently, uses strict TLS, no automatic redirects/proxy, request/body/concurrency limits from config.rs, and safe error codes without response-body/key reflection. OpenAI max_tokens compatibility fallback occurs only for an explicit rejected-parameter response. The renderer displays transient status and latency; editing fields invalidates previous attempts/results. Native HTTP work runs off the UI thread.

Validation is headless: Node tests and Rust loopback HTTP fixtures. Do not open the desktop app or GUI smoke windows, per the user's instruction. No real provider or personal credential is used by automated checks.
