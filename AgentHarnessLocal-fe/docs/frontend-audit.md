# Rà soát toàn repo — 11/12/2026

## Phạm vi và nguồn quy định

- Đã kiểm kê toàn workspace: AgentHarnessLocal-fe, AgentHarnessLocal-be, AgentHarnessLocal-library và AgentHarnessLocal-docs.
- Frontend là phần duy nhất hiện có mã thực thi. Backend và thư viện chưa có file nguồn; tài liệu đánh giá coding agent được giữ và cập nhật mô tả hiện trạng.
- Hai file docs/rules01/rules01.md và rules02.md được đối chiếu bằng cmp với hai tài liệu chủ dự án gửi từ Downloads, nội dung không thay đổi.
- Ngoại lệ do chủ dự án yêu cầu trực tiếp: toàn bộ icon là component TSX riêng trong assets/icons, cùng các index.ts định danh ID. Không chuyển các icon này về SVG hoặc xóa chúng vì quy tắc assets chung.

## Những điểm đã dọn trong lần rà này

| Vị trí | Phát hiện | Đã sửa |
| --- | --- | --- |
| MainNavigation.tsx | Sinh class navigation-link-- theo tên icon nhưng không có CSS hay code sử dụng | Bỏ class dư; giữ navigation-link và is-active |
| MainNavigation.tsx | Nhãn tầng render chỉ nằm ngoài component con, component cha chưa có nhãn riêng | Đặt tầng 10 ngay trước render của từng component |
| ActionMenu.tsx | Kiểu Props của mục menu khai báo ngay trên tham số hàm; state nằm sau ref | Đưa interface lên tầng 2; đặt state trước ref trong tầng 4 |
| SelectField.tsx | Kiểu Props của option đặt tại hàm render | Đưa SelectOptionProps lên tầng 2, dùng lại cho options |
| useModalDialog.effect.ts | Selector focus là cấu hình nằm trong effect | Đưa INITIAL_FOCUS_SELECTOR lên tầng 2; giữ lifecycle và cleanup ở tầng 6 |
| MainLayout.tsx | ID panel tĩnh đặt trong khối dữ liệu dẫn xuất | Đưa PANEL_IDS lên tầng 2; tầng 5 chỉ chọn ID theo màn |
| SearchSessionsDialog.tsx | Nhánh danh sách rỗng đặt sau vòng lặp render | Tính isEmpty ở tầng 5; chọn nhánh rỗng trước khi map |
| ChatSidebar.tsx | Thụt lề nhóm thao tác đầu panel chưa đồng nhất | Sửa định dạng, không thay hành vi |
| README và báo cáo cũ | Ngoại lệ icon chỉ mô tả nhóm điều hướng; báo cáo lẫn số đếm/kiến trúc SVG cũ | Cập nhật toàn bộ icon TSX và thay báo cáo bằng kết quả hiện tại |
| AgentHarnessLocal-docs/coding-agent-evaluation.md | Hiện trạng vẫn ghi frontend chỉ có khung và CSS rỗng | Cập nhật frontend đã có giao diện/quản lý phiên; vẫn ghi rõ chưa có runtime agent, backend hoặc sandbox |

Không phát hiện thêm hàm, export hay file tài nguyên bỏ không để xóa trong lần rà này. Không xóa handler đang phục vụ tính năng, font có tham chiếu, giấy phép font, các route trống có chủ đích hoặc các thư mục nền móng bắt buộc.

## Kết quả kiểm tra hiện tại

| Hạng mục | Kết quả |
| --- | --- |
| File TypeScript/TSX đã parse bằng AST | 39 |
| File code/CSS/font được truy cập từ main.tsx qua import và CSS URL | 51 |
| File nguồn/CSS/font/SVG không có đường tham chiếu | 0 |
| Export không có module nhập | 0 |
| Hàm khai báo không tìm được nơi tham chiếu | 0 |
| Token CSS định nghĩa nhưng không dùng / dùng nhưng chưa định nghĩa | 0 / 0 |
| Class CSS không tìm được nơi sử dụng sau xét class động | 0 |
| Icon ID trong registry | 16, không trùng, khớp IconName và có nơi dùng |
| Import nội bộ sai chiều, import thiếu đích | 0 |
| Handler hàm nội tuyến trong JSX | 0 |
| filter/sort/reduce nằm trong JSX | 0 |
| map render phần tử HTML trực tiếp thay component | 0 |
| JSX trong core | 0 |
| Page vượt 300 dòng hoặc sai thứ tự nhãn 10 tầng | 0 |

## Đối chiếu hai rules

- src giữ đúng 9 thư mục cấp một; core giữ đủ stores, hooks, services và utils.
- config chỉ chứa kiểu và cấu hình tĩnh; không import ngược lên các tầng khác.
- core không import giao diện; useChatSessions giữ thao tác dữ liệu ở tầng 7, có comment mục đích cho từng hàm.
- components nhận dữ liệu nghiệp vụ qua props; không gọi API hoặc truy cập store nghiệp vụ trực tiếp.
- layouts giữ router, trạng thái panel và hook phiên trong bộ nhớ; không tải dữ liệu server hoặc xử lý form nghiệp vụ của page.
- pages không import nhau; cả ba page trống giữ nhãn đầy đủ theo yêu cầu tài liệu.
- Effect duy nhất mở/focus dialog và đóng trong cleanup; không dùng effect để tính dữ liệu dẫn xuất. Không có interval, observer hoặc listener tự đăng ký chưa dọn.
- Màu/kích thước hiển thị của component và page lấy từ CSS/token. Thuộc tính style trong ActionMenu chỉ truyền tên CSS anchor động, không đặt màu hoặc kích thước riêng.
- Thông số tọa độ SVG nằm trong từng component icon theo ngoại lệ đã được yêu cầu; icon không có state, effect hay nghiệp vụ. Kích thước hiển thị và hiệu ứng vẫn do styles điều khiển.

## Kiểm chứng đã chạy

