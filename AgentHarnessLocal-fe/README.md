# Apex Local — Linux desktop workspace

Ứng dụng desktop Linux Tauri + Rust với giao diện React + TypeScript: quản lý phiên/dự án, đọc/sửa mã nguồn, trình duyệt, Terminal PTY và chat API thật. Settings → Models lưu kết nối cùng máy/LAN/cloud; chat gửi lịch sử đến model đã chọn qua Rust và lưu phản hồi theo phiên. Model hỗ trợ tool calling có thể gọi công cụ dự án qua vòng lặp agent do Rust quản lý. Xem [bảng hiện trạng và tiêu chí đánh giá](../AgentHarnessLocal-docs/coding-agent-evaluation.md).

## Chạy app desktop Linux (Tauri/Rust)

Phần native nằm trong `src-tauri/`, cạnh `src/`; 9 thư mục frontend giữ nguyên. Rust quản lý file, cửa sổ, lưu trữ, clipboard Terminal, HTTP chat và vòng lặp công cụ theo chế độ quyền của phiên.

**Cài đặt chung → Cho phép chạy ngầm** bật mặc định. Khi có phiên SSH hoặc Colab còn hoạt động, nút **×** trên cửa sổ chính ẩn cửa sổ và giữ kết nối. Mở bằng shortcut hoặc chọn **Mở Apex Local** trong khay hệ thống sẽ đưa cùng cửa sổ trở lại. Khi tắt công tắc, nút **×** lưu trạng thái rồi thoát ứng dụng và đóng kết nối, giống mục **Thoát hẳn** trong khay. Giao diện của bản vừa cài xuất hiện khi tiến trình mới khởi động.

**Giữ kết nối SSH** có ba lựa chọn: **Giữ tất cả** (mặc định), **Tắt** và **Chọn máy chủ**. Ở chế độ chọn, đánh dấu các máy đã lưu cần giữ. Apex kết thúc các phiên SSH còn lại khi đóng cửa sổ chính, kể cả khi Colab vẫn giữ app chạy ngầm. Lựa chọn được lưu theo hồ sơ SSH, áp dụng khi bấm **×**.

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

Trước khi thay executable của shortcut Desktop, chạy executable mới với `--verify-embedded-ui`. Lệnh kiểm tra `index.html` và các tài nguyên được trang tham chiếu ngay trong binary, không mở cửa sổ. Chỉ thay bản cài khi lệnh trả về thành công. Thoát hẳn rồi mở lại app để chạy bản mới.

Lưu trữ tại Tauri `app_data_dir` (Linux thường là `~/.local/share/local.agentharness.desktop/`):

```text
index.sqlite                   # Metadata, dự án/root path, selection/settings
sessions/<id>-<generation>.json # Nội dung riêng từng phiên, thế hệ cũ được dọn
```

Khởi động chỉ đọc metadata và hydrate phiên đang chọn, các phiên khác đọc khi chọn. Rust đọc danh sách toàn bộ cây khi mở thư mục dự án. Giao diện chỉ hiển thị và kiểm tra thay đổi ở gốc và các nhánh đang bung. File code gốc không bị sao chép vào database. Attachments được lưu nội dung trong phiên với giới hạn24MiB. App đọc toàn bộ nội dung khi mở một phiên. Phân trang tin nhắn là phần mở rộng.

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
- `src/core/hooks/useChatSessions.hook.ts`: điều phối tạo phiên/dự án, đổi tên, ghim và chuyển dự án qua lớp lưu trữ native.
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

Trang chủ có header phiên, vùng tin nhắn cuộn riêng và composer ở dưới. Bản nháp và chế độ phê duyệt lưu riêng theo từng phiên trên máy. Ba lựa chọn: Yêu cầu phê duyệt, Phê duyệt giúp tôi, Toàn quyền truy cập; mặc định Yêu cầu phê duyệt. Cả ba chế độ hỗ trợ gọi công cụ. Toàn quyền truy cập tự tạo thư mục, tạo/sửa/xóa tệp trong dự án và chạy lệnh trong box. Các mode không tự cấp quyền OS ngoài phạm vi Rust cho phép.

Danh sách model lấy từ Settings → Models. Chưa cấu hình model hợp lệ thì nút gửi bị khóa, vẫn nhập bản nháp được. Khi gửi, Rust gọi đúng Model ID đã lưu và trả phản hồi thật; Thư viện/Cài đặt không hiển thị composer.

Composer hiện là lớp nổi gọn ở đáy: tin nhắn cuộn bên dưới, phần ngoài ô nhập không bị phủ nền. Ba chế độ có icon riêng (khiên, tia sáng, tam giác cảnh báo); Toàn quyền truy cập có icon/chữ đỏ ở cả menu và nút đang chọn. Bố cục control giữ cùng hàng khi đổi chế độ.

Kiểm tra layout bằng trang `http://127.0.0.1:4173/tests/fixtures/chat-layout.html` khi chạy `npm run dev -- --port 4173`: fixture chỉ nằm trong tests, không đóng gói vào app và không thêm tin nhắn mẫu vào phiên thật.

## Ngôn ngữ và tệp đính kèm

Settings → Appearance cho phép chọn English hoặc Tiếng Việt. Nhãn, tooltip, menu, hộp thoại và thông báo lỗi dùng ngôn ngữ đã chọn. Tên dự án, phiên và tệp do người dùng đặt được giữ nguyên.

Nút **+** cạnh chế độ quyền mở **Upload files** / **Upload folder**. Tệp thật được giữ cục bộ theo phiên; thư mục giữ đường dẫn tương đối và số tệp. Có thể gỡ từng mục khỏi bản nháp. Chọn thư mục rỗng không tạo đính kèm vì bộ chọn này trả về danh sách tệp. Khi gửi chat, Rust đưa tệp văn bản UTF-8 được chọn vào yêu cầu tới endpoint của model. Nút chế độ quyền mở menu khi bấm, không còn chevron dư.

## Thanh công cụ và menu phiên

Trên thanh chính, **Tệp** và **Thư mục** mở bộ chọn tương ứng và đính kèm vào bản nháp Trò chuyện. Chọn xong, app hiện bản nháp để kiểm tra. Tin nhắn chỉ gửi khi bấm **Gửi**. Để mở hoặc đóng cây thư mục bên phải, dùng icon panel phải ở tiêu đề màn đang mở. Nút ba chấm của phiên đang chọn có Rename, Pin/Unpin, Branch from chat, Copy (Plain text/Markdown), Open in new window, Delete chat và nhóm Move to project/Remove from project. Các thao tác ghi vào cùng nguồn phiên; Delete hỏi xác nhận. Copy lấy lịch sử đã gửi và tên đính kèm, không lấy bản nháp hoặc nội dung file.

Luồng Archive/Restore giữ dữ liệu trong core nhưng Archive và nhóm Archived đang tạm ẩn; chưa thêm phần quản lý trong Settings. Branch tạo phiên độc lập với lịch sử/bản nháp/quyền và tệp hiện tại. Open in new window mở composer tương tác dùng chung dữ liệu với phiên gốc; đổi phiên tại cửa sổ chính không đổi phiên trong cửa sổ tách. Hiện mỗi cửa sổ app chính giữ một cửa sổ chat tách; mở phiên khác thay cửa sổ tách hiện tại. Đóng app chính đóng cả cửa sổ tách. Cả hai cửa sổ dùng cùng dữ liệu phiên lưu trên máy.

## Kéo giãn panel

Kéo mép phải của danh sách phiên hoặc mép trái của cây thư mục để thay đổi chiều rộng. Kích thước hiển thị tối thiểu 220px; kéo con trỏ tương ứng về 140px trở xuống sẽ đóng panel, không xóa dữ liệu. Mở lại bằng icon trên thanh đầu sẽ dùng kích thước hợp lệ gần nhất. Rộng tối đa 480px và có giới hạn theo không gian còn lại, ưu tiên giữ vùng chat ở giữa. Các giá trị nằm trong tokens.css.

