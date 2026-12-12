# Agent Harness Local — Frontend

Ứng dụng desktop Linux Tauri + Rust với giao diện React + TypeScript. Có thanh ngang File/Folder, thanh icon **Home**, **Library**, **Settings** và panel phiên chat. Nút đóng/mở panel hiện trên cả ba màn, trạng thái riêng từng màn; danh sách phiên chat chỉ có ở Trang chủ. Panel Thư viện/Cài đặt chưa có nội dung và mặc định đóng. Backend Rust cục bộ quản lý phiên/dự án/file; chưa kết nối AI.

## Chạy app desktop Linux (Tauri/Rust)

Phần native nằm trong `src-tauri/`, cạnh `src/`; 9 thư mục frontend giữ nguyên. Rust quản lý file, cửa sổ và lưu trữ; chưa có server/model/agent AI.

Linux cần Rust stable, Node.js và GTK3/WebKitGTK4.1. Ubuntu/Debian:

```bash
sudo apt install build-essential pkg-config libwebkit2gtk-4.1-dev libgtk-3-dev libxdo-dev librsvg2-dev patchelf
npm ci
npm run desktop:dev
```

```bash
npm test
npm run desktop:check
npm run desktop:build
npm run desktop:clean:preview
npm run desktop:clean
```

Build mặc định tạo gói deb cho Ubuntu/Debian; `desktop:build:appimage` tạo AppImage khi máy có đầy đủ thư viện phát triển GTK/WebKit. Gói nằm dưới `$CARGO_TARGET_DIR/release/bundle/`. Launcher mặc định đặt Cargo artifacts tại `~/.cache/agent-harness-local/rust-target`, ngoài ổ repo; có thể ghi đè bằng `CARGO_TARGET_DIR`. Dev tắt debug symbols/incremental, chỉ dùng2 jobs; `desktop:clean` chỉ dọn profiledev, không động đến dữ liệu.

Lưu trữ tại Tauri `app_data_dir` (Linux thường là `~/.local/share/local.agentharness.desktop/`):

```text
index.sqlite                   # Metadata, dự án/root path, selection/settings
sessions/<id>-<generation>.json # Nội dung riêng từng phiên, thế hệ cũ được dọn
```

Khởi động chỉ đọc metadata và hydrate phiên đang chọn, các phiên khác đọc khi chọn. Rust mở lại root dự án đã lưu; cây chỉ đọc top-level, mở nhánh mới đọc nhánh đó. File code gốc không bị sao chép vào database. Attachments được lưu nội dung trong phiên với giới hạn24MiB. Mỗi phiên hiện đọc trọn body; phân trang tin nhắn là phần mở rộng sau khi có AI.

Bản nháp/session được debounce và flush trước khi đóng; SQLite transactions, JSON ghi nguyên tử, tombstone chống hồi sinh sau xóa, revision CAS chống ghi đè giữa hai cửa sổ. Nếu xung đột, `Save as new chat` giữ bản riêng. Cập nhật cùng application identifier giữ dữ liệu; dữ liệu không nằm trong binary hoặc Cargo cache. Xóa AppImage đơn thuần không xóa dữ liệu người dùng; muốn dọn hoàn toàn cần xóa riêng app_data_dir, không xóa folder code.

Runtime mặc định đã là Tauri. Electron cũ chỉ giữ làm fallback/fixture kiểm thử trong giai đoạn chuyển đổi (`desktop:electron:dev` / `desktop:electron:build`), không được đóng gói vào gói Tauri.

## Chạy bản web để phát triển

Yêu cầu Node.js 22.12+ (hoặc bản mới hơn tương thích Vite) và npm.

```bash
npm ci
npm run dev
```

Mở địa chỉ Vite in ra trong terminal. Kiểm tra TypeScript và tạo bản build bằng `npm run build`; xem bản build bằng `npm run preview`.

## Cấu trúc

