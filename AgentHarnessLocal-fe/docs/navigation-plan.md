# Quy chuẩn giao diện hiện tại

Tài liệu này mô tả trạng thái hiện tại, thay cho các ghi chú thay đổi bố cục trước đây. Quy tắc kiến trúc và phân tầng tại `docs/rules01/` là nguồn quy định code.

## Bố cục và phạm vi

- Thanh trên cao 48px gồm nút đóng/mở panel, File và Folder. File mở bộ chọn file; Folder trong app desktop mở bộ chọn thư mục của hệ điều hành và dựng cây bên phải. Bản web có đường dự phòng webkitdirectory. Chưa đọc nội dung file.
- Thanh dọc rộng 56px luôn hiện, chỉ có Trang chủ, Thư viện, Cài đặt.
- Mỗi route giữ trạng thái panel riêng. Trang chủ mặc định mở panel 288px; Thư viện/Cài đặt mặc định đóng và chưa có nội dung panel.
- Chỉ Trang chủ hiển thị danh sách phiên chat. Chuyển route tháo các dialog/menu của màn cũ.
- Trang chủ có cửa sổ chat; nội dung Thư viện/Cài đặt còn trống. Chưa có backend, vòng lặp Agent hoặc lưu dữ liệu sau tải lại trang.

## Điều khiển và dữ liệu phiên

- Tiêu đề Phiên chat có menu sắp xếp và nút mở cửa sổ tìm kiếm riêng.
- Ba nhóm Đã ghim, Dự án, Gần đây có nút thu/mở; đường chia nằm dưới toàn bộ nội dung mỗi nhóm.
- Nút thêm hiện khi hover/focus; thiết bị cảm ứng luôn hiện. Dự án dùng folder-plus, tạo phiên dùng new-chat.
- Dòng dự án nhận danh sách đã nhóm qua props; không lọc dữ liệu trong JSX.
- State phiên nằm ở hook core do layout giữ. Đóng panel hoặc đổi route không xóa dữ liệu trong phiên chạy ứng dụng.
- Tạo, đổi tên, ghim, chuyển dự án và chọn phiên đều hoạt động trên bộ nhớ frontend.
- Tìm kiếm chỉ lọc kết quả trong dialog; Enter chọn kết quả đầu, Escape đóng. Đóng/mở lại xóa từ khóa.

## Thành phần dùng chung

- `ActionMenu`: Popover API, CSS anchor định vị menu; tọa độ neo động là style nội tuyến, màu và kích thước lấy từ CSS/token.
- `EditValueDialog`: tạo/đổi tên/chuyển dự án. Hủy không ghi dữ liệu; tên trống báo lỗi.
- `SelectField`: select native bỏ mũi tên mặc định; icon 16px cách mép phải 12px, chữ cách trái 12px.
- `useModalDialog.effect.ts`: mở modal, đặt focus và đóng dialog khi tháo component.
- Dùng lại các thành phần và token này khi mở rộng giao diện.

## Màu, chữ và icon

- Nguồn màu và kích thước dùng chung: `src/styles/tokens.css`. Giữ bảng màu xám than hiện có.
- Inter Variable tự host, gồm Latin, Latin mở rộng và tiếng Việt, kèm giấy phép.
- Icon điều hướng nằm trong `assets/icons/MainnavigationBar/`, mỗi icon một component TSX và có ID/component tại `index.ts`. Thông số bố cục được ghi tại README trong thư mục. Icon công cụ nằm trong `assets/icons/Tools/`, mỗi icon một TSX; `assets/icons/index.ts` tập hợp toàn bộ ID/component. `Icon.tsx` chỉ tham chiếu tài nguyên.
- Trang chủ hình nhà, Thư viện bốn ô bo góc, Cài đặt thanh trượt; màu trắng, fill 0–1 theo chọn/hover/focus, chuyển 220ms.
- Panel, sắp xếp, tìm kiếm và tạo phiên giữ fill 0. Tôn trọng prefers-reduced-motion.

## Cửa sổ thư mục desktop

