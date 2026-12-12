# Icon thanh điều hướng

`index.ts` tập hợp các component icon theo ID. Mỗi file TSX chứa mã SVG/JSX, không có state, effect hoặc nghiệp vụ. Chủ dự án yêu cầu trực tiếp đặt các component icon tại đây; đây là ngoại lệ giới hạn cho quy tắc assets không chứa TypeScript/JSX.

| File | ID | Hình học |
| --- | --- | --- |
| HomeIcon.tsx | home | Nhà có cửa khoét rỗng |
| LibraryIcon.tsx | library | Bốn ô vuông bo góc |
| SettingsIcon.tsx | settings | Ba thanh trượt và núm bo góc |
| PanelIcon.tsx | panel | Khung bo góc có vạch chia bên trái |

Thông số dùng chung:

- Tọa độ thiết kế: `viewBox="0 0 24 24"`; đường nét và bán kính riêng của hình nằm trong JSX của từng component.
- Kích thước hiển thị: `--size-icon` = 20px; vùng nút `--size-control` = 36px.
- Nét điều hướng: `--icon-navigation-stroke-width` = 1.3; đầu nét và giao nét bo tròn theo `.icon`.
- Màu: `--color-navigation-icon` = #FFFFFF.
- Home/Library/Settings: fill-opacity 0 khi chưa chọn, 1 khi chọn/hover/focus; chuyển 220ms theo `--motion-icon-duration`.
- Panel giữ viền (`fill: none`). `prefers-reduced-motion` tắt chuyển động.
- Token nằm trong `src/styles/tokens.css`; vị trí nút do `navigation.css`, trạng thái fill do `animations.css`. Không nhân bản các thông số này vào từng component.