- `src/config/navigation.config.ts`: cấu hình ba mục điều hướng.
- `src/components/shared/`: thanh điều hướng nhận props.
- `src/components/shared/ChatSidebar.tsx`, `ChatSessionRow.tsx`: danh sách phiên, thư mục và menu thao tác nhận props.
- `src/core/hooks/useChatSessions.hook.ts`: tạo phiên/thư mục, đổi tên, ghim và chuyển thư mục trong bộ nhớ FE; chưa lưu sau F5.
- `src/components/ui/`: Icon, menu, dialog chỉnh thông tin và select dùng chung.
- `src/assets/icons/MainnavigationBar/`: bốn component icon TSX, registry ID `index.ts` và thông số trong README; `src/assets/icons/Tools/` chứa 29 component icon công cụ; `src/assets/icons/index.ts` tập hợp toàn bộ ID.
- `src/layouts/MainLayout.tsx`: bố cục dùng chung và Outlet.
- `src/pages/`: ba màn độc lập; không import lẫn nhau.
- `src/styles/`: tokens, reset, font Inter Variable tự host và CSS toàn cục.
- `src/main.tsx`: bootstrap React và router.

Quy tắc code nằm tại `docs/rules01/`. Ngoại lệ theo yêu cầu trực tiếp của chủ dự án: `assets/icons/` chứa các component icon TSX và các index.ts định danh theo yêu cầu; không chứa state hoặc nghiệp vụ. Khi triển khai server phục vụ SPA, cần cấu hình fallback về `index.html` cho các URL frontend như `/library` và `/settings`.

## Màu giao diện dùng chung

Toàn bộ giao diện dùng bảng màu xám than tại `src/styles/tokens.css`, gồm nền, chữ, viền, hover, mục đang chọn, focus và bôi chọn văn bản. Màn và thành phần mới phải dùng các biến này theo vai trò, không tự khai báo màu riêng. Xem quy chuẩn chi tiết tại `docs/navigation-plan.md`.

## Icon

Các icon điều hướng là component TSX chứa SVG tự thiết kế tại `src/assets/icons/MainnavigationBar/`; `index.ts` định danh ID/component. Các icon công cụ là component TSX tại `src/assets/icons/Tools/`, có registry ID riêng. Trang chủ dùng hình nhà, Thư viện dùng bốn ô bo góc, Cài đặt dùng các thanh trượt. Ba icon điều hướng màu trắng, chuyển fill 0–1 theo trạng thái chọn/hover/focus. Các công cụ giữ nét viền.

Font Inter được tự host trong `src/assets/fonts/`, kèm giấy phép; không cần dependency font ở runtime.

Kết quả rà soát và giới hạn kiểm chứng: `docs/frontend-audit.md`.

Menu phiên chat có **Xóa cuộc trò chuyện**, icon và chữ màu đỏ. App hỏi xác nhận trước khi xóa; Hủy/đóng/Escape giữ nguyên dữ liệu. Xóa phiên không xóa dự án hoặc thư mục trên máy.

## Khung chat và mô hình

Trang chủ có header phiên, vùng tin nhắn cuộn riêng và composer ở dưới. Bản nháp và chế độ phê duyệt lưu riêng theo từng phiên trong lần chạy app. Ba lựa chọn: Yêu cầu phê duyệt, Phê duyệt giúp tôi, Toàn quyền truy cập; mặc định Yêu cầu phê duyệt. Các lựa chọn hiện là cấu hình của phiên, chưa cấp quyền OS hoặc thực thi công cụ Agent.

Danh sách CHAT_MODELS tại config hiện rỗng: ô mô hình không hiển thị tên giả, selector và nút gửi bị khóa khi chưa có mô hình hợp lệ. Vẫn có thể nhập bản nháp và đổi chế độ. Không có phản hồi Agent, API model hoặc trạng thái xử lý giả. Thư viện/Cài đặt không hiển thị composer.

Composer hiện là lớp nổi gọn ở đáy: tin nhắn cuộn bên dưới, phần ngoài ô nhập không bị phủ nền. Ba chế độ có icon riêng (khiên, tia sáng, tam giác cảnh báo); Toàn quyền truy cập có icon/chữ đỏ ở cả menu và nút đang chọn. Bố cục control giữ cùng hàng khi đổi chế độ.

