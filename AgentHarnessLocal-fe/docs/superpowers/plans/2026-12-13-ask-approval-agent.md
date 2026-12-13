# Kế hoạch Ask approval

Global constraints: chỉ ask bật tools; không thao tác trước duyệt; owner/session/request/operation binding; không remote GUI, không dịch vụ cá nhân; không push/commit. FE theo 9 thư mục và giới hạn 300 dòng page/hook. Config ở config. Nền quyền hiện có phải được dùng, không bypass bằng prompt. Contract chung services/agent_types.rs và task briefs dưới đây.

1. Giao thức model (phạm vi riêng): agent_network/adapters/stream, official native tool protocols; tests fragmented SSE/NDJSON/tool-only reply. Không sửa pipeline chat thường.
2. Executor (phạm vi riêng): agent_tools + agent-filtered sandbox helper, preview/diff immutable, filesystem guards, real execution/output/cancellation tests. Không IPC ungated.
3. FE (phạm vi riêng): DTO/bridge/callback/persistence, cards/diff/status ✓/✕ keyboard/i18n/styles; no direct API in components, no auto approve/replay. Tests meaningful.
4. Điều phối (root): shared contracts; native runtime queue + approval response; chat mode system instructions and tool loop; cancellation, tool events persistence. Native fake-model end-to-end tests approval/rejection/stale/Stop. Review integration, build/test/package/install.

Progress: Contracts established; independent domains dispatched. No production tool execution enabled until native loop integration passes tests.


Hoàn tất các phần 1–4. Giao thức: 22 tests; executor: 12 tests; vòng lặp tích hợp: 11 tests; toàn bộ native: 122 đạt, frontend: 154 đạt. Reviewer độc lập xác nhận không còn actionable finding sau scoped fixes. Không commit/push, không mở app trên màn hình người dùng. Agent chỉ bật cho ask; assisted/full chưa tự gọi công cụ.