- npm run build: TypeScript và bản build production thành công. Có hai cảnh báo use client từ React Router; không có lỗi build.
- npm ls --depth=0: các dependency cấp một hợp lệ, không có dependency font đã bỏ.
- Rà AST, đồ thị import/export, tài nguyên CSS URL, token, class và registry: các kết quả ở bảng trên đều đạt.
- Render bằng React DOM Server qua Vite SSR: 16/16 icon có SVG, hình học, viewBox và class theo ID; không có phần tử use tải sprite.
- Render SearchSessionsDialog: dữ liệu rỗng hiện thông báo; có phiên hiện kết quả và không hiện thông báo rỗng.
- cmp: hai tài liệu rules trong repo trùng bản người dùng cung cấp.

## Giới hạn kết luận

Đây là rà mã nguồn và kiểm chứng build/render, không phải một bộ end-to-end toàn diện. Phân tích tham chiếu và rà thủ công không chứng minh mọi nhánh runtime đều cần thiết. Lần rà này không chạy lại tương tác browser hoặc xác nhận Enter/Escape; không ghi nhận những mục đó là đã kiểm chứng. Ngoại lệ icon TSX trong assets được ghi rõ, không tuyên bố tuân thủ nguyên văn điều cấm chung cho assets của tài liệu.

## Bổ sung cửa sổ thư mục và app desktop

Frontend hiện có 47 file TS/TSX, 60 file code/CSS/font được tham chiếu và 17 icon ID (thêm FileIcon). Đã rà lại AST/import/export/token sau bổ sung: không phát hiện hàm, export, tài nguyên hoặc token không được tham chiếu. Core dựng cây thuần, effect gọi bridge, component nhận props; desktop main/preload/filesystem nằm ngoài src và không đổi hai tài liệu rules.

Đã chạy 13 test đạt: filesystem thật, root rỗng, symlink vòng, thư mục con không có quyền đọc, cây nhiều cấp/sắp tự nhiên/file ẩn/tên đặc biệt, đường dự phòng, hủy chọn, ưu tiên bridge desktop và render cửa sổ. Đã sửa lỗi EACCES ở nhánh con được phát hiện trong review cuối. TypeScript/build và kiểm tra khởi động Electron headless đạt; preload/frontend tải không có lỗi renderer. Có AppImage Linux x64 trong release. Chưa tự động tương tác hộp thoại chọn folder của hệ điều hành trong bài kiểm tra headless.

## Bổ sung form dự án và thư mục

Tạo dự án và mở Folder dùng chung ProjectDialog, yêu cầu tên và thư mục trước khi commit. Các cây được lưu riêng theo ID dự án tại core; đổi tên không mất liên kết và menu dự án mở lại đúng cây. Kiểm thử bổ sung bao gồm hai điểm vào, tiêu đề dự án, menu mở thư mục và cập nhật state nhiều dự án/đổi tên/mở lại. Rà nguồn sau thay đổi: 49 TS/TSX, 62 file tham chiếu, 17 icon; không phát hiện export/file/token bỏ không hoặc import sai chiều trong kiểm tra AST.

## Xóa phiên chat có xác nhận

Thêm TrashIcon.tsx và ID trash, trạng thái danger cho ActionMenu, ConfirmDeleteDialog và deleteSession trong core. Các nhóm dùng chung nguồn phiên nên không tạo bản sao còn sót sau khi xóa. Focus ban đầu ở Hủy; đóng hoặc Escape không gọi callback xóa. Đã chạy 21 test đạt, TypeScript/build đạt, trong đó test mới kiểm tra xóa phiên ghim/trong dự án, giữ active khác, bỏ active đã xóa, giữ dự án và markup menu/dialog đỏ.

## Khung chat và chế độ phê duyệt

Thêm ChatWindow/ChatComposer/ChatPermissionMenu tại components/shared; HomePage đọc Outlet context và giữ đủ nhãn 10 tầng. Core giữ draft/mode/model/messages riêng theo phiên; các component chỉ nhận props. Config không có mô hình giả. Thêm ShieldIcon/SendIcon theo ngoại lệ TSX assets đã được chủ dự án yêu cầu; registry hiện có 20 ID. Shared ActionMenu hỗ trợ trigger có chữ và trạng thái được chọn, giữ màu đỏ của hành động xóa.

25 test hiện đạt, bao gồm bản nháp/quyền theo phiên, chuyển phiên, mô hình trống/khóa gửi và chat không xuất hiện ở Thư viện. Chưa có kết nối model hoặc vòng lặp agent, các chế độ phê duyệt là thiết lập frontend.

## Kiểm tra layout composer nổi

26 test đạt. Browser fixture ở tests/fixtures tái hiện vùng chat có lịch sử dài, không đi vào production bundle. Đã đo tại khung 420px: composer cũ cao 142px, vùng cuộn kết thúc trước composer 12px. Sau sửa composer cao 88px, vùng cuộn trải qua composer 104px. Tại khung 360px, cả ba chế độ giữ nguyên chiều cao 88px, y=616 và controlsY=665; icon lần lượt shield/sparkles/warning. Màu toàn quyền ở trigger và hàng menu đều rgb(242,139,130). Khung 720px cho composer rộng 680px.

Đã tái hiện và sửa việc textarea tăng nhiều dòng che tin cuối: ResizeObserver hiện giữ vị trí cuối sau khi tăng khoảng chừa; kiểm tra 5 dòng cho gapToEnd=0 và lastMessageBottom=515 < composerTop=543. Khi đang đọc tin cũ, nhập thêm dòng không kéo vị trí cuộn. Observer được disconnect và CSS property được dọn khi unmount.

## Tệp đính kèm và tiếng Anh

Thêm PlusIcon với ID plus; tổng 23 icon. ChatAttachmentMenu dùng input chọn nhiều file hoặc webkitdirectory, ChatAttachmentList nhận props; core giữ File theo phiên và gỡ tham chiếu mà không xóa filesystem. Giao diện chuyển sang tiếng Anh, locale dùng chung en; không đổi tên dữ liệu người dùng hoặc comment TẦNG. Chưa thêm công tắc ngôn ngữ.

Browser đã xác nhận menu Upload files/Upload folder, chọn notes.txt và gỡ khỏi bản nháp; chế độ Full access có một icon và màu đỏ. Bộ chọn folder qua công cụ browser không trả file, nên không coi tương tác chọn folder native là đã xác minh; test core kiểm tra nhóm folder và giữ đường dẫn tương đối.