Tab tới đường biên rồi dùng Arrow Left/Right để điều chỉnh theo bước 16px, Home để đóng, Enter để về kích thước mặc định. Listener pointer/keyboard, pointer capture, trạng thái kéo và ResizeObserver được dọn khi đóng/chuyển trạng thái/unmount. Ở màn hẹp, cây thư mục tiếp tục được ưu tiên như trước. Chiều rộng giữ trong lần chạy app.

## Cửa sổ Linux

AppImage chạy trực tiếp bằng Electron, không mở trình duyệt. Cửa sổ chính và chat tách dùng `frame: false` để bỏ thanh tiêu đề OS; bộ nút nội bộ Minimize/Maximize hoặc Restore/Close thay thế các nút mặc định. Kéo vùng trống của thanh File/Folder để di chuyển cửa sổ; các nút và menu được đánh dấu no-drag để vẫn bấm bình thường. Cửa sổ chat tách dùng header riêng làm vùng kéo. Các thao tác quản lý cửa sổ qua hệ điều hành vẫn giữ theo Linux window manager.

## Thanh điều khiển cửa sổ

Góc phải thanh File/Folder là bộ nút Minimize / Maximize hoặc Restore / Close. Icon cây thư mục và menu phiên nằm trên cùng hàng tiêu đề New chat, nền trong suốt, đứng yên khi lịch sử chat cuộn. Màn Thư viện dùng nút panel chung để thu gọn danh sách nhóm bên trái. Cây thư mục dự án hiển thị theo màn Trò chuyện hoặc Mã nguồn.

WindowControls nhận props; useDesktopWindowControls.effect đồng bộ trạng thái phóng to với OS và dọn subscribe. Bridge chỉ điều khiển main hoặc chat do app mở; kiểm tra sender, URL và target trước khi thực hiện. Cửa sổ chat tách gọi đúng target chat thông qua bridge của cửa sổ chính. Các fixture window-controls trong tests dùng bridge giả để kiểm tra trình duyệt, không đi vào gói app.

## Hiểu yêu cầu trong Trò chuyện

Trước khi trả lời hoặc gọi công cụ, Agent đối chiếu tin nhắn mới với ngữ cảnh có sẵn để xác định mục tiêu, đối tượng, ràng buộc và đầu ra mong muốn. Với tác vụ nhiều bước, Agent có thể gọi `record_intent` cùng đợt với công cụ đầu tiên. Chat hiển thị tóm tắt ở dòng **Mục tiêu**, còn Agent dùng mục tiêu đã ghi để đối chiếu kết quả cuối. Yêu cầu đơn giản có thể được trả lời trong một lượt.

`record_intent` ghi metadata của lượt. Ngân sách thao tác tính cho các công cụ thực thi. Các hành động như tra web, đọc repo, sửa tệp và chạy lệnh vẫn qua công cụ và chế độ quyền tương ứng. Ngày và độ lệch múi giờ của máy được cung cấp để giải nghĩa các yêu cầu có mốc tương đối.

## Tìm kiếm web trong Trò chuyện

Apex Local có năm công cụ web. `web_search` mặc định tìm qua trang kết quả HTML công khai của DuckDuckGo và trả URL cùng đoạn trích. `web_inspect` trả tiêu đề thật và danh sách đề mục của trang đã chọn. `web_fetch` đọc đúng đề mục qua `section_id`, hoặc chọn đoạn liên quan theo `focus`. Các công cụ này có sẵn khi build hoặc cài app. Với chủ đề bách khoa, Agent cũng có thể chọn nguồn Wikipedia công khai qua `source: "wikipedia"`. Nếu muốn dùng Brave làm nguồn tìm kiếm, cấu hình `BRAVE_SEARCH_API_KEY` trong môi trường chạy app.

`web_api` gửi GET đến URL HTTPS công khai để đọc JSON hoặc tối đa năm mục đầu của RSS và Atom. Mỗi phản hồi có URL, giờ đọc UTC và ngày do máy chủ trả về nếu có. Giờ đọc có thể khác giờ báo giá hoặc đăng tin. Khi hỏi giá hiện tại, model cần lấy báo giá mới trong lượt, nêu đơn vị, thời điểm và dẫn nguồn. Có thể mở **Dữ liệu công cụ trả về** ngay trong chat để đối chiếu.

`web_browser` dùng Chrome hoặc Chromium đã cài trên Linux để đọc nội dung sau khi JavaScript chạy. Mỗi lần đọc dùng một hồ sơ tạm riêng. Apex tải tài liệu qua bộ đọc HTTPS công khai, chỉ chuyển tài nguyên GET cùng nguồn cho trang và đọc văn bản sau sự kiện tải trang khoảng hai giây. Trang tải chậm, dùng tài nguyên khác nguồn, đòi đăng nhập hoặc xác minh có thể thiếu dữ liệu. Không gửi khóa API hay dữ liệu riêng trong URL.

Model tự chọn nguồn, gọi công cụ đọc nội dung và đánh giá bằng chứng. Apex cung cấp ngày và độ lệch múi giờ từ máy đang chạy ứng dụng.

Với tin tức và yêu cầu kiểm chứng, prompt hướng dẫn model tự đối chiếu từng ý, trích dẫn và ghi rõ phần chưa xác minh. Backend chuyển nguyên văn phần trả lời, kể cả khi model thiếu nguồn. Không có lượt chấm điểm riêng, yêu cầu viết lại hay thông báo thay thế. Lỗi giao thức và hoạt động công cụ hiển thị riêng.

Kết quả lỗi có `stage`, `httpStatus`, `code` và thông báo. Ví dụ, `400 INVALID_INPUT` là đầu vào không hợp lệ, `403 SEARCH_BLOCKED` là tìm kiếm bị chặn, `422 SECTION_NOT_FOUND` là đề mục không còn khớp và `429 RATE_LIMITED` là giới hạn lượt gọi. Timeout `504 WEB_TIMEOUT` trả thêm `phase` để phân biệt DNS, kết nối, chờ phản hồi hoặc đọc nội dung. Nếu trang đã trả phản hồi nhưng phần thân hết thời gian đọc, Apex thử lại một lần trong ngân sách chung. Với trang bị chặn hoặc không đọc được, Agent nhận hướng chuyển nguồn và người dùng có thể mở trang từ thẻ lỗi. Không có kết quả là `200 SEARCH_EMPTY`. Trường `aiAnswer` hiện để trống với các nguồn được tích hợp.

Khi mở liên kết từ Trò chuyện, nút **X** đóng cửa sổ nguồn cùng các tab trong đó và giữ nguyên màn chat. Các tab có sẵn trong Trình duyệt được giữ riêng. Nút **Trở về ứng dụng** đưa các tab nguồn vào Trình duyệt. Nếu chủ động tách Trình duyệt từ thanh chính, nút **X** đưa các tab về màn Trình duyệt.

Khi bị CAPTCHA, mở link từ hoạt động công cụ hoặc dán link vào màn **Trình duyệt** của Apex Local. Sau khi xác minh thủ công, dùng **Đính kèm trang vào chat** trong trình duyệt gắn với cửa sổ chính. App đưa văn bản hiển thị và một số liên kết của tab vào bản nháp dưới dạng tệp văn bản. Bấm **Gửi** để chuyển nội dung cho model.

Trong cả Standard Mode và Code Mode, Apex chạy song song tối đa ba lời gọi web liên tiếp cùng loại trong một phản hồi và trả kết quả theo thứ tự gọi. Các bước cần dữ liệu từ bước trước được gửi ở phản hồi sau. Mỗi trang lỗi có kết quả riêng. Web chạy ở Rust và hỗ trợ HTML, văn bản thuần và Markdown trên HTTPS công khai. Công cụ chạy lệnh và sandbox Code Mode tiếp tục chạy offline. Nếu Code Mode thiếu dự án, script lỗi hoặc nhiều lần không có đầu ra, Agent có thể chuyển sang công cụ thường trong lượt hiện tại. Khi nhận diện yêu cầu tra web mà model định kết thúc trước khi gọi công cụ, Apex thử lại với công cụ web thường. Chế độ phê duyệt và tùy chọn Code Mode của phiên được giữ riêng.

## Thư viện skill

