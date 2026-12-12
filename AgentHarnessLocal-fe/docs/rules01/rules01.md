# FRONTEND ARCHITECTURE MASTER RULES (STRICT AGENT DIRECTIVE)

> **Mục tiêu tài liệu:** Định nghĩa cấu trúc thư mục bất biến, phân tách trách nhiệm (Separation of Concerns) và luồng phụ thuộc một chiều cho toàn bộ dự án Frontend. AI Agent bắt buộc phải đọc và tuân thủ 100% quy tắc này trước khi tạo hoặc chỉnh sửa bất kỳ file nào.

---

## 1. QUY TẮC TỔNG QUÁT & BẢO VỆ CẤU TRÚC

1. **Cấm tự ý tạo thư mục gốc:** Chỉ được phép làm việc bên trong 9 thư mục đã định sẵn dưới đây. Không tạo thêm thư mục cấp 1 (như `utils/`, `hooks/`, `services/`, `types/` ở ngoài) — tất cả phải nằm đúng vị trí quy định bên trong cây thư mục chuẩn.
2. **Quy tắc phụ thuộc một chiều (Strict Dependency Direction):**
   - Cấp cao được phép import Cấp thấp.
   - **Cấp thấp tuyệt đối cấm import ngược lên Cấp cao.**
   - Các file cùng cấp trong `pages/` tuyệt đối không import lẫn nhau.
3. **Chuẩn hóa tên thư mục & file:**
   - Thư mục giao diện dùng số nhiều: `layouts/`, `styles/`, `components/`, `pages/`, `effects/`, `assets/`.
   - File Component/Page/Layout viết `PascalCase` (VD: `CheckoutPage.tsx`, `MainLayout.tsx`).
   - File Logic/API/Config/Effect/Style viết `camelCase` hoặc `kebab-case` kèm hậu tố vai trò (VD: `order.api.ts`, `useAuth.hook.ts`, `scroll.effect.ts`, `app.config.ts`).

---

## 2. BẢNG PHÂN CẤP 9 THƯ MỤC TỪ NỀN MÓNG ĐẾN MÀN HÌNH

```text
src/
├── config/       # [CẤP 1] Cấu hình tĩnh, biến môi trường, hằng số hệ thống
├── assets/       # [CẤP 2] Tài nguyên nhị phân tĩnh (ảnh, icon, font, json)
├── styles/       # [CẤP 3] Design tokens, biến CSS, reset & animations toàn cục
├── api/          # [CẤP 4] Giao tiếp HTTP/Server, chuẩn hóa DTO
├── core/         # [CẤP 5] Bộ não nghiệp vụ thuần logic (stores, hooks, services, utils)
├── effects/      # [CẤP 6] Tương tác DOM trình duyệt, scroll, observer, feedback UI
├── components/   # [CẤP 7] Linh kiện giao diện tái sử dụng (Dumb/Presentational UI)
├── layouts/      # [CẤP 8] Khung xương bố cục trang (Header, Sidebar, Footer, Outlet)
└── pages/        # [CẤP 9] Màn hình hoàn chỉnh (Smart Container điều phối toàn bộ)
```

### Chi tiết quy định từng cấp thư mục