Kiểm tra layout bằng trang `http://127.0.0.1:4173/tests/fixtures/chat-layout.html` khi chạy `npm run dev -- --port 4173`: fixture chỉ nằm trong tests, không đóng gói vào app và không thêm tin nhắn mẫu vào phiên thật.

## Ngôn ngữ và tệp đính kèm

Giao diện hiện dùng tiếng Anh, gồm nhãn, tooltip, menu, hộp thoại và thông báo lỗi. `src/config/ui.config.ts` giữ locale `en`; chưa thêm chuyển ngôn ngữ trong Settings. Tên dự án, phiên và file do người dùng đặt được giữ nguyên.

Nút **+** cạnh chế độ quyền mở **Upload files** / **Upload folder**. Tệp thật được giữ cục bộ theo phiên; thư mục giữ đường dẫn tương đối và số tệp. Có thể gỡ từng mục khỏi bản nháp. Chọn thư mục rỗng không tạo đính kèm vì bộ chọn này trả về danh sách tệp. Chưa có model nên chưa gửi dữ liệu ra ngoài. Nút chế độ quyền mở menu khi bấm, không còn chevron dư.

## Thanh công cụ và menu phiên

Thanh File/Folder có icon panel phải ở mép phải (12px) để đóng/mở cây hiện tại. Nút ba chấm của phiên đang chọn có Rename, Pin/Unpin, Branch from chat, Copy (Plain text/Markdown), Open in new window, Delete chat và nhóm Move to project/Remove from project. Các thao tác ghi vào cùng nguồn phiên; Delete hỏi xác nhận. Copy lấy lịch sử đã gửi và tên đính kèm, không lấy bản nháp hoặc nội dung file.

Luồng Archive/Restore giữ dữ liệu trong core nhưng Archive và nhóm Archived đang tạm ẩn; chưa thêm phần quản lý trong Settings. Branch tạo phiên độc lập với lịch sử/bản nháp/quyền và tệp hiện tại. Open in new window mở composer tương tác dùng chung dữ liệu với phiên gốc; đổi phiên tại cửa sổ chính không đổi phiên trong cửa sổ tách. Hiện mỗi cửa sổ app chính giữ một cửa sổ chat tách; mở phiên khác thay cửa sổ tách hiện tại. Đóng app chính đóng cả cửa sổ tách. Dữ liệu vẫn chỉ lưu trong bộ nhớ của lần chạy app.

## Kéo giãn panel

Kéo mép phải của danh sách phiên hoặc mép trái của cây thư mục để thay đổi chiều rộng. Kích thước hiển thị tối thiểu 220px; kéo con trỏ tương ứng về 140px trở xuống sẽ đóng panel, không xóa dữ liệu. Mở lại bằng icon trên thanh đầu sẽ dùng kích thước hợp lệ gần nhất. Rộng tối đa 480px và có giới hạn theo không gian còn lại, ưu tiên giữ vùng chat ở giữa. Các giá trị nằm trong tokens.css.

Tab tới đường biên rồi dùng Arrow Left/Right để điều chỉnh theo bước 16px, Home để đóng, Enter để về kích thước mặc định. Listener pointer/keyboard, pointer capture, trạng thái kéo và ResizeObserver được dọn khi đóng/chuyển trạng thái/unmount. Ở màn hẹp, cây thư mục tiếp tục được ưu tiên như trước. Chiều rộng giữ trong lần chạy app.

## Cửa sổ Linux

AppImage chạy trực tiếp bằng Electron, không mở trình duyệt. Cửa sổ chính và chat tách dùng `frame: false` để bỏ thanh tiêu đề OS; bộ nút nội bộ Minimize/Maximize hoặc Restore/Close thay thế các nút mặc định. Kéo vùng trống của thanh File/Folder để di chuyển cửa sổ; các nút và menu được đánh dấu no-drag để vẫn bấm bình thường. Cửa sổ chat tách dùng header riêng làm vùng kéo. Các thao tác quản lý cửa sổ qua hệ điều hành vẫn giữ theo Linux window manager.