- App Electron giữ backend filesystem trong desktop/, frontend chỉ nhận cây qua bridge cố định.
- Cửa sổ bên phải rộng theo --size-folder-window = 320px; khoảng cách control 12px và icon 16px như UI chung.
- Root mặc định mở, các nhánh con có thể thu/mở. Thư mục đứng trước file, tên sắp tự nhiên; giữ file ẩn và thư mục rỗng.
- Đóng cửa sổ không xóa cây; Folder ở thanh trên mở lại. Nút folder-plus trong cửa sổ chọn thư mục khác.
- Cây độc lập với route và panel chat. Trên màn hẹp ưu tiên cửa sổ thư mục đang mở.
- Chọn file hiện chỉ đánh dấu dòng. Chưa có editor, watcher hoặc lưu thư mục sau khi thoát app.

## Tên dự án gắn với thư mục

- Chọn Folder trước: chọn thư mục native, sau đó mở ProjectDialog với thư mục đã điền và tên dự án còn trống.
- Tạo dự án trước: cùng ProjectDialog có ô Tên dự án và nút Chọn thư mục.
- Chỉ xác nhận khi có đủ tên và thư mục; Hủy không tạo dữ liệu.
- Hook useProjectWorkspace điều phối tạo ID và gắn cây theo ID dự án; layout chỉ quản lý mở/đóng UI.
- Cửa sổ cây hiển thị tên dự án ở tiêu đề, giữ tên thư mục thật trong cây. Menu dự án có Mở thư mục dự án; đổi tên không đổi liên kết.

## Xóa cuộc trò chuyện

Menu mỗi dòng phiên có hành động Xóa cuộc trò chuyện với icon TrashIcon và chữ dùng --color-danger. Chọn hành động chỉ mở ConfirmDeleteDialog; Hủy, nút đóng và Escape không xóa. Nút xác nhận mới gọi deleteSession tại core. Dữ liệu phiên được bỏ khỏi nguồn chung nên Ghim/Dự án/Gần đây cùng cập nhật; xóa phiên đang chọn đưa activeSessionId về null, không xóa dự án hoặc cây filesystem.

## Khung chat tại Trang chủ

- HomePage đọc Outlet context do layout cung cấp; ChatWindow/ChatComposer nhận props, không đọc core store trực tiếp.
- Header theo tên phiên; vùng tin nhắn cuộn riêng; composer nằm dưới, co theo chiều rộng giữa các panel.
- Menu phê duyệt có đúng ba lựa chọn do người dùng yêu cầu; lưu theo phiên, không tự mở rộng bridge hoặc quyền filesystem.
- Ô mô hình trống khi CHAT_MODELS chưa có phần tử; không thêm model mẫu. Nút gửi khóa và core giữ nguyên bản nháp nếu thiếu model.
- Hai icon Shield/Send là TSX riêng có ID trong registry. Màu, khoảng cách và kích thước composer lấy từ token/CSS chung.

## Composer nổi gọn và icon chế độ

- Yêu cầu phê duyệt dùng ShieldIcon; Phê duyệt giúp tôi dùng SparklesIcon; Toàn quyền truy cập dùng WarningIcon, chữ/icon màu --color-danger ở cả menu và trigger.
- Composer tối đa 680px, ô nhập tối thiểu 32px, nút gửi 30px; trạng thái rỗng đo được cao 88px thay cho 142px trước đó.
- Thanh control dùng grid với cột quyền giới hạn 232px, rút gọn chữ khi hẹp thay vì xuống dòng; chuyển chế độ không thay vị trí các nút.
- Composer là lớp absolute trong cửa sổ chat; wrapper trong suốt và chỉ ô nhập nhận pointer. Vùng tin nhắn kéo dài phía dưới composer.
- useFloatingComposer.effect.ts dùng ResizeObserver và cleanup, đo vùng cần chừa cuối để tin cuối không bị che khi nhập nhiều dòng. Chỉ giữ đáy khi người dùng đang ở đáy; không kéo xuống khi đang đọc tin cũ.