Kiểm chứng cuối: 28/28 test đạt; TypeScript/build đạt; Electron source và bản đóng gói đều tải frontend/preload không có lỗi renderer. Nội dung dist trong ASAR khớp build và không chứa tests. AppImage Desktop đã cập nhật.

## Thanh công cụ và menu chat đầy đủ

Thêm panel-right và sáu icon thao tác TSX/ID (branch, copy, window, archive, restore, folder-minus), tổng 30 icon. Topbar có toggle cây, 12px tới mép phải. ChatActions nhận dữ liệu/callback; ActionMenu hỗ trợ menu con và phân cách nhóm dự án. Branch/Archive/Restore/context theo ID ở core; Clipboard và vòng đời popup tại effects; DetachedChatWindow dùng React portal để giữ một nguồn dữ liệu và File thật. Sidebar lọc Archived khỏi Recent/Pinned/Projects và cho restore.

Review phát hiện listener đóng cửa sổ cha tích lũy sau khi child đóng. Test Electron qua VM đã tái hiện rồi xác nhận sửa: 15 vòng mở/đóng không tăng listener, child từ chối điều hướng và cửa sổ con tiếp theo. Các cảnh báo nhỏ về key trùng tên dự án và thông báo không đóng được cũng được sửa. Kiểm thử core xác nhận bản sao lịch sử/metadata độc lập, nhắm đúng phiên và archive giữ dự án/ghim/tệp. Browser xác nhận rename, branch, archive/restore, Copy Markdown thành công và panel toggle. Host không công bố popup thành tab điều khiển nên chưa kiểm tra chỉnh sửa trực tiếp ở child native; smoke startup không được coi là kiểm tra tương tác popup.

Kiểm chứng cuối menu: 35/35 test đạt, TypeScript/build đạt. Electron source và ASAR đóng gói tải frontend/preload không lỗi renderer; dist/desktop trong ASAR khớp nguồn và không chứa tests. Đã cập nhật AppImage được shortcut Desktop sử dụng.

## Panel kéo giãn và tự đóng

useResizablePanels.effect giữ kích thước ưa thích và thao tác DOM; hình học thuần nằm ở core/utils/panelResize.util.ts, kiểu tĩnh tại config/panels.config.ts. Component PanelResizeHandle chỉ nhận ref/side/controls; FolderWindow nhận slot resizeHandle tùy chọn. Giá trị kích thước đọc từ CSS tokens, không lặp số kích thước trong handler.

Browser đã kéo panel phiên 288→368px rồi kéo qua ngưỡng đóng; mở lại được 220px. Panel folder 320→400px rồi kéo đóng; mở lại 220px. Enter reset + ArrowLeft đưa folder thành336px; grid cuối 56/220/668/336px, không tràn ngang, class is-resizing-panels đã được dọn. Ngưỡng tự đóng140px, chiều rộng tối thiểu220px và tối đa480px; giới hạn động chừa vùng chat. Đóng chỉ đổi trạng thái hiển thị, cây/phiên vẫn nằm tại layout.

Kiểm chứng cuối resize: 38/38 test đạt; TypeScript/Vite build đạt. Electron source và bản đóng gói tải frontend/preload không lỗi renderer; ASAR khớp dist/desktop, không chứa tests. AppImage Desktop được cập nhật bằng thay file nguyên tử; không đóng app đang chạy của người dùng.

## Cửa sổ Linux bỏ thanh tiêu đề OS

BrowserWindow dùng frame:false, áp dụng cả main và chat tách. CSS app-region:drag tại toolbar và header chat tách, no-drag tại nhóm nút/menu. Không thêm thanh điều khiển thay thế hoặc đổi quyền bridge. Test VM đã thất bại trước khi sửa do frame undefined, rồi đạt với main/child frame:false. 38/38 test, TS/Vite build, Electron source và packaged startup đều đạt. ASAR byte-check khớp dist/desktop và AppImage Desktop được thay nguyên tử. Chưa kiểm tra trực tiếp kéo cửa sổ qua Linux window manager trong bài headless.

## Bộ nút cửa sổ nội bộ và chuyển vị trí nút cây

Khôi phục chức năng cửa sổ bằng bộ nút nội bộ Minimize/Maximize hoặc Restore/Close thay cho thanh OS. Thêm ba icon TSX/ID window-minimize/window-maximize/window-restore; CloseIcon dùng lại, tổng33 ID. Các channel cố định kiểm tra sender/URL/target; target chat không ảnh hưởng main. Preload chỉ gửi payload trạng thái, không lộ event hoặc IPC tùy ý, có unsubscribe. Effect đồng bộ maximize/unmaximize, xử lý kết quả get-state trễ và dọn listener.

Icon cây và menu phiên chuyển xuống header ChatWindow qua headingActions; header trong suốt, không cuộn cùng lịch sử. Màn khác giữ toggle riêng. Browser fixture với bridge test xác nhận ba nút ở topbar, toggle cây không còn ở topbar, background rgba(0,0,0,0), maximize đổi nhãn/icon Restore rồi trở lại Maximize; các nút gửi đúng command main:minimize/main:close. Fixture lịch sử dài cuộn tới scrollTop5604 mà header giữ y42. Đây là kiểm tra UI với bridge test; kiểm thử IPC riêng xác nhận gọi đúng method trên cửa sổ và chặn sender/target sai, không phải kiểm tra window manager Linux bằng chuột.

Kiểm chứng cuối thanh cửa sổ:41/41 test đạt; TS/Vite build đạt; Electron source/packaged tải frontend/preload không lỗi. ASAR khớp dist/desktop và không chứa fixtures/bridge test. Đã cập nhật AppImage Desktop nguyên tử.

## Icon ngôn ngữ và loại tệp