## Thanh điều khiển cửa sổ

Góc phải thanh File/Folder là bộ nút Minimize / Maximize hoặc Restore / Close. Icon cây thư mục và menu phiên nằm trên cùng hàng tiêu đề New chat, nền trong suốt, đứng yên khi lịch sử chat cuộn. Các màn Library/Settings vẫn có nút cây trên thanh trong suốt riêng.

WindowControls nhận props; useDesktopWindowControls.effect đồng bộ trạng thái phóng to với OS và dọn subscribe. Bridge chỉ điều khiển main hoặc chat do app mở; kiểm tra sender, URL và target trước khi thực hiện. Cửa sổ chat tách gọi đúng target chat thông qua bridge của cửa sổ chính. Các fixture window-controls trong tests dùng bridge giả để kiểm tra trình duyệt, không đi vào gói app.

## Icon theo loại tệp

Cây thư mục nhận diện tên/đuôi file bằng getFileIcon.util.ts: React TSX/JSX, TS/JS, Python, Go, Rust, HTML/CSS, Vue/Svelte, Java/C/C++/.NET/PHP và các định dạng JSON/Markdown/Docker/Git/PowerShell/log/ảnh/nén/khóa. Tổng34 loại icon từ React Icons, mỗi loại có wrapper TSX và ID tại assets/icons/FileTypes; file chưa biết giữ icon File. Màu nhận diện nằm trong tokens.css, hiển thị16px. Không đọc nội dung file hoặc cần mạng để chọn icon. Đây là tích hợp trực tiếp, chưa phải hệ thống cài extension VS Code. License và attribution được đóng gói trong licenses/react-icons.txt.

## Menu ba chấm và tiêu đề phiên

Menu phiên rộng280px, bo16px, hàng30px; icon16px và lề/control gap12px theo token. Phím R/P/W hoạt động khi menu mở (Rename, Pin/Unpin, Open in new window). Copy và Move to project dùng flyout neo theo hàng, đổi hướng khi sát mép; các menu con tự đóng khi menu chính đóng. Listener bàn phím gắn vào ownerDocument và dọn khi đóng/unmount. Archive/Archived tạm ẩn bằng CHAT_ARCHIVE_ENABLED=false theo yêu cầu; dữ liệu không bị xóa, chưa thêm Settings.

Tên phiên tự rút gọn dòng đầu của nội dung đang nhập thành tối đa60 ký tự trước tin nhắn đầu tiên, không cần gọi model. Header và danh sách phiên dùng cùng session.title. Đổi tên thủ công được bảo vệ khỏi cập nhật bản nháp; tên nhánh cũng được giữ. Sau khi có lịch sử gửi, nhập tiếp không thay tiêu đề đầu tiên.

## Khung Code ở giữa

Trên thanh File/Folder có hai tab **Chat / Code**. Bấm File để chọn file thật, hoặc bấm file trong cây thư mục; app chuyển sang Code ở giữa. Mỗi file có tab riêng để chuyển, đóng và giữ vị trí cuộn. Đóng tab cuối quay về Chat; bản nháp/phiên không bị tháo khi đổi chế độ. Có số dòng, tô cú pháp và Reload file để đọc lại thay đổi bên ngoài. Chọn tab file thuộc dự án khác mở đúng cây và highlight file đó.

Toolbar Code có **View / Edit**, Save và Refresh; không còn nhãn Read only hay footer đường dẫn/mã hóa. View/Edit dùng chung cho cả cây dự án, áp dụng cả file mở thêm và giữ khi đóng hết tab; mỗi dự án giữ chế độ riêng trong lần chạy app. Mỗi file giữ bản nháp riêng; View cũng hiển thị bản sửa. **Ctrl+S** lưu, Tab/Shift+Tab căn lề; đóng/tải lại file hoặc đóng app khi chưa lưu có xác nhận. Save trong app Linux dùng capability của file/thư mục đã chọn, kiểm tra phiên bản trước khi thay file nguyên tử; nếu phát hiện thay đổi bên ngoài thì giữ nháp và báo lỗi. Giữ BOM/mã hóa, kiểu xuống dòng, quyền thực thi, ACL và xattr (GNU coreutils `/usr/bin/cp`); từ chối hard link để tránh tách liên kết. Kiểm tra phiên bản là optimistic, không khóa các trình sửa file bên ngoài. Bản web chỉ sửa nháp; không ghi đè file thật. Preview hỗ trợ UTF-8 và UTF-16 có BOM, tối đa1MiB và20.000 dòng; binary hoặc file vượt giới hạn hiển thị lỗi. File lớn hơn100.000 ký tự vẫn đọc nhưng bỏ tô cú pháp để tránh chậm. Grammar chỉ nạp khi cần Code bằng chunk riêng; không dùng nội dung file làm HTML hoặc script.