Mở **Thư viện** từ thanh điều hướng. Cột trái có **Tất cả skill**, **Frontend**, **Backend** và **Security**. Frontend dùng biểu tượng bố cục web, Backend dùng biểu tượng máy chủ. Vùng giữa có ô tìm kiếm theo tên hoặc mô tả và các thẻ ghi tên, nhóm, mục đích của skill. Frontend hiện có `frontend-folder-architecture` và `ui-components`. Backend và Security đã có danh mục để bổ sung skill.

Bấm thẻ để đọc quy tắc cốt lõi, hướng dẫn và mẫu mã trong **một tài liệu Markdown cuộn liền**. Giao diện chuyển các thẻ cấu trúc như `<core_rules>` thành đề mục đọc được và giữ nguyên các khối mã. Nút quay lại trên tiêu đề đưa về danh sách đang duyệt.

Kho nằm tại `AgentHarnessLocal-library/` bên trong Frontend. [Mục lục tổng](AgentHarnessLocal-library/skills/layer-1/skill-catalog.md) dẫn tới từng nhóm. Bốn tầng gồm mục lục, khai báo, hướng dẫn và ví dụ. [web-tool-index.md](AgentHarnessLocal-library/system-prompts/tools/web-tool-index.md) là danh mục công cụ. [web-research.md](AgentHarnessLocal-library/system-prompts/tools/web-research.md) mô tả nghiệp vụ tra cứu. Hướng dẫn và ví dụ web nằm trong [skills/web-research/](AgentHarnessLocal-library/skills/web-research/). Các nhóm khác dùng `SKILL.md` trong `skills/layer-2/`. Khi build, Frontend đọc các file Markdown ở tầng 2–4 và đóng gói chúng cùng giao diện. Danh mục web trả tài liệu nghiệp vụ trong `researchGuide`. Lệnh `read_skill` vẫn đọc được tài liệu bổ trợ đã đăng ký.

## Icon theo loại tệp

Cây thư mục nhận diện tên/đuôi file bằng getFileIcon.util.ts: React TSX/JSX, TS/JS, Python, Go, Rust, HTML/CSS, Vue/Svelte, Java/C/C++/.NET/PHP và các định dạng JSON/Markdown/Docker/Git/PowerShell/log/ảnh/nén/khóa. Tổng34 loại icon từ React Icons, mỗi loại có wrapper TSX và ID tại assets/icons/FileTypes; file chưa biết giữ icon File. Màu nhận diện nằm trong tokens.css, hiển thị16px. Không đọc nội dung file hoặc cần mạng để chọn icon. Đây là tích hợp trực tiếp, chưa phải hệ thống cài extension VS Code. License và attribution được đóng gói trong licenses/react-icons.txt.

## Menu ba chấm và tiêu đề phiên

Menu phiên rộng280px, bo16px, hàng30px; icon16px và lề/control gap12px theo token. Phím R/P/W hoạt động khi menu mở (Rename, Pin/Unpin, Open in new window). Copy và Move to project dùng flyout neo theo hàng, đổi hướng khi sát mép; các menu con tự đóng khi menu chính đóng. Listener bàn phím gắn vào ownerDocument và dọn khi đóng/unmount. Archive/Archived tạm ẩn bằng CHAT_ARCHIVE_ENABLED=false theo yêu cầu; dữ liệu không bị xóa, chưa thêm Settings.

Tên phiên tự rút gọn dòng đầu của nội dung đang nhập thành tối đa60 ký tự trước tin nhắn đầu tiên, không cần gọi model. Header và danh sách phiên dùng cùng session.title. Đổi tên thủ công được bảo vệ khỏi cập nhật bản nháp; tên nhánh cũng được giữ. Sau khi có lịch sử gửi, nhập tiếp không thay tiêu đề đầu tiên.

## Khung Code ở giữa

Trên thanh chính có các mục **Trò chuyện**, **Mã nguồn** và **Trình duyệt**. Để mở tệp cục bộ trong **Mã nguồn**, bấm tệp trong cây thư mục bên phải. Mỗi file có tab riêng để chuyển, đóng và giữ vị trí cuộn. Đóng tab cuối quay về Chat; bản nháp/phiên không bị tháo khi đổi chế độ. Có số dòng, tô cú pháp và Reload file để đọc lại thay đổi bên ngoài. Chọn tab file thuộc dự án khác mở đúng cây và highlight file đó.

Toolbar Code có **View / Edit**, Save và Refresh; không còn nhãn Read only hay footer đường dẫn/mã hóa. View/Edit dùng chung cho cả cây dự án, áp dụng cả file mở thêm và giữ khi đóng hết tab; mỗi dự án giữ chế độ riêng trong lần chạy app. Mỗi file giữ bản nháp riêng; View cũng hiển thị bản sửa. **Ctrl+S** lưu, Tab/Shift+Tab căn lề; đóng/tải lại file hoặc đóng app khi chưa lưu có xác nhận. Save trong app Linux dùng capability của file/thư mục đã chọn, kiểm tra phiên bản trước khi thay file nguyên tử; nếu phát hiện thay đổi bên ngoài thì giữ nháp và báo lỗi. Giữ BOM/mã hóa, kiểu xuống dòng, quyền thực thi, ACL và xattr (GNU coreutils `/usr/bin/cp`); từ chối hard link để tránh tách liên kết. Kiểm tra phiên bản là optimistic, không khóa các trình sửa file bên ngoài. Bản web chỉ sửa nháp; không ghi đè file thật. Preview hỗ trợ UTF-8 và UTF-16 có BOM, tối đa1MiB và20.000 dòng; binary hoặc file vượt giới hạn hiển thị lỗi. File lớn hơn100.000 ký tự vẫn đọc nhưng bỏ tô cú pháp để tránh chậm. Grammar chỉ nạp khi cần Code bằng chunk riêng; không dùng nội dung file làm HTML hoặc script.

Native IPC chỉ nhận capability của file được chọn hoặc root thư mục đã cấp; chặn traversal, link ra ngoài root, kiểm tra fd Linux, chỉ mở O_RDONLY và luôn đóng descriptor. Web fallback giữ File/FileSystemHandle thật theo thư mục đã chọn. Không có network/upload cho việc xem file, không theo dõi thay đổi tự động.


## Tách cửa sổ Mã nguồn

Bấm **Tách cửa sổ Mã nguồn** trên thanh công cụ Mã nguồn để đưa trình xem và sửa sang một cửa sổ Apex Local riêng. Cây thư mục ở cửa sổ chính. Bấm tệp từ cây để mở đúng tab ở cửa sổ rời, hoặc chọn tab ở cửa sổ rời để cập nhật tệp được đánh dấu trong cây. Khi cửa sổ rời đang mở, bấm tệp không chuyển màn Trò chuyện sang Mã nguồn. Nếu cửa sổ rời đã đóng, tệp mở trong khung Mã nguồn của app chính. Cửa sổ chính giữ các tab và bản nháp, đồng thời thực hiện lưu tệp. **Ghép Mã nguồn về ứng dụng** hoặc đóng cửa sổ rời sẽ đưa trình soạn thảo về cửa sổ chính. Tính năng áp dụng cho dự án cục bộ.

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

## Phông chữ và cỡ chữ giao diện

Trong **Cài đặt → Giao diện → Chữ hiển thị**, chọn phông Inter, phông hệ thống, Noto Sans, Liberation Sans hoặc DejaVu Serif. Cỡ chữ giao diện có các mức 12, 14, 16 và 18 px. Lựa chọn áp dụng ngay, đồng bộ sang các cửa sổ của app và được lưu qua lần khởi động sau. Mã nguồn và Terminal giữ phông monospace riêng.

## Models và kết nối API
**Cài đặt → Mô hình** gồm bảng kết nối API, bảng mô hình đã lưu và mục Google Colab. Nút **Thêm kết nối** và **Thêm mô hình** nằm phía trên bảng tương ứng. Google Colab hiển thị trạng thái kết nối và một thao tác theo trạng thái hiện tại. Chọn **Kết nối** để mở luồng kết nối hoặc **Kiểm tra** sau khi đã kết nối. Form kết nối nhận Base URL cùng máy, LAN, VPN hoặc cloud, chuẩn OpenAI-compatible, Ollama hoặc Anthropic và thông tin xác thực tùy chọn. API key được che mặc định và có nút hiện khi cần. Form mô hình nhận Model ID, tên hiển thị và khả năng Thinking. Xóa kết nối cần xác nhận và xóa cả các mô hình phụ thuộc.

