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