Native IPC chỉ nhận capability của file được chọn hoặc root thư mục đã cấp; chặn traversal, link ra ngoài root, kiểm tra fd Linux, chỉ mở O_RDONLY và luôn đóng descriptor. Web fallback giữ File/FileSystemHandle thật theo thư mục đã chọn. Không có network/upload cho việc xem file, không theo dõi thay đổi tự động.


## Tooltip dùng chung
Tooltip của app thay `title` mặc định bằng `data-tooltip`, có thể dùng `aria-label` cho icon button. `TooltipLayer` được gắn riêng cho cửa sổ chính và chat tách riêng; effect xử lý chuột/focus, Escape, click, cuộn, resize và cleanup. `src/config/tooltip.config.ts` quản lý delay 350ms, gap 8px và lề màn hình 12px; màu, bo góc, font và animation dùng token CSS. Popover top layer tránh bị cắt bởi panel/modal; tôn trọng reduced motion, không chiếm layout.


## Xem ảnh trong Code
Bấm ảnh trong cây hoặc chọn qua File để xem PNG, JPG/JPEG, GIF, WebP, AVIF, BMP, ICO và SVG. Preview căn giữa, vừa vùng xem, có nền caro cho alpha; ảnh hỏng hiện lỗi. Lăn chuột zoom quanh con trỏ (0.1×–20× so với vừa khung), giữ chuột trái kéo để pan, nhấp đúp để về vừa khung. Đổi tab giữ zoom/vị trí riêng từng ảnh; đổi nội dung ảnh reset. Ảnh raster tối đa10MiB, SVG tối đa1MiB như file code. SVG View là ảnh, Edit là source có tô cú pháp; View hiển thị cả bản nháp chưa lưu. Raster vẫn là preview khi cả cây ở Edit, không ghi ảnh bằng thao tác Save văn bản. SVG chỉ render qua img/data URL, không chèn markup vào DOM. Native giữ kiểm tra capability/root/fd và giới hạn byte; API web dùng File đã chọn.


## Chat trống
Chat chưa có tin nhắn hiển thị lớp phủ xám radial nhẹ và câu gợi ý tiếng Anh ở giữa vùng trống. Nội dung “What would you like to build?” kèm tên dự án của phiên hoặc workspace hiện tại khi có. Ba câu tiếng Anh luân phiên trượt từ dưới lên, mỗi câu khoảng4 giây; tên dự án đổi thì chu kỳ đồng bộ lại. Reduced motion hiển thị tĩnh câu đầu. Tự ẩn khi có tin nhắn, không chặn tương tác và không che composer; dùng chung cho chat chính/chat riêng.


## Terminal Linux
Nút Terminal trên thanh trên cùng mở panel dưới Chat, Code và Browser. Nhập lệnh trực tiếp trong Terminal; Output là chế độ xem đầu ra chỉ đọc của phiên đang chọn. Nút + tạo phiên với profile đang dùng, menu bên cạnh chọn Bash hoặc PowerShell. Shell mới chạy tại thư mục dự án đang chọn, hoặc thư mục home nếu chưa chọn dự án. Đổi dự án không đổi thư mục của shell đã mở.