Cài react-icons phiên bản khóa trong package.json/package-lock. Thêm34 wrapper TSX với registry FileTypes, tổng67 icon; cấu hình tên/đuôi tĩnh không import nội bộ, resolver thuần trong core/utils, FileTreeItem chỉ hiển thị theo kết quả. Giữ tên đặc biệt ưu tiên trước đuôi, hỗ trợ hoa/thường và đường dẫn Windows, fallback icon File. Không đọc nội dung hoặc gửi dữ liệu file.

Browser xác nhận React cyan rgb(97,218,251), TS blue rgb(49,120,198), PowerShell blue và log gray; SVG hiển thị16px, fill theo màu và stroke:none; file lạ giữ nét viền. Icon trang trí aria-hidden như icon cũ. Dùng React Icons/Simple Icons/Codicons có attribution và license trong gói app. Bundle chỉ lấy icon dùng; không đóng thêm thư mục nguồn node_modules/react-icons vào ASAR.

Kiểm chứng cuối icon file:43/43 test đạt; TypeScript/Vite build đạt; Electron source/packaged khởi động không lỗi renderer. ASAR khớp dist/desktop/licenses, không chứa fixtures hoặc node_modules/react-icons. AppImage Desktop đã cập nhật nguyên tử.

## Thiết kế menu và tiêu đề chat theo nội dung

ChatActions dùng biến thể riêng 280px/bo16px/hàng30px với phím tắt R/P/W. Copy/project flyout dùng CSS anchor và flip; submenu nhóm theo name, đóng bằng effect cleanup. Bàn phím xử lý trong ownerDocument khi menu mở, không nhận phím ở input/textarea hoặc Ctrl/Meta/Alt. Archive và Archived ẩn qua cờ tĩnhfalse; giữ state nghiệp vụ, không thêm Settings hoặc xóa phiên.

Tiêu đề auto tại core lấy dòng nội dung đầu, chuẩn hóa khoảng trắng, giữ Unicode và giới hạn60 ký tự; titleMode custom bảo vệ tên thủ công/tên nhánh. Cùng title được dùng ở sidebar, header và context cửa sổ tách. Browser đã xác nhận menu280px/bo16px/hàng30px, Archive không hiện; P ghim và R mở rename; Copy Markdown từ flyout thành công, flyout nằm trong viewport. Đã thử tiêu đề từ bản nháp tiếng Việt, đổi tên Authentication UI, nhập tiếp, tạo Build dashboard rồi chọn lại phiên cũ: header/draft đúng phiên. Chưa dùng mô hình để sinh/tóm tắt tên.

Kiểm chứng cuối menu/title:45/45 test đạt; TypeScript/Vite build đạt; Electron source/packaged khởi động không lỗi. ASAR khớp dist/desktop/licenses và không chứa fixtures. AppImage Desktop cập nhật nguyên tử, không đóng app đang chạy.

## Cửa sổ Code trung tâm

Thêm lowlight/highlight.js (có license đi kèm), grammar common + PowerShell/Dockerfile. Native file-access cấp opaque workspace/file IDs từ picker OS; đọc có root/realpath/fd recheck, giới hạnbyte và dòng, UTF-8/UTF-16 và rejectbinary. API frontend đọc native/File/handle; core reducer dùng ticket để bỏ kết quả cũ/đóng tab, không tự chuyển lại Code khi người dùng về Chat. Sources theo projectID+path, không theo basename. UI chỉ render text/span AST bằng React, không innerHTML, readonly.

Browser với bridge fixture xác nhận bấm App.tsx trong cây mởCode, tô cú pháp; vùng Code có559px chiều cao và scrollHeight6668, cuộn tới1440px. Đổi Chat giữ bản nháp, trở lạiCode và qua lại config.json/App.tsx giữ1440px; đóng tab cuối quayChat. File input thật đã chọn hai file fixture cục bộ và hiển thị JSON đúng. Native filesystem được kiểm thử riêng với UTF-8/UTF-16, root traversal, link ngoài, binary, oversize, file missing; picker OS UI không được tự động tương tác. Review không thấy lỗi security/race chặn; đã sửa highlight cây theo tab. Hai dự án cùng basename/root có ID riêng nhưng tooltip relative path có thể giống (giới hạn hiển thị nhỏ).

Kiểm chứng cuối Code:50/50 test đạt; TypeScript/Vite build đạt. Source và packaged Electron khởi động không lỗi renderer; ASAR khớp dist/desktop/licenses, lazy Code chunk có tham chiếu tương đối và được đóng gói, không chứa fixtures. Browser đã tải chunk Code trong môi trường dev; startup headless không tự bấm Code trong app native. AppImage Desktop đã cập nhật nguyên tử.


## 2026-12-11 — Code View / Edit
- Bỏ Read only, title Code lặp và footer path/language/encoding; thay history bằng Refresh đúng ý nghĩa Reload.
- View/Edit theo file, dirty marker, Save/Ctrl+S, Tab/Shift+Tab; View đọc bản nháp. Đóng/reload tab và đóng cửa sổ có guard bản sửa chưa lưu.
- Native write IPC chỉ nhận capability đã cấp, kiểm tra phiên bản, ghi temp cùng thư mục rồi rename; giữ BOM/encoding/newlines/mode/ACL/xattr. Save lỗi giữ nháp, Save cũ không xóa phần sửa mới.
- RefreshIcon/SaveIcon là TSX riêng và có ID registry. Xóa CSS/token footer không còn dùng.
- 54 kiểm thử đạt; build đạt; UI fixture kiểm tra save/reload/discard và draft khi chuyển Chat/Code. Linux filesystem test kiểm tra quyền, conflict, metadata và concurrent Save.


## 2026-12-11 — Tooltip riêng của app
- Chuyển thuộc tính title của DOM/Link sang data-tooltip, giữ title props của dialog/section.
- Cấu hình chung tooltip.config.ts, TooltipLayer và useTooltip.effect; áp dụng cửa sổ chính lẫn chat riêng, role tooltip + aria-describedby; mọi timer/listener được cleanup.
- Giao diện tooltip trắng/đen, bo góc, animation/reduced motion, lề viewport 12px. Escape/click/scroll/resize ẩn tooltip.
- Kiểm tra browser: DOM không còn native title, tooltip hiện khi focus, Escape ẩn, tooltip Close window cách mép phải 12px, Close dialog hiển thị trên modal; không có console error. Kiểm thử migration RED→GREEN.
- Xác minh cuối: 55/55 kiểm thử, production build và packaged Electron smoke đạt; 14 file trong ASAR khớp build; cập nhật AppImage Desktop nguyên tử và kiểm tra SHA256.