| Cấp & Thư mục | Bản chất thực thi | Cấu trúc con & Thứ tự trong file | Quyền Import (Được phép) | Cấm tuyệt đối (Vi phạm = Lỗi) |
| :--- | :--- | :--- | :--- | :--- |
| **Cấp 1: `config/`** | Tĩnh tuyệt đối (Chỉ đọc) | `env.config.ts`, `api.config.ts`, `routes.config.ts`, `constants.config.ts`<br>1. Đọc biến môi trường<br>2. Enums / Phân quyền<br>3. Export Object `as const` | Không import thư mục nội bộ nào. | Cấm hàm động, cấm `useState`, cấm logic nghiệp vụ. |
| **Cấp 2: `assets/`** | Tĩnh thuần túy (Tài nguyên) | `icons/`, `images/`, `fonts/`, `locales/` | Không import. | Cấm chứa file `.ts`, `.tsx`, `.js` xử lý logic. |
| **Cấp 3: `styles/`** | Tĩnh / Khai báo thị giác | `tokens.css`, `reset.css`, `global.css`, `animations.css`<br>1. `:root` Design Tokens<br>2. Base HTML tags<br>3. Shared classes & `@keyframes` | Chỉ import file CSS/Token nội bộ. | Cấm hardcode mã màu hoặc kích thước lẻ ở `components/` hay `pages/` nếu đã có token. |
| **Cấp 4: `api/`** | Động bất đồng bộ (Mạng) | `httpClient.ts`, `[feature].api.ts`<br>1. Import `httpClient` & `config/`<br>2. `RequestDTO` & `ResponseDTO`<br>3. Endpoint constants<br>4. Pure `async` CRUD functions (`getList`, `getById`, `create`, `update`, `delete`) | `config/` | Cấm `useState`, cấm `toast`/alert, cấm gọi Store, cấm render UI. |
| **Cấp 5: `core/`** | Động & Thuần logic (Không UI) | **4 nhánh bắt buộc:**<br>• `core/stores/` (Global State)<br>• `core/hooks/` (Custom Hooks)<br>• `core/services/` (Nghiệp vụ phức tạp)<br>• `core/utils/` (Pure Helpers: format tiền, ngày) | `config/`, `api/` | **Cấm tuyệt đối JSX/HTML (`<div>`)**. Cấm import `components/`, `layouts/`, `pages/`. |
| **Cấp 6: `effects/`** | Động trên DOM trình duyệt | `scroll.effect.ts`, `observer.effect.ts`, `feedback.effect.ts`<br>1. Constants thời gian/ngưỡng<br>2. Hàm kích hoạt hiệu ứng<br>3. Hàm dọn dẹp (`cleanup`/`disconnect`) | `config/`, `core/utils/` | Cấm gọi `api/`, cấm lưu trữ dữ liệu nghiệp vụ. Mọi listener bắt buộc có `cleanup`. |
| **Cấp 7: `components/`** | Động cục bộ / Thụ động | • `components/ui/` (Button, Input, Modal)<br>• `components/shared/` (ProductCard, SearchBar) | `config/`, `assets/`, `styles/`, `core/utils/`, `effects/` | **Cấm gọi trực tiếp `api/`**. Cấm đọc/ghi Global Store nghiệp vụ. Dữ liệu phải nhận qua `Props`. |
| **Cấp 8: `layouts/`** | Cấu trúc khung xương | `MainLayout.tsx`, `AuthLayout.tsx`, `BlankLayout.tsx` | `config/`, `assets/`, `styles/`, `core/`, `effects/`, `components/` | Cấm chứa logic tải dữ liệu nghiệp vụ hoặc xử lý form của từng màn hình con. |
| **Cấp 9: `pages/`** | Động tổng hợp (Nhạc trưởng) | Chia theo module: `pages/[feature]/[Name]Page.tsx` | Tất cả các cấp từ **Cấp 1 $\rightarrow$ Cấp 8** | Cấm `Page A` import `Page B`. Không để file vượt quá 300 dòng (phải tách ra `components/` và `core/`). |

---

## 3. BẢN ĐỒ RA QUYẾT ĐỊNH KHI AGENT TẠO CODE MỚI

Khi nhận yêu cầu tính năng mới, AI Agent phải phân rã và đặt code vào đúng thư mục theo checklist sau:
- **Hằng số, URL, giới hạn số lượng, quyền hạn** $\rightarrow$ Đặt vào `config/`.
- **Gọi API lấy hoặc gửi dữ liệu lên Server** $\rightarrow$ Đặt vào `api/`.
- **Hàm format chuỗi/tiền/ngày, phép tính toán học dùng chung** $\rightarrow$ Đặt vào `core/utils/`.
- **Dữ liệu dùng chung giữa nhiều màn hình (User, Giỏ hàng, Theme)** $\rightarrow$ Đặt vào `core/stores/`.
- **Logic state + effect phức tạp có thể tái sử dụng** $\rightarrow$ Đặt vào `core/hooks/`.
- **Hiệu ứng cuộn trang, thông báo toast, animation DOM** $\rightarrow$ Đặt vào `effects/`.
- **Khối giao diện hiển thị nhận dữ liệu qua `Props`** $\rightarrow$ Đặt vào `components/`.
- **Khung sườn bọc ngoài có Header/Sidebar** $\rightarrow$ Đặt vào `layouts/`.
- **Ghép nối toàn bộ thành 1 màn hình có URL riêng** $\rightarrow$ Đặt vào `pages/`.