Kéo đường biên trên hoặc dùng ArrowUp/ArrowDown khi focus đường biên để đổi chiều cao; phóng to panel hoặc tách cửa sổ để chuyển sang màn hình khác. Ẩn panel không dừng lệnh. Đóng cửa sổ tách riêng ghép lại ứng dụng. Đóng tab có tác vụ đang chạy hiện xác nhận; PowerShell luôn xác nhận khi còn chạy. Khi shell thoát hoặc app thoát, Rust dừng các tiến trình còn lại trong POSIX session đó. Tiến trình chủ động tách sang POSIX session khác nằm ngoài vòng đời này.

PTY thật dùng portable-pty, trình bày ANSI bằng xterm. Ctrl+C ngắt tác vụ; Ctrl+Shift+C sao chép vùng chọn, Ctrl+Shift+V dán. Lịch sử giữ tối đa1MiB/phiên, tối đa12 phiên, input64KiB/lần; log và process đang chạy không lưu vào SQLite qua lần khởi động lại. Chế độ Output không nhận phím; các truy vấn terminal chưa được phản hồi ở chế độ này được xử lý khi trở lại Terminal. Dữ liệu replay không gửi lại phản hồi điều khiển đã xử lý vào shell.

Bash/PowerShell được nhận diện từ PATH; PowerShell còn được tìm tại `~/.local/lib/agent-harness-local/tools/powershell/pwsh`. Công cụ shell không nhúng vào gói deb; máy chưa có PowerShell hiển thị Not installed. Máy phát triển hiện đã cài bản chính thức riêng tại vị trí này và kiểm tra SHA256. Backend terminal hiện dành cho Linux với pidfd (kernel5.3+); trang web bên trong Browser không được gọi IPC Terminal. Giấy phép xterm/portable-pty nằm trong licenses/ và được đóng gói cùng app.

Terminal dùng palette ANSI theo Appearance, với con trỏ dạng vạch. Shell đợi renderer gửi kích thước PTY thật trước khi in prompt đầu tiên, tránh lệch con trỏ khi đường dẫn dài hơn80 cột. Kiểm tra hồi quy này bằng `node scripts/check-terminal-rendering.mjs` (WebKit thật, dữ liệu test riêng; kiểm tra cả Bash và PowerShell).


## Giới hạn FPS giao diện
Settings → Appearance → Performance chọn30/60/120 FPS, mặc định60; áp dụng ngay và lưu riêng trên máy. English/Vietnamese đều có nhãn. Preference truyền tới các cửa sổ chat/browser chrome/terminal. Các callback vẽ dùng chung một clock; thao tác kéo panel/ảnh gộp theo frame, CSS animation dùng WebKit Animation.frameRate khi có và cơ chế lấy mẫu theo thời gian thực khi không có. Thời lượng/easing không bị đổi theo mức FPS; dữ liệu bàn phím, shell IO và lưu trữ không bị giảm nhịp. Tôn trọng prefers-reduced-motion.

FPS là giới hạn cập nhật giao diện Apex Local; nội dung website/video và tần số quét OS hoạt động riêng. Giới hạn120 không buộc engine/màn hình tạo120 FPS. Trong kiểm tra WebKit hiện tại,30 đạt khoảng30 và60/120 đạt khoảng60, API maximumFrameRate báo60. Không tự ghi đè cấu hình màn hình Linux. Native chỉ bật feature WebAnimationsCustomFrameRate và điều chỉnh PreferPageRenderingUpdatesNear60FPS cho webview UI đáng tin cậy, qua public feature API tùy chọn.

Chạy `node scripts/check-frame-rate.mjs` để kiểm tra UI thật, nhịp callback, native animation, đồng bộ cửa sổ và khởi động lại với dữ liệu test riêng.

## Chuyển động giao diện
Settings → Appearance → Motion có Full / Reduced / Off, độc lập với giới hạn FPS và lưu theo máy. Full dùng chuyển động ngắn cho panel, menu, hộp thoại và đổi màn; Reduced giữ fade nhẹ; Off tắt hiệu ứng dùng chung. Ưu tiên giảm chuyển động của hệ điều hành được tôn trọng. Kéo thay đổi kích thước vẫn theo con trỏ, không thêm độ trễ.
