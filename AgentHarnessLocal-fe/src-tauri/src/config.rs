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
pub const SSH_PASSWORD_MAX_BYTES: usize = 1024;
pub const SSH_PROMPT_TAIL_BYTES: usize = 128;
pub const SSH_FILE_MAX_BYTES: usize = 1024 * 1024;
pub const SSH_FILE_MAX_LINES: usize = 20_000;
pub const SSH_FOLDER_MAX_ENTRIES: usize = 10_000;
pub const SSH_FOLDER_MAX_REQUESTS: u32 = 4;
pub const SSH_FOLDER_MAX_PAGES: u32 = 512;
pub const SSH_FOLDER_MAX_PACKET: usize = 1024 * 1024;
pub const SSH_FOLDER_TIMEOUT: &str = "10s";
pub const SSH_NAME_MAX_CHARS: usize = 80;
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
pub const MODEL_TOOL_PROBE_TOKENS:u32=96;
pub const MODEL_PROBE_PROMPT:&str="Reply with OK only.";
pub const MODEL_ANTHROPIC_VERSION:&str="2023-06-01";
pub const MODEL_MAX_PROBES:usize=2;

// Chat một lượt: giới hạn độc lập với phép thử kết nối.
pub const MODEL_CHAT_CONTEXT_BYTES:usize=512*1024;
pub const MODEL_CHAT_MESSAGES:usize=200;
pub const CHAT_COMPACT_TRIGGER_BYTES: usize = 20 * 1024;
pub const COLAB_CHAT_COMPACT_TRIGGER_BYTES: usize = 12 * 1024;
pub const CHAT_COMPACT_TRIGGER_MESSAGES: usize = 48;
pub const CHAT_COMPACT_RECENT_BYTES: usize = 8 * 1024;
pub const CHAT_COMPACT_RECENT_MESSAGES: usize = 12;
pub const CHAT_COMPACT_BATCH_BYTES: usize = 6 * 1024;
pub const CHAT_COMPACT_EXCERPT_BYTES: usize = 1536;
pub const CHAT_COMPACT_SUMMARY_BYTES: usize = 3 * 1024;
pub const CHAT_COMPACT_OUTPUT_TOKENS: u32 = 768;
pub const MODEL_CHAT_TOKENS:u32=4096;
pub const MODEL_CHAT_THINKING_BUDGET:u32=1024;
pub const MODEL_RECOVERY_LIMIT:usize=3;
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
pub const COLAB_MCP_CACHE: &str = "agent-harness-local/colab-mcp";
pub const COLAB_MCP_PACKAGE: &str =
    "git+https://github.com/googlecolab/colab-mcp@b9ab3899e0f1fa493390b1fd6d54aa2e464ecdf1";
pub const COLAB_MCP_CONNECT_SECS: u64 = 60;
pub const COLAB_AGENT_PAYLOAD_BYTES: usize = 192 * 1024;
pub const COLAB_AGENT_INPUT_TOKENS: u32 = 12_288;
pub const COLAB_AGENT_TOOL_TEXT_BYTES: usize = 8 * 1024;
pub const CODE_BOX_SNAPSHOT_BYTES:u64=2*1024*1024*1024;
pub const CODE_BOX_SNAPSHOT_ENTRIES:usize=200000;
pub const CODE_BOX_SNAPSHOT_DEPTH:usize=128;

pub const CODE_BOX_ORPHAN_GRACE_SECS:u64=86400;