## 2026-12-11 — Tooltip theo ảnh tham chiếu
- Sửa thành pill nền xám, chữ trắng 14px, padding 8px/12px và bo tròn hoàn toàn; bỏ token spacing chưa được định nghĩa ở bản trước.
- Ưu tiên nổi trên icon, chỉ lật xuống khi thiếu chỗ; không bám theo con trỏ.
- 56/56 kiểm thử và build đạt; browser xác nhận pill cao 37px, font 14px, radius 9999px và nằm trên nút Add attachments.
- Packaged Electron smoke đạt; AppImage Desktop đã cập nhật nguyên tử, SHA256 khớp. Tooltip dùng một layer/effect mỗi document, không thêm wrapper hoặc listener ở từng nút.

## 2026-12-12 — Giữ màu cú pháp khi Edit
- Nguyên nhân: token bị tắt trong Edit, textarea hiển thị văn bản thuần.
- Dùng chung token/highlighter và palette với View; lớp highlight aria-hidden dưới textarea, caret/selection riêng; effect đồng bộ scroll ngang/dọc cùng gutter, có cleanup. Forced colors dùng văn bản hệ thống dễ đọc.
- Regression test Edit tô draft và escape HTML: RED→GREEN. 57/57 kiểm thử và build đạt. Browser xác nhận keyword/string có màu, sửa cập nhật highlight, scrollTop 6069 và scrollLeft 989 khớp lớp highlight, Ctrl+S và đổi View/Edit hoạt động, không console error.
- Packaged Electron smoke và ASAR khớp build đạt; AppImage Desktop cập nhật nguyên tử, nội dung đã đối chiếu.

## 2026-12-12 — View/Edit chung theo cây thư mục
- Bỏ mode khỏi dữ liệu file, dùng folderModes trong reducer; UI nhận một mode và callback theo cây hiện hành. Chế độ dự án độc lập, không mất khi đóng tab cuối hoặc reload.
- Có thể chọn Edit trước khi mở file; file mở thêm từ cùng cây kế thừa chế độ. Chuyển View/Edit không tác động draft/save.
- Regression RED→GREEN; 58/58 kiểm thử và production build đạt. Browser xác nhận chọn Edit trên cây chưa mở file, JSON/TSX cùng Edit, chuyển View áp dụng cả hai, giữ draft khi đổi tab, đóng hết và mở lại vẫn Edit.
- Packaged Electron smoke đạt, ASAR khớp build; AppImage Desktop cập nhật nguyên tử và đối chiếu nội dung.

## 2026-12-12 — Preview ảnh PNG/SVG và định dạng phổ biến
- Native/Web đọc ảnh qua nguồn đã cấp, MIME allowlist, giới hạn raster 10MiB/SVG 1MiB; giữ kiểm tra root/symlink/fd. Không thêm IPC hay package.
- ImagePreview dùng chung trong Code: căn giữa/checkerboard/fit, báo ảnh hỏng. SVG View xem ảnh, Edit sửa source và View xem nháp; raster không cho ghi như text. SVG dùng img/data URL, không inline vào DOM.
- Native và UI/API regression RED→GREEN. Browser xác nhận SVG96x96, PNG1x1 load thật, script trong SVG không thực thi, sửa SVG đổi preview, SVG hỏng báo lỗi rồi phục hồi, Save SVG/đổi tab hoạt động, PNG Save khóa.
- Xác minh cuối: 61/61 kiểm thử, production build và packaged Electron smoke đạt; ASAR khớp build, fixture không đóng gói; cập nhật AppImage Desktop nguyên tử và đối chiếu SHA256. Đã dọn cache node_modules/.vite có thể tạo lại để giải phóng dung lượng ổ repo.

## 2026-12-12 — Zoom/pan ảnh
- Effect dùng chung cho ImagePreview: wheel non-passive zoom quanh con trỏ, giới hạn0.1–20; pointer capture kéo bằng chuột trái, cursor grab/grabbing, blur/cancel/lostcapture có cleanup. Nhấp đúp fit. Tính toán ở core/utils, tham số ở config.
- Giữ transform khi đổi tab ảnh; src đổi reset. Không thêm thư viện/nút/text thừa.
- Math regression RED→GREEN, 62/62 kiểm thử và build đạt. Browser dùng wheel thật: zoom lên1.1618 rồi xuống0.8607; kéo120px/60px, thả chuột tắt panning, đổi tab giữ vị trí, double-click về scale1/x0/y0; không console error.
- Packaged Electron smoke đạt, ASAR khớp build; AppImage Desktop cập nhật nguyên tử và đối chiếu nội dung.

## 2026-12-12 — Lớp chào vùng chat trống
- ChatEmptyState dùng chung, câu gợi ý tiếng Anh lấy tên dự án từ core/context. Lớp phủ radial xám4%, chữ28px responsive, căn giữa khoảng trống phía trên composer; pointer-events none. Có tin nhắn thì bỏ toàn bộ lớp chào.
- Test greeting/project/message và giữ workspace context khi bắt đầu nhập: RED→GREEN. Browser kiểm tra prompt mặc định/project, bố cục 2 dòng, overlay bottom588 thấp hơn composer top616, không chặn nhập, Library không có greeting.
- Xác minh cuối:64/64 kiểm thử, production build và packaged Electron smoke đạt; ASAR khớp build, AppImage Desktop cập nhật nguyên tử và đối chiếu nội dung.

## 2026-12-12 — Ba câu chào luân phiên
- Nội dung3 câu tập trung trong CHAT_WELCOME_PROMPTS. CSS chung12s/cycle,4s/câu, trượt dưới→giữa→trên; grid chung giữ chiều cao, reduced-motion dùng câu đầu tĩnh, không có JS timer. Đổi tên dự án remount cả chu kỳ để tránh lệch pha.
- Regression3 câu RED→GREEN. Browser quan sát cả3 câu ở các pha, opacity/transform thay đổi; composer vẫn nhập được, không console error.
- Xác minh cuối:65/65 kiểm thử, production build và packaged Electron smoke đạt; ASAR khớp build, AppImage Desktop cập nhật nguyên tử và đối chiếu nội dung.