**Google Colab** — Trong **Cài đặt → Mô hình → Google Colab**, tích các mô hình rồi bấm **Kết nối**. Xác nhận liên kết trên Colab và chọn GPU. Apex chờ ghép nối, cài thư viện và tự nạp các mô hình được tích. Nếu Colab đang dùng CPU, chuyển sang GPU rồi bấm **Kết nối** lại. Khi thay đổi lựa chọn, bấm **Cập nhật** để giải phóng các mô hình bỏ chọn và nạp thêm. **Kiểm tra** đọc lại trạng thái khi lựa chọn đã khớp. Hãy đợi các phiên đang sinh trả lời xong trước khi đổi.

**Thêm mô hình** mở hộp thoại riêng cho Hugging Face. Nhập `chủ-sở-hữu/tên-repo` và rời ô ID hoặc bấm **Kiểm tra** để đọc cấu hình công khai. Kiểm tra lại gợi ý ngữ cảnh, Thinking và gọi công cụ. Có thể nhập thủ công. **Lưu** ghi cấu hình trên máy và tích model mới. Sửa hoặc xóa bằng biểu tượng cạnh tên model tự thêm. Dùng model chat dạng causal LM hỗ trợ Transformers, có chat template và safetensors, không cần mã tùy chỉnh hay quyền tải riêng. Tùy chọn 4-bit và 8-bit dùng bitsandbytes. Khả năng chạy phụ thuộc GPU và model.

**Hai phiên song song** dùng cùng hoặc khác model trên một notebook. Nút **Dừng** chỉ áp dụng cho phiên đó. [Notebook](src/assets/notebooks/apex-colab-qwen3.ipynb) vẫn hỗ trợ chạy thủ công ô 1–6 và kiểm thử song song ô 7–8. Ô 3 trong bản xem trước, bản tải xuống và notebook mẫu hiển thị danh sách model đã tích. Khi đã kết nối, thay đổi lựa chọn tự sửa mã ô 3. Bấm **Cập nhật** để áp dụng thay đổi lên GPU. Với notebook Drive, Apex chỉ sửa ô chọn mô hình có dấu nhận diện của Apex.

Ô **Thử phản hồi** nằm ngay dưới **Giới hạn gọi công cụ** trong trang **Cài đặt → Mô hình**. Bộ chọn dưới ô nhập hiển thị mô hình có kết nối đã lưu cùng tên nhà cung cấp. Mô hình Colab luôn hiện và có thể chọn sau khi kết nối. Mô hình mặc định được chọn trước nếu có. Mỗi lượt gửi chỉ chứa câu vừa nhập và chỉ dẫn trả lời theo ngôn ngữ của câu hỏi. Apex yêu cầu tắt Thinking theo adapter, không cung cấp công cụ và không lưu cuộc thử vào lịch sử chat. Ô thử chỉ hiện lượt gần nhất trong lúc mở trang cài đặt.

Cấu hình được lưu tại dữ liệu ứng dụng trên máy bằng Rust, không nằm trong mã nguồn. Chat chính/chat riêng đồng bộ danh sách model; model mặc định được gắn khi tạo chat, lựa chọn và Thinking lưu theo phiên. Mô hình không hỗ trợ sẽ khóa Thinking. Lưu cấu hình tham gia rào chắn đóng cửa sổ. Test connection kiểm tra endpoint metadata; Test model gửi một prompt kiểm tra ngắn đến đúng Model ID. Vòng lặp agent dùng các adapter hỗ trợ gọi công cụ.

Bộ chọn model ở chat có nút **+ Add model**, dẫn tới Settings → Models; chat native tách riêng đưa cửa sổ chính về đúng mục này. Tên kết nối/nhà cung cấp, API format, tên model và Model ID đều nhập tay. Hosting, Authentication và chọn kết nối dùng menu của app. Add model luôn mở form kể cả chưa có kết nối; thêm kết nối trong cửa sổ con sẽ quay lại model với bản nháp được giữ nguyên.

### Thời gian chờ và giới hạn gọi công cụ

Hai mục ở cuối **Cài đặt → Mô hình** dùng menu **Không giới hạn** hoặc **Đặt giới hạn**. Chọn **Đặt giới hạn**, nhập số nguyên dương rồi bấm **Lưu**. Chọn lại **Không giới hạn** và lưu để bỏ mức đã đặt. Mặc định cả hai mục là **Không giới hạn** khi chưa có cấu hình. Giá trị được lưu cục bộ và dùng chung cho các mô hình.

- **Thời gian chờ mô hình** tính bằng giây cho mỗi lần gọi mô hình, gồm thời gian nhận phản hồi theo luồng. Tùy chọn áp dụng cho mô hình qua API và Colab, trong chat và các phép thử gọi mô hình.
- **Giới hạn gọi công cụ** tính số lời gọi do agent đề xuất trong một lượt trả lời. Một lần gọi Code Mode tính là một lời gọi. Khi chạm giới hạn, Apex trả kết quả đã thực hiện và đánh dấu các lệnh còn lại trong nhóm là chưa chạy để model tổng kết. Thao tác đã hoàn tất vẫn được giữ trong chat. Lượt mới có bộ đếm mới.

## Kiểm tra kết nối mô hình bằng Rust
Trong cửa sổ kết nối có **Test connection**; trong cửa sổ model có **Test model**. Hỗ trợ API format nhập tay `openai`, `openai-compatible`, `ollama`, `anthropic` (không phân biệt hoa/thường với các tên chuẩn này). Tên nhà cung cấp và Model ID vẫn do người dùng nhập, không lấy từ danh sách bắt buộc. Chuẩn tùy biến chưa có adapter trả lỗi rõ ràng, không đoán JSON theo tên hãng.

Mở app, lưu cấu hình hoặc chọn model không tự gọi server. Test connection kiểm tra metadata, với thời hạn yêu cầu 60 giây. Danh sách rỗng vẫn có thể là API hợp lệ. Test model gửi `Reply with OK only.` với giới hạn 32 token và dùng **Thời gian chờ mô hình** đã lưu. Các yêu cầu dùng HTTP client Rust, hỗ trợ localhost, LAN, VPN và cloud, kiểm tra TLS và dành tối đa 5 giây để thiết lập kết nối. Có tối đa 2 phép thử đồng thời, với phản hồi tối đa 1 MiB. Client không tự theo redirect hoặc proxy của môi trường. [Cấu hình giới hạn](src-tauri/src/config.rs).

`bearer` dùng Authorization; `api-key` dùng x-api-key với Anthropic và api-key với các adapter khác. OpenAI có thể đổi max_tokens sang max_completion_tokens nếu server từ chối rõ tham số cũ. Lỗi không đưa nội dung phản hồi server hoặc key lên UI. Kết quả phép thử chỉ có hiệu lực cho bản nháp đang kiểm tra; sửa cấu hình hoặc đóng form sẽ bỏ kết quả cũ.

