// Cấu hình giới hạn trình duyệt native; không chứa trạng thái thực thi.
pub const BROWSER_BOOKMARK_LIMIT:usize=200;
pub const BROWSER_BOOKMARK_TITLE_LIMIT:usize=160;
pub const BROWSER_FAVICON_SIZE:i32=32;
pub const BROWSER_FAVICON_CACHE_DIR:&str="browser-favicons";
pub const BROWSER_MIN_ZOOM:f64=0.05;
pub const BROWSER_MAX_ZOOM:f64=5.0;
// Terminal: IO và bộ nhớ được giới hạn độc lập renderer.
pub const TERMINAL_MAX_SESSIONS:usize=12;
pub const TERMINAL_BUFFER_BYTES:usize=1024*1024;
pub const TERMINAL_READ_BYTES:usize=64*1024;
pub const TERMINAL_INPUT_BYTES:usize=64*1024;
pub const TERMINAL_DEFAULT_COLS:u16=80;
pub const TERMINAL_DEFAULT_ROWS:u16=24;
pub const TERMINAL_MAX_COLS:u16=500;
pub const TERMINAL_MAX_ROWS:u16=300;
pub const TERMINAL_IO_RETRY_MS:u64=5;
pub const TERMINAL_READ_POLL_MS:i32=1000;
pub const TERMINAL_EXIT_POLL_MS:u64=100;
pub const TERMINAL_INPUT_TIMEOUT_MS:u64=2000;
pub const TERMINAL_MANAGED_PWSH:&str=".local/lib/agent-harness-local/tools/powershell/pwsh";

pub const TERMINAL_WINDOW_WIDTH:f64=1000.0;
pub const TERMINAL_WINDOW_HEIGHT:f64=540.0;
pub const TERMINAL_WINDOW_MIN_WIDTH:f64=480.0;
pub const TERMINAL_WINDOW_MIN_HEIGHT:f64=260.0;

// Shell chỉ hiện prompt sau khi renderer gửi kích thước PTY thật.
pub const TERMINAL_SHELL_GATE:&str="kill -STOP $$; exec \"$@\"";
pub const TERMINAL_SHELL_ATTACH_TIMEOUT_MS:u64=2000;

pub const UI_FRAME_RATE_FEATURE:&[u8]=b"WebAnimationsCustomFrameRate";

pub const UI_PREFER_60_FEATURE:&[u8]=b"PreferPageRenderingUpdatesNear60FPS";

// Kết nối model: chỉ dùng cho các phép thử do người dùng yêu cầu.
pub const MODEL_CONNECT_TIMEOUT_SECS:u64=5;
pub const MODEL_REQUEST_TIMEOUT_SECS:u64=60;
pub const MODEL_RESPONSE_BYTES:usize=1024*1024;
pub const MODEL_FIELD_LIMIT:usize=200;
pub const MODEL_URL_LIMIT:usize=2048;
pub const MODEL_API_KEY_LIMIT:usize=8192;
pub const MODEL_PROBE_TOKENS:u32=32;
pub const MODEL_PROBE_PROMPT:&str="Reply with OK only.";
pub const MODEL_ANTHROPIC_VERSION:&str="2023-06-01";
pub const MODEL_MAX_PROBES:usize=2;

// Chat một lượt: giới hạn độc lập với phép thử kết nối.
pub const MODEL_CHAT_CONTEXT_BYTES:usize=512*1024;
pub const MODEL_CHAT_MESSAGES:usize=200;
pub const MODEL_CHAT_TOKENS:u32=4096;
pub const MODEL_CHAT_THINKING_BUDGET:u32=1024;
pub const MODEL_CHAT_RESPONSE_BYTES:usize=4*1024*1024;
pub const MODEL_CHAT_MAX_JOBS:usize=2;

// Streaming: giới hạn record và gộp cập nhật IPC; không giả lập hiệu ứng gõ chữ.
pub const MODEL_CHAT_STREAM_FRAME_BYTES:usize=256*1024;
pub const MODEL_CHAT_STREAM_INTERVAL_MS:u64=16;

pub const TERMINAL_CODE_BYTES:usize=256*1024;

// Thanh cuộn nổi không tạo rãnh/viền trái của WebKitGTK. Chỉ áp dụng trong tiến trình app.
pub const NATIVE_OVERLAY_SCROLLING:&str="1";

// Box mới cho mỗi lần Run; nguồn dự án chỉ được đọc để tạo bản sao riêng.
pub const CODE_BOX_CACHE:&str=".cache/agent-harness-local/code-boxes";
pub const CODE_BOX_SNAPSHOT_BYTES:u64=2*1024*1024*1024;
pub const CODE_BOX_SNAPSHOT_ENTRIES:usize=200000;
pub const CODE_BOX_SNAPSHOT_DEPTH:usize=128;

pub const CODE_BOX_ORPHAN_GRACE_SECS:u64=86400;