// Nền quyền agent: mọi mode đều giới hạn trong dự án và box offline.
pub const AGENT_APPROVAL_MODES:[&str;3]=["ask","assisted","full"];
pub const AGENT_PERMISSION_TICKETS:usize=128;
pub const AGENT_PERMISSION_OWNER_BYTES:usize=128;
pub const AGENT_PERMISSION_PATH_BYTES:usize=4096;
pub const AGENT_PERMISSION_PATH_DEPTH:usize=128;
pub const AGENT_PROTECTED_NAMES:[&str;10]=[".git",".ssh",".gnupg",".aws",".azure",".kube",".env","id_rsa","id_ed25519","credentials"];
pub const AGENT_PROTECTED_SUFFIXES:[&str;2]=[".pem",".key"];
pub const AGENT_BOX_LANGUAGES:[&str;11]=["python","py","bash","sh","shell","powershell","ps1","pwsh","javascript","js","node"];

// Agent ask: giới hạn dữ liệu; không đặt timeout tổng cho lệnh người dùng.
pub const AGENT_TOOL_CONTENT_BYTES:usize=1024*1024;
pub const AGENT_TOOL_OUTPUT_BYTES:usize=256*1024;
pub const AGENT_LOOKUP_OUTPUT_BYTES: usize = 8 * 1024;
pub const CODE_MODE_SOURCE_BYTES: usize = 16 * 1024;
pub const CODE_MODE_OUTPUT_BYTES: usize = 4 * 1024;
pub const CODE_MODE_TRACE_LIMIT: u16 = 48;
pub const CODE_MODE_TRACE_BYTES: u64 = 96 * 1024;
pub const CODE_MODE_TIMEOUT_SECS: u64 = 12;
pub const CODE_MODE_MEMORY_BYTES: u64 = 512 * 1024 * 1024;
pub const CODE_MODE_JAVA_MEMORY_BYTES: u64 = 1024 * 1024 * 1024;
pub const CODE_MODE_LOCAL_JDK: &str = ".local/lib/agent-harness-local/jdk";
pub const CODE_MODE_JAVA_OPTIONS: &[&str] = &[
    "-Xmx128m", "-Xss512k", "-XX:+UseSerialGC", "-XX:-UseCompressedClassPointers",
    "-XX:MaxMetaspaceSize=96m", "-XX:ReservedCodeCacheSize=32m", "-XX:ActiveProcessorCount=2",
    "-XX:-UsePerfData", "--class-path", "/run/apex-runtime", "--source", "17",
];
pub const CODE_MODE_TEMP_BYTES: u64 = 16 * 1024 * 1024;
pub const AGENT_TOOL_SEARCH_FILES:usize=2000;
pub const AGENT_TOOL_SEARCH_LINES:usize=200;
pub const AGENT_TOOL_POLL_MS:u64=50;
pub const AGENT_ACTIVITY_BYTES:usize=4*1024*1024;

// Tên tương thích chỉ nằm trong box; không sửa alias hoặc PATH của máy người dùng.
pub const CODE_BOX_SYSTEM_PYTHON3:&str="/usr/bin/python3";
pub const CODE_BOX_PYTHON_ALIAS:&str="/run/apex-runtime/python";

// Manual Run data included on the next model turn, independent of agent tools.
pub const CODE_RUN_CONTEXT_RECORDS:usize=4;
pub const CODE_RUN_CONTEXT_CODE_BYTES:usize=8192;
pub const CODE_RUN_CONTEXT_OUTPUT_BYTES:usize=32768;

pub const AGENT_DELETE_UNDO_LIMIT: usize = 32;

// Dùng cùng bảng thông báo và chính sách thử lại với giao diện.
#[derive(serde::Deserialize)]
pub struct ModelHttpError<'a> {
    pub code: &'a str,
    pub message: &'a str,
    pub retry: bool,
}

pub fn model_http_error(status: u16) -> Option<&'static ModelHttpError<'static>> {
    use std::{collections::BTreeMap, sync::LazyLock};
    static TABLE: LazyLock<BTreeMap<u16, ModelHttpError<'static>>> = LazyLock::new(|| {
        serde_json::from_str(include_str!("../../src/config/modelHttpErrors.config.json"))
            .expect("Invalid model HTTP error configuration")
    });
    TABLE.get(&status)
}