## 2026-12-12 — Tauri/Rust local backend
- src-tauri cạnh src,9 thư mụcFEgiữ nguyên. FixedIPC/Rust services/SQLite metadata + per-session JSON; lazy bodies/directories, attachments/drafts/projects persisted, appdata separate build/package.
- CAS + tombstones + atomic saves + close-drain/recovery + child flush/destroy handshake, schema-forward guard, private local files. Independent P1 review fixes verified.
- 78 Node tests,18 Rusttests, React Electron storage-hook smoke pass; release/deb4.22MiB built, package SHA/ELFbuildID/license/no-user-data checks pass.
- TauriGUI execution remains unverified: systemWebKit4.1 absent and sudo blocked by no_new_privileges. Deb in release; legacyDesktoplauncher not replaced pending runtime install.

## 2026-12-12 — Gõ chữ trong ô nhập trên Linux
- Sau khi người dùng cài WebKitGTK, bản Rust đã chạy và khởi tạo SQLite thành công. Phát hiện Wry 0.58.2 chủ động gọi `set_enable_preedit(false)`, đẩy chữ đang gõ của Fcitx5 ra cửa sổ riêng.
- Bật lại inline preedit tại vòng đời tải trang cho mọi webview Linux, gồm main và chat. Giữ nguyên bộ gõ hệ thống; không sửa CSS hay dữ liệu phiên.
- Kiểm tra native với shim theo dõi API WebKit trên dữ liệu tạm: bản cũ chỉ gọi `false`; bản sửa gọi `false → true`. 78 Node tests và production/deb build đạt. Chưa tự động kiểm tra chuỗi phím tiếng Việt thực tế.
- Cập nhật deb trong release và shortcut Desktop sang bản Rust tại `~/.local/lib/agent-harness-local/agent-harness-local`; app đang mở cần đóng và mở lại để nhận bản sửa.

## 2026-12-12 — Phối màu giao diện tối
- Bảng màu chung tại tokens.css: nền xám than ngả xanh, thanh điều hướng tối hơn sidebar, composer và dialog có lớp nền riêng. Xanh #216BC8 cho hành động chính/trạng thái chọn; tím hồng #D51BC0 làm điểm nhấn nhẹ; đỏ #EB0900 dành cho nguy hiểm. Chữ màu dùng sắc độ sáng hơn để dễ đọc trên nền tối; icon điều hướng giữ trắng và hiệu ứng fill.
- Xem ảnh chụp renderer thật ở 1360×850, xác nhận các lớp nền khác nhau. Các cặp chữ/nền chính, phụ, nút thường/hover và cảnh báo đều có tương phản ít nhất 4.5:1. Không thay đổi bố cục hay logic ứng dụng.

## 2026-12-12 — Nhận diện Apex Local
- Dùng nguyên bản apex-icon.svg từ HarnessAgentHCT/Harness-frontend/src/assets/logos, sao chép vào assets/logos; xuất PNG RGBA vuông 512px cho icon native, giữ tỉ lệ và nền trong suốt.
- Đổi tên sản phẩm, tiêu đề main/chat, favicon và shortcut thành Apex Local. Giữ identifier local.agentharness.desktop và tên executable để tiếp tục dùng dữ liệu đã lưu. 78 kiểm thử đạt.


## 2026-12-12 — Settings và nhánh thư mục con
- Settings có tiêu đề, tìm kiếm, danh mục có icon theo nhóm Application / Data & privacy / Apex Local; lọc nhóm rỗng, trạng thái không tìm thấy, mục chọn theo URL và header trung tâm. Tái sử dụng panel/resize hiện có, tự mở lần đầu, đóng/mở độc lập với Home. Bước này chỉ xây dựng điều hướng; chưa có biểu mẫu cấu hình.
- Rust list_directory thiếu loaded:false cho directory khiến FileTreeItem không yêu cầu tải nhánh. Regression Rust tái hiện thất bại trước sửa, sau sửa 18 Rust tests đạt; native WebKit smoke mở src/nested/deep.ts qua UI ở cả hai lượt khởi động và kiểm tra giữ nhánh mở.
- 80 Node tests đạt; UI fixture kiểm tra tìm kiếm, kết quả rỗng, chọn mục, đóng/mở, resize và Home không lẫn Settings. Ảnh renderer kiểm tra bố cục. Release/deb đạt và cập nhật executable của shortcut Apex Local.


## 2026-12-12 — Appearance và English/Tiếng Việt
- Bốn chế độ Light / Dark / System / Scheduled, lịch mặc định 07:00–19:00 chỉnh được theo giờ máy; chặn giờ thiếu/trùng, hỗ trợ lịch qua nửa đêm. DOM effect nghe đổi màu hệ thống, focus, visibility và kiểm tra lịch định kỳ; có cleanup. Bảng sáng ghi đè token chung, gồm cú pháp code và màu icon.
- Lưu các trường theme/language/dayStart/nightStart qua hàng đợi native, chỉ ghi patch để giữ folderModes; cặp lịch ghi nguyên tử. Khởi tạo từ SQLite trên desktop, localStorage cho web; thông báo IPC riêng đồng bộ main/chat. Request cũ không ghi đè lựa chọn mới hoặc thay đổi còn chờ lưu.
- Catalog English/Tiếng Việt tập trung, component nhận cập nhật bằng context; dịch nhãn, menu, dialog, tooltip và lời chào, không sửa tên dự án, đường dẫn, nội dung chat/code. Chỉ hỗ trợ en/vi.
- 84 Node tests, 18 Rust tests đạt. Renderer fixture kiểm tra chuyển trực tiếp sáng/tối, OS media thay đổi, mốc lịch chính xác, lịch trùng không lưu, sửa lịch, nhãn tiếng Việt và giữ tùy chọn sau reload. Native WebKit smoke lưu light/vi và xác nhận ngôn ngữ được khôi phục qua hai tiến trình độc lập.