Kiểm thử tự động dùng server HTTP giả lập trên loopback, không sử dụng API key cá nhân hay gọi nhà cung cấp thật. Hợp đồng giao thức tham chiếu [OpenAI Chat Completions](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create), [Ollama Chat](https://docs.ollama.com/api/chat), [Anthropic Messages](https://platform.claude.com/docs/en/api/messages).

## Chat API thật
Send gửi lịch sử văn bản và các tệp code UTF-8 được đính kèm rõ ràng. Bản nháp được lưu trước khi đặt lease; tin người dùng được lưu trước khi gọi model. Phản hồi cập nhật theo luồng từ server và lưu tên, ID model cùng Thinking do API cung cấp. Có Waiting, Stop và Retry; Retry không nhân đôi tin người dùng. Tệp nhị phân/ảnh chưa được gửi theo dạng vision, có lỗi rõ ràng thay vì âm thầm bỏ tệp.

Rust đặt lease riêng từng session để chat chính/chat tách không gửi trùng. Key được đọc từ cấu hình local ở Rust; các request chat của FE chỉ chứa ID. Stop hủy HTTP bằng oneshot/select; đóng/reload cửa sổ hoặc xóa phiên cũng hủy request. Lease chỉ được giải phóng sau khi FE lưu phản hồi. Không retry lỗi mạng tự động. Chế độ ask yêu cầu duyệt trước khi ghi, xóa hoặc chạy. Chế độ assisted tự ghi trong dự án và chạy trong box offline, đồng thời yêu cầu duyệt mỗi lần xóa tệp. Chế độ full thực hiện các thao tác này trong phạm vi dự án mà không hỏi từng lần. Chat hiển thị diff và kết quả cho cả ba chế độ. Lỗi/giới hạn không tự xóa lịch sử, không cắt bớt context âm thầm. Giới hạn mặc định:200 tin,512KiB context,4096 output token,2 lượt chat đồng thời. Chat không giới hạn tổng thời gian sinh phản hồi; lease giữ đến khi hoàn tất/lưu xong, Dừng hoặc đóng/xóa phiên, không tự hết hạn theo đồng hồ.

Thinking dùng tham số của từng chuẩn: OpenAI reasoning_effort, Ollama think, Anthropic adaptive với fallback manual chỉ khi server từ chối rõ adaptive. Nếu model không hỗ trợ tắt Thinking, app báo lỗi để người dùng đổi lựa chọn, không âm thầm bật chế độ mặc định tốn thêm chi phí.

## Dán Terminal Linux
Ctrl+V / Ctrl+Shift+V đọc GTK CLIPBOARD qua command native cố định và đưa qua xterm.paste để giữ cơ chế bracketed paste. Ctrl+Shift+C sao chép vùng chọn; Ctrl+C vẫn gửi interrupt. Output chỉ đọc, phiên đã kết thúc hoặc emulator đã tháo không nhận paste. Kiểm thử nền không mở cửa sổ và không thao tác clipboard cá nhân; tương tác GTK thực tế cần người dùng thử trong app.

## Phản hồi chat theo luồng
Chat nhận SSE (OpenAI-compatible/Anthropic) hoặc NDJSON (Ollama) trực tiếp từ Rust và cập nhật nội dung ngay khi server gửi; không dùng hiệu ứng gõ giả. Thinking được cập nhật riêng. Stop/lỗi giữ phần đã nhận, Retry thay phần gián đoạn và không nhân đôi tin người dùng. Đóng/reload cửa sổ lưu phần đã nhận bằng revision và ID tin gốc. Server bỏ qua `stream: true` và trả JSON thường vẫn đọc được, nhưng chỉ hiển thị khi phản hồi đó hoàn tất.

Cây Folder theo dự án của phiên chat đang chọn. New chat ngoài dự án mở cây trống; New chat trong dự án và chọn lại phiên thuộc dự án mở đúng cây tương ứng. Tạo dự án khi đang ở một chat đã thuộc dự án khác tạo phiên mới, giữ nguyên liên kết của phiên cũ. Kết quả mở thư mục trả về muộn không được thay cây của phiên mới.

Cây dự án cục bộ hỗ trợ tạo tệp hoặc thư mục, đổi tên và xóa từ thanh công cụ hoặc menu ngữ cảnh. Khi focus hoặc con trỏ nằm trong cây, **Ctrl+A** chọn các mục đang hiển thị. **Ctrl+C**, **Ctrl+X** và **Ctrl+V** sao chép, cắt và dán các mục đã chọn. Khi trùng tên, chọn giữ cả hai, bỏ qua hoặc hủy dán. **Delete** mở xác nhận xóa.

Khi lượt chat dùng Colab nhận lỗi mất kết nối, Apex hiện hộp thoại **Để sau** hoặc **Kết nối lại**. Chọn kết nối lại để mở phần Google Colab trong **Cài đặt → Mô hình**.

Tin nhắn có icon Copy; phản hồi cuối có Regenerate. Tạo lại gửi lịch sử tới đúng câu hỏi cuối, giữ câu trả lời cũ nếu thất bại và chỉ thay khi thành công. Giờ gửi lưu theo từng tin nhắn mới; tin cũ không có timestamp sẽ không hiển thị giờ phỏng đoán. Clipboard của chat trên Linux dùng GTK qua IPC tin cậy, độc lập với cửa sổ sở hữu Terminal.

Chat hiển thị Markdown/GFM và khối code tô màu cùng bộ token của cửa sổ Code. Mỗi khối có tên ngôn ngữ, cuộn ngang và Copy code (không kèm dấu fence); hỗ trợ fence chưa đóng khi đang streaming. HTML từ model không được thực thi, ảnh trong Markdown không tự tải. Nội dung gốc vẫn giữ nguyên để sao chép/lưu; phản hồi quá lớn dùng text nguyên vẹn để tránh parse quá nặng.

Thinking là dòng trạng thái mở rộng có thời gian do Rust đo từ thinking delta đầu tới content delta đầu; Stop đóng băng đồng hồ. Thời gian lưu cùng phản hồi, còn tin cũ không có số đo sẽ không tự tạo thời gian. Thao tác của tin người dùng căn theo mép phải bong bóng.

Khối code có Run cho Python, Bash, PowerShell và JavaScript. Mỗi lần Run tạo box Linux mới bằng Bubblewrap, dùng bản sao riêng của dự án; chat độc lập dùng workspace rỗng. Dự án gốc không được mount hay ghi ngược. JavaScript import từ bản sao dự án. Box có filesystem, PID, mạng riêng (mặc định offline), HOME/tmp riêng và môi trường đã làm sạch; runtime hệ thống chỉ đọc. Đây là cách ly namespace dùng chung kernel Linux, không phải máy ảo. Thiếu Bubblewrap thì báo lỗi, không chạy trực tiếp trên máy thay thế.

Kết quả chạy thật hiển thị ngay dưới code, có Stop, trạng thái và mã thoát. Chạy xong, Stop hoặc đóng run sẽ xóa box cùng toàn bộ tệp phát sinh, chỉ giữ đầu ra và trạng thái trong phần kết quả. Code/kết quả thu gọn độc lập; thu gọn giữ tiến trình, rời đoạn mã dọn tiến trình riêng. Core giữ tối đa 1 MiB mỗi kết quả sau khi nhận hết output và giải phóng PTY. Box tạm nằm trong `~/.cache/agent-harness-local/code-boxes`; bản sao bỏ qua `.git`, giới hạn 2 GiB/200.000 mục/128 tầng ở config Rust. Box sót do app thoát bất thường được dọn lần khởi động sau. Chỉ nút Run mới thực thi; không tự chạy khi model streaming hoặc render, không tự cài runtime/thư viện. Terminal chính của app vẫn độc lập.

Chân tin nhắn người dùng hiện khi hover gần/focus trên máy dùng chuột; màn hình cảm ứng luôn có thao tác. Giữ khoảng trống footer để không nhảy bố cục.

Thanh mốc bên trái cho xem trước từng tin nhắn người dùng khi rê chuột. Bấm mốc để nhảy tới tin nhắn đó. Nút xuống cuối xuất hiện khi đã cuộn lên xa, dùng ba chấm trong giai đoạn Thinking và mũi tên ở các trạng thái còn lại. Về cuối chat thì nút tự ẩn.

Cây Folder cập nhật theo thay đổi từ agent qua sự kiện native. Khi panel đang mở, các nhánh đã tải cũng được kiểm tra mỗi 500 ms để nhận thay đổi từ Terminal hoặc công cụ ngoài app.

## Quyền agent

Settings → Permissions cho phép chọn quyền mặc định cho chat mới và so sánh ba chế độ. Tùy chọn lưu trên máy, áp dụng cho chat tạo mới trong lẫn ngoài dự án. Các chat hiện có giữ quyền riêng đã lưu.

Nguồn quyết định là `src-tauri/src/services/permissions/`, cấu hình giới hạn nằm trong `src-tauri/src/config.rs`. Mode và phạm vi dự án được Rust đọc từ phiên/Store, không lấy từ tham số của model.

| Hành động trong phạm vi dự án | Ask for approval | Approve for me | Full access |
|---|---|---|---|
| Đọc, liệt kê, tìm kiếm | Cho phép | Cho phép | Cho phép |
| Tạo thư mục, tạo và sửa tệp | Cần duyệt | Cho phép | Cho phép |
| Xóa | Cần duyệt | Cần duyệt | Cho phép |
| Chạy trong box offline riêng | Cần duyệt | Cho phép | Cho phép |
| Ra ngoài dự án, shell host, mạng | Chặn | Chặn | Chặn |

Cả ba mode chặn symlink, hardlink của regular file, tệp đặc biệt, thư mục gốc máy/home, appdata/cache riêng và các tên nhạy cảm theo config (`.git`, `.env*`, `.ssh`, khóa `.pem`/`.key`...). Các tên này là danh sách bảo vệ cụ thể, không phải bộ phát hiện mọi loại bí mật. Chat không gắn dự án chỉ có thể xin box rỗng. Ghi tệp mới yêu cầu thư mục cha đã tồn tại; không được xóa root dự án.

Native `permission_check` chỉ tạo preflight/vé, `permission_respond` chỉ duyệt hoặc hủy vé từ cửa sổ main/chat tin cậy. Không có IPC thực thi. Vé gắn owner, phiên, action/digest, thế hệ native của phiên/dự án, mode và dấu vết đường dẫn; kiểm tra lại khi duyệt và tiêu thụ. Vé chỉ dùng một lần, không lưu qua restart, bị dọn khi đóng/reload owner. Số vé chờ bị giới hạn trong config; cả vé tự cho phép cũng hủy được. Mode cũ thiếu giá trị dùng ask; mode không hợp lệ bị từ chối khi lưu.

`PermissionGate::consume` cấp Permit native không clone/serialize cho executor. Agent kiểm tra digest với payload thật, descriptor/no-follow, baseline và root trước khi áp dụng; box agent dùng bản sao đã lọc vùng bảo vệ qua `OfflineFilteredBox`, khác snapshot Run thủ công. Terminal, editor và Run người dùng bấm vẫn độc lập. Không có tự nâng quyền bằng prompt hoặc dữ liệu model.


## Vòng lặp agent và duyệt thao tác

Chọn chế độ quyền trong chat và một model hỗ trợ gọi công cụ. OpenAI-compatible, Ollama và Anthropic có adapter riêng; model không có tool calling chỉ trả lời văn bản hoặc báo lỗi API, không chạy code từ Markdown. AI nhận system instruction về quyền hiện tại, vùng dự án, box offline và cách xử lý từ chối; Rust vẫn kiểm soát độc lập.

Ở chế độ thường, agent có `list_files`, `read_file`, `search_files`, `create_directory`, `write_file`, `edit_file`, `copy_file`, `delete_file` và `run_command`. `copy_file` sao chép một tệp trong dự án bằng đường dẫn nguồn và đích. Đích phải chưa tồn tại và thao tác áp dụng quyền ghi của phiên. Công cụ tạo thư mục tạo một thư mục trong thư mục cha đã có. Đọc/tìm kiếm được tự thực hiện trong phạm vi được phép. Tạo/sửa có diff trong chat; xóa chỉ file thường có diff xóa; lệnh hiển thị command, shell và `/workspace`. Thẻ chat có ✓ Approve once / ✕ Reject, trạng thái, stdout và exit code thật. Từ chối không thay đổi dữ liệu và được trả lại model; cùng thao tác đã từ chối không hỏi lặp lại trong lượt đó. Nếu file/phạm vi đã thay đổi, vé cũ không được dùng.

Khi chat gắn với dự án, agent dùng `list_files` để liệt kê một cấp, `search_files` để lấy các dòng khớp từ khóa và `read_file` để đọc tệp UTF-8 với số dòng. Dùng `offset` (dòng bắt đầu, tính từ 1) và `limit` (số dòng) để đọc đúng đoạn cần sửa. Mỗi kết quả đọc hoặc tìm kiếm được giới hạn 8 KiB và có dấu báo khi phải rút ngắn. API model nhận kết quả công cụ theo từng lượt. Đính kèm qua dấu **+** vẫn gửi nội dung các tệp văn bản được chọn làm ngữ cảnh tin nhắn.

Khi phân tích dự án, model tự chọn tệp cần đọc và viết báo cáo. Các báo cáo có cấu trúc đã lưu trong lịch sử cũ vẫn hiển thị như trước.

Nếu Ollama kết thúc một lượt chỉ có Thinking, chưa gửi văn bản hoặc lệnh gọi công cụ, app thử lại bước đó một lần với Thinking tắt và giữ chế độ này đến hết lượt hiện tại. Lệnh gọi công cụ chưa hoàn chỉnh do hết ngân sách sinh vẫn bị từ chối.

Apex cho phép model tiếp tục qua nhiều vòng và gửi nhiều lời gọi trong cùng một phản hồi. Các thao tác được xử lý lần lượt theo quyền của phiên. Ngữ cảnh và đầu ra vẫn có giới hạn dung lượng. Yêu cầu ghi nội dung đã có nhận kết quả `unchanged`. Khi cần đọc tệp trước khi sửa, model nhận kết quả `read_required` kèm hướng dẫn đọc hoặc chuyển sang bước khác. Apex gửi các kết quả này về model trong cùng lượt để tiếp tục công việc.

Nếu `old_string` không khớp, Apex trả lỗi gốc và gợi ý vùng cần đọc lại bằng `read_file`. Trước khi tiếp tục thay đổi tệp đó, model phải đọc lại nội dung hiện hành. Model có thể dùng `edit_file` với đoạn chính xác hoặc gọi `write_file` nếu cần thay toàn bộ tệp. Cả hai vẫn đi qua chế độ quyền đang chọn.

Mỗi command được duyệt chạy trong box mới, offline, không ghi về dự án gốc; box xóa khi xong hoặc Stop. Dùng `edit_file` để thay đúng đoạn văn bản trong tệp đã có, hoặc `write_file` để tạo tệp hay thay toàn bộ nội dung. `edit_file` yêu cầu model gọi `read_file` trực tiếp trong lượt hiện tại, kể cả khi bật Code Mode. Nếu nội dung đã đổi kể từ lần đọc, model phải đọc lại. `old_string` cần khớp duy nhất, trừ khi đặt `replace_all: true`. Các thao tác ghi áp dụng quyền phê duyệt của chat. Sau khi ghi, Apex đọc lại tệp để xác nhận kết quả trước khi báo thành công cho model. Executor recheck baseline ngay trước rename/unlink; đây không phải filesystem transaction CAS chống mọi thay đổi đồng thời từ tiến trình ngoài. Tệp mới dùng NOREPLACE để không ghi đè file vừa xuất hiện.

Duyệt chỉ nhận ID/true-false từ UI sở hữu lượt chạy; payload nằm trong Rust. Lịch sử và cửa sổ xem từ xa không thể duyệt lại. Stop, đóng/reload owner hoặc đổi mode/root sẽ hủy pending/run; thao tác đã commit được giữ trạng thái thật trước snapshot hủy. Activities lưu cùng message, kể cả phản hồi chỉ có công cụ hoặc bị gián đoạn; Retry/Regenerate giữ lịch sử thao tác và không khôi phục quyền cũ. Thinking/signature Anthropic được giữ native qua tool rounds, không đưa chữ ký/opaque blocks sang UI.

Sơ đồ chi tiết: [Luồng duyệt từng thao tác](docs/superpowers/specs/2026-12-13-ask-approval-agent-design.md). Kiểm thử tích hợp dùng model HTTP giả và project fixture, không dùng API key/máy chủ cá nhân.

Trong box Linux, lệnh `python` được ánh xạ riêng sang Python 3 khi runtime có sẵn, nên các đoạn Bash như `python sort_words.py` chạy được cả qua Run thủ công và agent đã được duyệt. Không tạo alias hoặc sửa PATH trên máy chủ; lệnh gợi ý mới của agent ưu tiên `python3`.


Trong **Hoạt động công cụ**, Apex mở nhóm mặc định và hiển thị trực tiếp tên tool, đường dẫn, lệnh terminal hoặc script Code Mode, diff và log gốc. Nếu công cụ ghi hoặc chạy mã bị từ chối trước khi có diff hay lệnh đã xác thực, bản ghi hiện đoạn mã Apex đã nhận, trong giới hạn lưu trữ. Nhãn **Thành công** hoặc **Thất bại**, cùng mã thoát nếu có, nằm ở chân thẻ. Những bản ghi cũ chỉ hiển thị dữ liệu đã lưu từ lúc chạy.

Apex gửi [system-root.md](AgentHarnessLocal-library/system-prompts/system-root.md) và khối `runtime_environment` do Rust tạo từ phiên. BE kiểm tra nội bộ bốn nhóm tài liệu mode, dự án, quyền và phân tích theo [routing-contract.md](AgentHarnessLocal-library/system-prompts/routing-contract.md).

- `check_environment` nhận `{}` và báo dữ liệu phiên cùng tình trạng kiểm tra nội bộ của bốn tài liệu. Model có thể dùng lệnh này khi người dùng mô tả trạng thái dự án khác với thông tin đang có.
- `read_prompt_document` nhận `item=analysis` để trả `query-analysis.md`. Các mục `mode`, `project` và `approval` trả hướng dẫn tương ứng của phiên khi model cần tra.
- `read_tool_catalog` nhận nhánh `code` hoặc `web` và trả catalog phù hợp với môi trường. Model có thể tra thêm nhánh trong cùng lượt.
- `read_tool_guide` nhận `branch` và tên `tool` để đọc hướng dẫn. Tài liệu trả về gồm `document.name`, `document.path` và `document.content`.

Apex công bố `check_environment` và `read_prompt_document` ở yêu cầu đầu. Quy tắc `first_step` yêu cầu model gọi `read_prompt_document(item=analysis)` trước khi phân tích yêu cầu. Backend vẫn có thể nhận câu trả lời trực tiếp nếu model bỏ qua bước này. Xem [cách kiểm tra model đã đọc repo](../AgentHarnessLocal-docs/system-prompt-routing-map.md). Sau analysis, model có `read_tool_catalog`. Sau catalog, model có `read_tool_guide`. Sau guide, model nhận schema công cụ tương ứng. Backend tiếp tục kiểm tra tham số, quyền, đường dẫn, giới hạn thực thi và phê duyệt trước khi chạy thao tác.

**Apex tự nạp** hiển thị tài liệu và môi trường mà Rust gửi. **Model gọi** hiển thị tên lệnh, tham số, trạng thái và kết quả tra cứu. `already_read` cho biết tài liệu đã được trả trong lượt và tra cứu không trừ hạn mức thao tác. Khi Code Mode tự chuyển sang Standard, bản cập nhật môi trường xuất hiện sau hoạt động chuyển chế độ. Các bản ghi cũ giữ nhãn và dữ liệu của lượt gốc.

Luồng chat và nhật ký prompt có smoke test với model giả lập trên desktop. Chạy `npm run build` rồi `npm run desktop:smoke -- --prompt` để kiểm tra cả phiên có và chưa có dự án.

Chat và kiểm tra kết nối dùng chung bảng [mã lỗi HTTP của mô hình](src/config/modelHttpErrors.config.json). Tiêu đề chẩn đoán hiển thị mã HTTP thực nhận và loại lỗi. Với `402 payment_required`, kiểm tra thanh toán trước khi gửi lại. Với `503 service_unavailable`, chat có thể tự thử lại trong giới hạn của lượt. Nếu không nhận được phản hồi HTTP, Apex chỉ hiển thị mã lỗi nội bộ.

Khi model trả lỗi, **Phản hồi mô hình** trong chat hiển thị mã lỗi, trạng thái HTTP, `finish_reason` (kể cả `done_reason` hoặc `stop_reason`), lỗi phân tích, số token nếu nhà cung cấp gửi và số lần thử lại. `null` nghĩa là không nhận được trường đó. Khung **Phản hồi thô** có thể thu gọn và cuộn riêng. Apex lưu cùng phiên toàn bộ phần thân phản hồi đã nhận, giữ nguyên văn bản UTF-8 và dùng Base64 nếu dãy byte không hợp lệ. Giới hạn nhận dữ liệu qua mạng vẫn áp dụng. Log không kèm header yêu cầu nhưng có thể chứa thông tin nhạy cảm do model trả về. Kiểm tra trước khi chia sẻ. Apex không gửi log thô vào lịch sử model.

Khi từ chối một lệnh đã đọc được, Apex ghi `tool_error` với vị trí lệnh tính từ 1 trong nhóm, tên công cụ và mã `UNKNOWN_TOOL`, `INVALID_TOOL_ARGUMENTS` hoặc `INVALID_TOOL_CALL_ID`. Trường `issues` chỉ ra tham số sai và yêu cầu tương ứng. Khi thử lại, `retry_feedback` lưu đúng lời nhắc sửa lỗi gửi cho model. Model tự gọi lệnh đọc tài liệu còn thiếu và tự gửi lệnh mới. Apex không đổi tên công cụ, chọn nhánh theo câu hỏi hay chạy một phần nhóm lệnh sai.

Với lỗi có thể thử lại, mỗi bước có một lần gọi ban đầu và tối đa ba lần sửa. Khi bước đó thành công, bộ đếm được đặt lại cho bước tiếp theo. Mỗi lần Apex chỉ nhắc bước hiện tại. Lỗi tham số được trả về theo lệnh đã gửi để model tự sửa. Khi thử lại, Apex tắt Suy nghĩ và giữ nguyên quyền cùng hạn mức công cụ. Hủy thủ công, lỗi xác thực hoặc thay đổi quyền không kích hoạt thử lại.

Trong cùng một bước, nếu model lặp lại tên công cụ và tham số của lệnh đã bị từ chối, Apex ghi lần lặp và dừng sớm, kể cả khi thứ tự các trường JSON thay đổi. Màn chat giữ phản hồi thô của từng lần trong chuỗi sửa lỗi. `retry_count` bằng 0 là lần đầu. `stop_reason` nhận `repeated_call` khi lặp, `retry_limit` khi hết lượt hoặc `accepted` khi phản hồi sửa đã qua kiểm tra định dạng. Trạng thái thực thi và phê duyệt công cụ vẫn được ghi riêng.

Khối log giữ khoảng trắng và xuống dòng. Nội dung dài có thể cuộn, còn bản ghi vượt giới hạn được rút ngắn. Khung Run thủ công vẫn có phiên đầu ra xterm và nút Stop riêng.

Run thủ công đã hoàn tất/Stop lưu transcript UTF-8 được bỏ ANSI/OSC, mã thoát và nguồn dự án vào `session.codeRuns` (8 kết quả gần nhất). Completion callback gắn phiên gốc, ghép snapshot mới nhất, không khôi phục phiên đã xóa; thoát tự nhiên vẫn đọc hết đuôi output trước khi đóng PTY. Lượt gửi chat kế tiếp tự bổ sung 4 kết quả gần nhất như dữ liệu không tin cậy, có cờ cắt ngắn theo giới hạn byte của config Rust; không tạo quyền duyệt và không tự khởi động request AI. Kết quả trước khi có tính năng này không được tái tạo từ màn hình; chạy lại để ghi vào context. Lưu context giữ dữ liệu trong phiên, không giữ box hoặc ghi tệp box về dự án gốc.


## Code Mode

Bật **Code Mode** trong ô chat của một phiên có dự án. Model chọn `language: "python"` hoặc `language: "java"` khi gọi `code_mode`. Các lời gọi cũ thiếu `language` vẫn chạy Python.

- **Python** dùng `list_files`, `search_files` và `read_file`. Có thể gom các bước đọc độc lập qua `parallel`. Chat hiển thị dấu vết các thao tác SDK này.
- **Java** nhận một tệp nguồn có `public static void main(String[] args)`. Dùng `java.nio.file` để xem bản sao dự án tại `/workspace` và `System.out.println` để trả kết quả. Cần JDK từ phiên bản 17 trở lên, cài trên hệ thống hoặc đặt tại `~/.local/lib/agent-harness-local/jdk`. Nội dung nguồn dùng cú pháp Java 17.

Cả hai chạy trên bản sao dự án chỉ đọc trong box Bubblewrap ngoại tuyến. Apex giới hạn thời gian, bộ nhớ và đầu ra, rồi trả phần đầu ra cho model. Kết nối API model do Apex quản lý bên ngoài box.

### Lỗi thiếu thư viện Python trong box

Code Mode dùng Python hệ thống trong box, với cờ cách ly `-I`. Apex không tự kích hoạt môi trường ảo của dự án hay cài các gói trong `requirements.txt`. Nếu script báo `ModuleNotFoundError: No module named 'flask'`, chạy ứng dụng bằng Python trong môi trường ảo qua terminal của dự án sau khi cài các phụ thuộc. `run_command` của agent cũng chạy trong box offline riêng, nên việc cài bằng terminal dự án và chạy lại Code Mode không tự chuyển các thư viện vào box.

Apex gửi đầu ra lỗi và mã thoát về model. Tính năng phát hiện script Code Mode lặp hiện theo dõi trường hợp script thoát thành công nhưng không sinh đầu ra. Model vẫn có thể gửi lại script đã thất bại với cùng lỗi import.

| Công cụ | Phạm vi hiện tại |
|---|---|
| `list_files`, `search_files`, `read_file` | Gọi trực tiếp ở cả hai chế độ. Trong sandbox Python cũng có thể dùng các hàm SDK tương ứng. |
| `create_directory`, `write_file`, `edit_file`, `copy_file`, `delete_file` | Gọi trực tiếp ở cả hai chế độ theo quyền của phiên. |
| `run_command` | Chạy lệnh shell trong môi trường cách ly ở cả hai chế độ. |
| `code_mode` | Chỉ khi bật Code Mode. Model tự chọn dùng sandbox Python hoặc Java, gọi trực tiếp công cụ Standard Mode hoặc kết hợp trong cùng lượt. |

Hiện Rust áp dụng từng thao tác thay đổi theo thứ tự. Khi thư mục cha còn thiếu, agent chờ tạo thư mục thành công rồi mới ghi tệp bên trong. Với **Yêu cầu phê duyệt**, Apex hiện diff của lượt ghi và chờ duyệt từng thao tác. Sau khi ghi tệp thành công, cây Folder cập nhật nhánh liên quan.

### Điều phối nhiều sửa đổi

Hướng mở rộng là dùng Code Mode để khảo sát tệp liên quan, nhận diện phụ thuộc và chuẩn bị thay đổi dựa trên bản sao chỉ đọc. Có thể chuẩn bị song song các sửa đổi ở tệp khác nhau khi mỗi sửa đổi có đủ dữ liệu đầu vào. Hai thao tác cùng sửa một tệp có thể được gộp thành một diff, hoặc áp dụng lần lượt và đọc lại nội dung mới trước bước tiếp theo.

Khi một bước cần kết quả từ bước trước, chẳng hạn tạo thư mục rồi ghi tệp bên trong hoặc sửa nơi gọi theo chữ ký hàm vừa đổi, kế hoạch cần giữ đúng thứ tự phụ thuộc. Khi áp dụng thay đổi thật, Rust vẫn kiểm tra nội dung gốc và quyền của phiên. Việc chuẩn bị diff trong box không cấp quyền ghi dự án.

Kiểm thử luồng với Qwen3 8B trên một dự án tạm đã xác nhận các bước tạo `frontend`, duyệt diff khi ghi `frontend/index.html`, kiểm tra nội dung trên đĩa và cập nhật cây Folder trong cửa sổ desktop.

## Bộ nhớ kiến trúc cấp 1

Bộ nhớ cấp 1 lưu lịch sử riêng cho từng chat. Trước một lượt gửi, khi lịch sử vượt ngưỡng dung lượng hoặc số tin nhắn, Apex dùng model đang chọn để tóm tắt các lượt cũ. Luồng này áp dụng cho kết nối API và Colab GPU. Phiên Colab dùng ngưỡng dung lượng riêng trong [config.rs](src-tauri/src/config.rs).

Apex lưu bản tóm tắt cục bộ theo phiên, gửi kèm các lượt gần đây và kết quả công cụ còn trong ngữ cảnh. Lịch sử gốc vẫn đầy đủ để xem lại. Khi tạo chat mới, cấp 1 bắt đầu với lịch sử của phiên mới.

## Xem các thay đổi

Thẻ thao tác trong chat vẫn mở được diff từng tệp. Nút **Xem các thay đổi** mở panel bên phải, hiển thị các tệp đã thay đổi trong lượt đã chọn, số dòng thêm/xóa và diff trước/sau cạnh nhau.

## Màu thay đổi mã

Settings → Personalization cho phép chọn màu riêng cho dòng thêm và dòng xóa bằng bộ chọn màu hoặc mã HEX. Bản xem trước dùng cùng khung diff với chat. Màu tùy chỉnh áp dụng cho nền dòng, dấu +/− và bộ đếm. Khôi phục mặc định dùng lại màu của giao diện hiện tại.

## Hoàn tác xóa tệp

Bấm **Hoàn tác** ở viền dưới bên phải thẻ xóa tệp. Rust giữ tối đa 32 bản sao xóa gần nhất trong bộ nhớ tiến trình, gắn với phiên, dự án và đường dẫn gốc. Khôi phục ghi lại nội dung và quyền truy cập cơ bản khi đường dẫn còn trống. Nếu một tệp mới đã xuất hiện ở đó, app giữ nguyên tệp mới và báo lỗi.

Khi xóa trước bản cập nhật, bản sao đã bị loại hoặc app đã đóng, Hoàn tác hiện mờ kèm chú thích. Lịch sử chat vẫn giữ thẻ xóa và diff để xem lại.

## SSH

**SSH** là một màn riêng trong Apex Local. Bấm **+** ở đầu danh sách **Máy chủ SSH** để thêm tên hiển thị, IP hoặc hostname và tên đăng nhập. Cổng mặc định là **22**. Đổi cổng trong **Tùy chọn kết nối**. Hồ sơ máy chủ được lưu qua lần mở lại app. Phiên lệnh cần kết nối lại và mật khẩu không được lưu. Khi OpenSSH hỏi mật khẩu, app hiện hộp thoại cho đúng tab đang chọn.

Mỗi máy chủ có thể mở nhiều tab **Dòng lệnh 1, Dòng lệnh 2…** bằng nút **+** trên dải tab. Các tab có tiến trình và lịch sử riêng. Tab mới có thể yêu cầu xác thực lại. **Ngắt kết nối** kết thúc các phiên lệnh của máy và giữ hồ sơ. **Xóa kết nối** hỏi xác nhận trước khi xóa hồ sơ và kết thúc các phiên còn chạy. Màu dùng chung: dừng/ngắt màu vàng, xóa màu đỏ, đã kết nối màu xanh. Terminal ẩn thanh cuộn dọc và vẫn cuộn được bằng chuột hoặc bàn di chuột.

Bấm **icon panel phải** trên thanh của màn SSH để mở cây thư mục home. App tải từng nhánh qua SFTP trên một phiên SSH đã xác thực của máy đang chọn. Khi đổi qua lại giữa các máy đang kết nối, app giữ cây đã tải và các nhánh đang mở theo từng phiên. Dùng **Làm mới** để đọc lại cây từ máy chủ. Bấm tệp trong cây để mở tab tệp ở hàng riêng ngay dưới dải Terminal. Chuyển lại tab Terminal để tiếp tục phiên lệnh. Hai nút **Tệp / Thư mục** trên thanh chính vẫn dùng để đính kèm vào bản nháp Trò chuyện.

Tab tệp hỗ trợ **Xem / Sửa**, **Lưu**, **Ctrl+S** và **Tải lại**, dùng chung trình soạn thảo với màn Mã nguồn. Hỗ trợ tệp thông thường dạng văn bản UTF-8 tối đa 1 MiB và 20.000 dòng. Rust kiểm tra nội dung gốc trước khi lưu và kiểm tra lại ngay trước khi thay tệp. Nếu phát hiện xung đột hoặc mất kết nối, app báo lỗi và giữ bản nháp trong tab. Máy chủ cần hỗ trợ `posix-rename@openssh.com` để thay tệp nguyên tử.

Terminal và trình sửa tệp SSH do người dùng điều khiển. Công cụ của agent chạy trong box offline của dự án cục bộ.
