# Tầng 3 · Phân loại file và ma trận import

| Cấp | Thư mục | Trách nhiệm | Được import từ các thư mục khác trong `src/` |
| --- | --- | --- | --- |
| 1 | `config/` | Hằng số, biến môi trường, cấu hình tĩnh. | Không có. |
| 2 | `assets/` | Ảnh, icon, font và tài nguyên tĩnh. | Không có. |
| 3 | `styles/` | Token, reset, style toàn cục, khai báo animation. Ưu tiên token đã có. | CSS và token nội bộ. |
| 4 | `api/` | HTTP client, DTO, endpoint và hàm gửi/nhận dữ liệu. | `config/`. |
| 5 | `core/` | Global state trong `stores/`, state và luồng tái sử dụng trong `hooks/`, nghiệp vụ trong `services/`, hàm thuần trong `utils/`. | `config/`, `api/`. |
| 6 | `effects/` | Scroll, observer, feedback và tương tác DOM có cleanup. | `config/`, `core/utils/`. |
| 7 | `components/` | UI nhận props. Linh kiện cơ bản ở `ui/`, khối tái sử dụng ở `shared/`. | `config/`, `assets/`, `styles/`, `core/utils/`, `effects/`. |
| 8 | `layouts/` | Header, Sidebar, Footer, Outlet và bố cục chung. Luồng tải dữ liệu và xử lý form riêng thuộc màn hình con. | `config/`, `assets/`, `styles/`, `core/`, `effects/`, `components/`. |
| 9 | `pages/` | Điều phối route, dữ liệu và giao diện của một màn hình. | Cấp 1–8. |

## Cây tài nguyên trong `assets/`

| Thư mục con | Dùng cho |
| --- | --- |
| `icons/` | Icon chức năng và điều hướng, ví dụ `search.svg`. |
| `logos/` | Logo, wordmark và biến thể thương hiệu, ví dụ `brand-dark.svg`. |
| `images/` | Ảnh nội dung, ví dụ `product-preview.webp`. |
| `backgrounds/` | Ảnh và họa tiết dùng làm nền, ví dụ `sign-in-pattern.svg`. Màu nền và gradient khai báo bằng CSS thuộc `styles/`. |
| `illustrations/` | Hình minh họa onboarding, trang rỗng và trang lỗi. |
| `fonts/` | File phông chữ và giấy phép đi kèm. Khai báo `@font-face` thuộc `styles/`. |
| `audio/` | File âm thanh, ví dụ `notification.ogg`. |
| `videos/` | Video tĩnh đóng gói cùng ứng dụng, ví dụ `intro.webm`. |
| `locales/` | File dữ liệu bản dịch tĩnh, ví dụ `vi.json`. |

Tạo thư mục con khi có tài nguyên tương ứng. Logic phát âm thanh, chọn chủ đề hoặc đổi ngôn ngữ được đặt theo trách nhiệm ở các thư mục frontend khác.

## Cách áp dụng

1. Xác định trách nhiệm chính của từng file trước khi chọn vị trí. Với một màn hình mới, phân biệt phần điều phối route, logic dữ liệu và phần hiển thị.
2. Kiểm tra import thực tế theo bảng. Ví dụ, `components/shared/OrderSummary.tsx` nhận dữ liệu qua props. `pages/checkout/CheckoutPage.tsx` gọi hook trong `core/`, hook có thể gọi `api/order.api.ts`.
3. Khi hai page cần dùng chung, chuyển phần UI về `components/` hoặc phần logic về `core/` tùy trách nhiệm. Nếu một page vượt 300 dòng, tách theo cùng nguyên tắc.

[Cây mẫu cho màn Checkout](../../../layer-4/frontend/frontend-folder-architecture/checkout-folder-example.md)