## 2026-12-12 — System trên Linux và menu ngôn ngữ
- Người dùng báo System giữ nền tối; XFCE/Greybird đang báo light qua GTK và portal. Fixture native cũ vẫn áp dụng light nên chưa tái hiện chính xác trạng thái của cửa sổ đang chạy. Bổ sung IPC system_theme đọc GTK application preference/tên theme trực tiếp và ưu tiên kết quả native so với media query; nghe đổi theme, lấy nét/visibility và kiểm tra lại định kỳ. Browser giữ fallback matchMedia; tác vụ đọc cũ không áp dụng sau khi chuyển chế độ.
- LanguageMenu dùng popover của app, English/EN và Tiếng Việt/VI, dấu chọn, icon riêng có registry ID, trạng thái hover/focus và bàn phím Arrow/Escape. Dùng token sáng/tối, thay select native riêng trong Appearance.
- 85 Node tests và 18 Rust tests đạt. Renderer fixture xác nhận native light thắng media-query dark, menu focus vào mục đang chọn, ArrowUp/Escape và giữ lựa chọn sau reload. Hai native WebKit smoke process đạt với system_theme=light, đổi ngôn ngữ bằng menu mới và khôi phục vi sau restart.


## 2026-12-12 — Trình duyệt native trong vùng làm việc
- Thêm tab Browser/Trình duyệt cạnh Chat/Code. Khung kiểu macOS có ba nút đóng trang/thu gọn/fit, thanh địa chỉ, Back/Forward/Reload/Stop, preset desktop/tablet/mobile, nhập kích thước và tay nắm kéo/điều chỉnh bằng bàn phím. Số kích thước là viewport nội dung thật, tự giới hạn theo canvas, giữ kích thước cuối khi màn bị ẩn.
- Tauri child webview riêng mở HTTP(S), gồm localhost và website HTTPS. Duyệt độc lập với app; website không được dùng IPC quản lý tệp/phiên. Cho phép web chuẩn, chặn app/file/script schemes và URL chứa credentials; không bỏ qua TLS. Chuyển target-blank vào cùng cửa sổ preview; download chưa hỗ trợ.
- Việc thêm webview làm WebviewWindow không còn đại diện cho main window. Các command tin cậy chuyển sang actor Webview + Window handle, kiểm tra label của cả hai; picker vẫn gắn parent native. Core window controls, file capabilities và storage được kiểm tra sau khi browser được tạo.
- Viewport DOM báo bounds qua effect riêng, coalescing giữ yêu cầu vị trí mới nhất. Ẩn web surface khi chuyển màn, thu gọn, kéo khung hoặc mở dialog/menu của app; không quét hay lưu toàn bộ nội dung website. Đóng trang hủy native view. Trang giữ nguyên khi đổi Chat/Code/Browser.
- 87 Node tests và 19 Rust tests đạt. Native WebKit smoke qua hai lần khởi động mở HTTP fixture có X-Frame-Options:DENY và CSP frame-ancestors:none, đi qua lịch sử A/B, đổi viewport mobile khớp 390×598px trên máy kiểm thử, ẩn/hiện khi dialog và đổi tab, từ chối IPC từ website. Mở https://example.com thành công. Renderer fixture kiểm tra readiness, nhập URL, preset, resize bàn phím, thu gọn/khôi phục và đóng trang.


## 2026-12-12 — Khung gọn, kéo canvas và tách trình duyệt
- Bỏ tiêu đề Browser/Trình duyệt lặp trong khung và icon kéo góc dưới; giữ góc kéo trong suốt. Chrome gộp thành một hàng. Khung ban đầu chừa khoảng trống để di chuyển bằng thanh trên; tọa độ giới hạn trong canvas khi thả, có điều khiển bàn phím.
- Pointer release bên ngoài client area yêu cầu tách thành cửa sổ native riêng; có nút tách/ghép và hiện cửa sổ. Reparent cùng webview nên giữ trang/lịch sử. Cửa sổ riêng có address/navigation và ba nút native minimize/maximize/close; có góc resize native. Mở được cả khi chưa có website.
- Backend kiểm tra chủ sở hữu native của page; canvas chính không được ẩn hoặc đổi vị trí webview đã tách. Chrome tách nhận duy nhất bốn tùy chọn Appearance, không được truy cập phiên/chat/file. Capabilities chỉ thêm UI origin local browser-window, không cấp remote origins.
- 88 Node tests và 19 Rust tests đạt; native smoke hai tiến trình thử tách trống, mở web, detach/dock giữ lịch sử, owner guard, preference isolation và HTTPS. Renderer với mouse input thật của fixture kiểm tra di chuyển X/Y, thả ngoài app sinh yêu cầu detach, ghép lại và các điều khiển cũ.


## 2026-12-12 — Browser thu nhỏ 14 inch, tab thật và thanh tìm kiếm
- Cấu hình laptop 14 inch 1440 × 900, tỷ lệ 16:10, giới hạn mặc định 76% canvas; cùng search endpoint đặt tại `src/config/browser.config.ts`. Co đều hai chiều, không cắt riêng từng chiều; các ô kích thước báo viewport thực tế.
- Chrome hai hàng, tab riêng có thêm/chọn/đóng; thanh địa chỉ bo tròn với icon tìm kiếm, từ khóa tìm Google và URL mở trực tiếp. Các token giao diện nằm trong styles/tokens.css.
- Mỗi tab có webview, URL, lịch sử và lỗi riêng; ẩn tab không chọn. Detach/dock chuyển toàn bộ webview, đóng tab cuối tạo tab trống. Đóng cửa sổ độc lập dọn phiên; unmount main dọn cả tab nền khi tab đang chọn trống.
- Kiểm chứng: 90 kiểm thử Node, 20 kiểm thử Rust; hai lần khởi động WebKit độc lập kiểm tra tab thật, lịch sử riêng, đóng tab nền vẫn hiện trang, tách/ghép giữ cả hai tab, website HTTP/HTTPS và chặn IPC riêng tư. Preview UI 1440 × 940 cho viewport mặc định 794 × 496 trong canvas 1096 × 844; thanh địa chỉ có radius 9999px.


## 2026-12-12 — Bo góc cửa sổ trình duyệt độc lập và dấu trang
- Bỏ CSS ép góc vuông; native host bật transparent, root/body trong suốt và frame clip theo radius-dialog. Khi maximized dùng góc vuông. Sửa chiều rộng frame độc lập để khớp client, không dư 2px.
- Tái sử dụng WindowControls cho các nút minimize/maximize/close luôn hiện ở góc phải. Thêm icon ArrowIcon.tsx, StarIcon.tsx với ID registry; thanh địa chỉ có thông tin origin/giao thức, dấu sao lưu trang và menu dấu trang. Cửa sổ hẹp tự bố trí thanh địa chỉ thành hàng riêng.
- Dấu trang lưu ở settings.browserBookmarks trong SQLite qua Rust; thêm/xóa ghi thành công rồi mới cập nhật bộ nhớ. Browser chrome chỉ đọc cấu hình UI và dấu trang, không nhận chat/file data. Giới hạn dấu trang/tên ở src-tauri/src/config.rs.
- Kiểm chứng: 91 kiểm thử Node, 20 Rust. Hai native process xác nhận lưu/xóa/mở dấu trang và còn dữ liệu sau restart. Pixel snapshot WebKit: background alpha 0, cả bốn góc alpha 0, giữa cửa sổ alpha 255; giữ bo góc khi có website thật. Native page/history/tab/detach/dock và kiểm tra chặn IPC vẫn đạt.


### Dải tab không lộ thanh cuộn hoặc cắt nút đóng
- Tab co đến kích thước tối thiểu, tiêu đề dùng ellipsis; ẩn thanh cuộn nhưng giữ cuộn ngang khi nhiều tab. Tab đang chọn tự được đưa vào vùng nhìn thấy bằng effect DOM có cleanup.
- Giữ dấu cộng sát dải tab. Ở preview rất hẹp, cụm traffic lights dùng hàng riêng và dải tab chừa đúng chỗ cho nút cộng, không đẩy nút xuống hàng.
- Kiểm tra UI thật ở cửa sổ 930px/340px, trong app và cửa sổ độc lập, với một/tám tab; kiểm tra nút đóng và dấu cộng không bị cắt, không có scrollbar. 91 kiểm thử Node và smoke WebKit hai process vẫn đạt.


## 2026-12-12 — Browser tích hợp, ghép cửa sổ ổn định, favicon và viewport thiết bị
- Thiết kế cuối theo yêu cầu mới: Browser gắn trực tiếp trong vùng chính, Desktop lấp đầy workspace. Chrome tách khỏi vùng website, giữ cỡ UI khi chọn thiết bị; chỉ website được thu đều. Bỏ effect kéo/resize khung nổi, utility và token/locale liên quan đã hết dùng.
- Viewport Tablet 768 × 1024 và Mobile 390 × 844 được giữ bằng WebKit zoom và kiểm tra từ chính JavaScript của website; không thay bằng viewport nhỏ theo pixel hiển thị. Kích thước/preset nằm trong config.
- Return to app hiện lại main bị ẩn. Nút × cửa sổ ngoài và OS close trả các tab về app. Main close khi browser tách riêng giữ cửa sổ chính ở trạng thái ẩn để có nơi ghép lại. Handoff chờ main xác nhận bounds, GTK xử lý xong rồi mới hủy chrome cũ; đồng bộ lại visibility nếu native page bị ẩn.
- Favicon lấy từ WebKit, PNG bounded, cache app riêng quyền 0700, không dùng dịch vụ logo bên ngoài. Kiểm thử thực tế với Gemini xác nhận logo trên tab giải mã/hiển thị; đổi website thay logo tương ứng.
- Kiểm chứng: 91 kiểm thử Node; smoke WebKit hai process kiểm tra desktop full workspace, cả hai viewport thiết bị, favicon thực, 3 chu kỳ tách/ghép gồm main bị ẩn/×/OS close, bookmarks và cách ly IPC.


### Nút tách trình duyệt cạnh thanh địa chỉ
- Chuyển thao tác tách cửa sổ từ hàng preset xuống bên phải thanh địa chỉ, dùng OpenWindowIcon.tsx có mũi tên ra ngoài và ID open-window. Khi đã tách, cùng vị trí dùng Return to app.
- Danh sách dấu trang đổi từ icon Library bốn ô sang BookmarkIcon.tsx/ID bookmark để đúng ý nghĩa. Giữ icon thư viện chính cho màn Library.
- Nút tách mở cửa sổ native; thanh tab trống của cửa sổ độc lập vẫn dùng native startDragging để người dùng kéo sang màn hình phụ. Cửa sổ trong app vẫn tích hợp trực tiếp, không có lớp nổi.
- Kiểm tra UI không có nút tách trùng ở hàng preset; smoke native bấm chính nút cạnh địa chỉ để tách browser trống, rồi kiểm tra ghép và giữ dữ liệu.


### Khôi phục favicon đã cache khi bỏ lỡ notify
- Xác nhận binary đang chạy trùng bản Desktop và cache có PNG Gemini, nên không quy lỗi cho bản cũ. Luồng cũ chỉ nghe notify::favicon: metadata tab có thể mãi null dù engine giữ icon hợp lệ.
- Thêm đồng bộ ngay sau install, khi tải xong và khi đọc browser state nếu icon còn thiếu. Đọc trực tiếp WebKit trước, dự phòng FaviconDatabase; mỗi tab chỉ có một lookup pending. Không giải mã lại favicon đã có ở mỗi lần poll.
- Giữ icon hợp lệ khi engine tạm trả None, xóa icon cũ khi đổi origin. Callback cache kiểm tra URL để không ghi logo của trang cũ vào trang mới.
- Native regression chủ động xóa metadata icon trong khi engine còn giữ favicon: bản cũ thất bại; bản sửa tự khôi phục. Kiểm tra thêm trên Gemini thật, cả hai lần chạy native và các luồng tab/ghép cửa sổ/viewport/bookmarks đều đạt. Rust: 21 kiểm thử đạt.
