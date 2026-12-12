# IN-FILE CODE PRIORITY & 10-LAYER EXECUTION RULES

> **Mục tiêu tài liệu:** Quy định thứ tự ưu tiên từ trên xuống dưới bên trong **một file code** để đảm bảo an toàn thực thi (tránh lỗi Temporal Dead Zone), tối ưu hiệu năng render và giúp con người kiểm soát code qua các nhãn phân tầng tiếng Việt.

---

## 1. NGUYÊN TẮC ƯU TIÊN CỐT LÕI (5 CẶP QUYỀN LỰC)

Khi sắp xếp các khối mã trong cùng một file, AI Agent bắt buộc tuân thủ 5 nguyên tắc ưu tiên từ trên xuống dưới:

1. **Tĩnh trước $\rightarrow$ Động sau:** Khai báo `import`, `interface/type`, hằng số (`const`), và hàm thuần túy (`Pure Helpers`) **luôn nằm trên** các hook trạng thái (`useState`, `useEffect`) để tránh lỗi khởi tạo (`ReferenceError / TDZ`).
2. **Dữ liệu gốc trước $\rightarrow$ Dữ liệu dẫn xuất sau:** `useState` (nguồn sự thật) luôn nằm trên `useMemo` và các biến tính toán tức thì (`Derived State`).
3. **Tự động chạy ngầm trước $\rightarrow$ Hành động người dùng sau:** `useEffect`, `setInterval`, và các `EventListener` tự chạy theo vòng đời phải nằm trên các hàm xử lý sự kiện bấm nút (`handle...`) để dễ kiểm soát rủi ro và hàm dọn dẹp (`cleanup`).
4. **Nghiệp vụ lõi trước $\rightarrow$ Hiệu ứng bề mặt sau:** Luồng xử lý dữ liệu Server (Validate $\rightarrow$ Build Payload $\rightarrow$ Call API) luôn xếp trên các hàm tương tác UI thuần túy (đóng/mở modal, chuyển tab, gọi `effects/`).
5. **Chặn lỗi trước $\rightarrow$ Vẽ giao diện sau:** Trong khối render JSX, các điều kiện chặn (`Guard Clauses`: `isLoading`, `isError`, `isEmpty`) luôn đứng đầu tiên trước khi render khung layout và vòng lặp `.map()`.

---

## 2. PHÂN CẤP ƯU TIÊN CỦA 3 LOẠI VÒNG LẶP

- **Ưu tiên 1 — Vòng lặp tính toán dữ liệu (`filter`, `reduce`, `sort`):** Đặt tại **Tầng 5** (bọc trong `useMemo` nếu mảng lớn). Phải tính xong dữ liệu trước khi chạy hiệu ứng ngầm hoặc render.
- **Ưu tiên 2 — Vòng lặp thời gian & Lắng nghe sự kiện (`setInterval`, `requestAnimationFrame`, `addEventListener`):** Đặt tại **Tầng 6** (bên trong `useEffect`). **Bắt buộc có khối `return () => { ... }` để dọn dẹp bộ nhớ.**
- **Ưu tiên 3 — Vòng lặp nhân bản giao diện (`.map()`):** Đặt tại **Tầng 10** (JSX Render). Chỉ dùng để render `components/`, cấm viết logic tính toán phức tạp hoặc gọi API bên trong `.map()`.

---

## 3. BẢNG THỨ TỰ 10 TẦNG TRONG 1 FILE `pages/` (CHUẨN ĐẦY ĐỦ)

Mọi file trong `pages/` phải tuân thủ nghiêm ngặt thứ tự 10 tầng sau và **bắt buộc gắn comment tiếng Việt chuẩn xác trên đầu mỗi tầng**:

| Tầng | Tên khối & Nhãn Comment Tiếng Việt Bắt Buộc | Bản chất & Thành phần bên trong | Quy tắc kiểm soát kỹ thuật |
| :--- | :--- | :--- | :--- |
| **Tầng 1** | `// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: ... ===` | 1. Thư viện lõi (`react`, `react-router-dom`)<br>2. `config/` & `api/`<br>3. `core/` (`stores`, `hooks`, `utils`)<br>4. `layouts/`, `components/`, `effects/`<br>5. `assets/` & `styles/` | Xếp đúng thứ tự từ ngoài vào trong, từ nền móng lên giao diện. |
| **Tầng 2** | `// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: ... ===` | 1. `interface` / `type` của Props và Data<br>2. Hằng số cấu hình cục bộ (`UPPER_SNAKE_CASE`) | Cấm để số cứng (magic numbers) hoặc chuỗi cấu hình rải rác ở các tầng bên dưới. |
| **Tầng 9***<br>*(Vị trí an toàn)* | `// === [TẦNG 9 - HÀM TIỆN ÍCH THUẦN TÚY]: ... ===` | Các hàm tính toán/format thuần túy (`input -> output`), không dùng `state`, `props` hay `api/`. | **Bắt buộc đặt bên ngoài (phía trên) Component** để tránh lỗi Temporal Dead Zone khi Tầng 5, 6, 7 gọi tới. Nếu dùng lại ở file khác, chuyển sang `core/utils/`. |
| **Tầng 3** | `// === [TẦNG 3 - BỐI CẢNH HỆ THỐNG & STORE]: ... ===` | 1. Router hooks (`useParams`, `useNavigate`, `useLocation`)<br>2. Global Store hooks (`useAuthStore`, `useCartStore`) | Khai báo ngay dòng đầu tiên bên trong thân Component. |
| **Tầng 4** | `// === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: ... ===` | 1. `useState` dữ liệu chính $\rightarrow$ `useState` trạng thái UI (`isLoading`, `isSubmitting`, `isModalOpen`)<br>2. `useRef` (DOM refs, biến không gây re-render) | Không khai báo `useState` xen kẽ giữa các hàm ở tầng dưới. |
| **Tầng 5** | `// === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: ... ===` | 1. Cờ dẫn xuất đơn giản (`const isEmpty = list.length === 0`)<br>2. `useMemo` (`filter`, `sort`, `reduce`) | **Cấm dùng `useEffect` để tính toán dữ liệu dẫn xuất từ `useState`.** |
| **Tầng 6** | `// === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: ... ===` | 1. `useEffect` fetch dữ liệu khởi tạo (Mount)<br>2. `useEffect` đồng bộ theo biến phụ thuộc (Watchers)<br>3. `setInterval` / `addEventListener` + **Cleanup function** | Các hàm `async` được gọi bên trong `useEffect` phải khai báo bằng từ khóa `function tenHam()` ở đầu Tầng 7 để hưởng cơ chế hoisting. |
| **Tầng 7** | `// === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: ... ===` | Xếp theo **Quy luật bậc thang (Step-down Rule)**:<br>1. Hàm khởi tạo dữ liệu (`async function fetch...`)<br>2. Hàm tổng điều phối (`handleSubmit`, `handleCheckout`)<br>3. Hàm kiểm tra điều kiện (`validate...`)<br>4. Hàm đóng gói dữ liệu (`buildPayload...`)<br>5. Hàm gọi `api/` & cập nhật Tầng 4 | Đọc từ trên xuống dưới phải thấy rõ quy trình tổng quan trước, chi tiết thực thi sau. |
| **Tầng 8** | `// === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: ... ===` | 1. Hàm đóng/mở Modal, chuyển Tab, chọn Item (`handleToggle...`)<br>2. Hàm gọi hiệu ứng từ `effects/` (`scrollToTop`, `triggerToast`) | Tách bạch hoàn toàn khỏi luồng gửi/nhận dữ liệu Server ở Tầng 7. |
| **Tầng 10** | `// === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: ... ===` | 1. Guard Render (`if (isLoading) return ...`, `if (isEmpty) return ...`)<br>2. Khung `layouts/`<br>3. Vòng lặp `.map()` & gắn sự kiện từ Tầng 7, 8 | **Cấm viết hàm xử lý dài dòng bên trong `onClick={...}`.** Mọi sự kiện phải trỏ về tên hàm ở Tầng 7 hoặc Tầng 8. |

---

## 4. CẤU TRÚC RÚT GỌN CHO CÁC THƯ MỤC KHÁC (NON-PAGE FILES)

Không áp dụng đủ 10 tầng cho các file không phải màn hình; thay vào đó sử dụng khung rút gọn tương ứng:

- **`components/` (6 Tầng):** Tầng 1 (Imports) $\rightarrow$ Tầng 2 (`Props` Interface & Constants) $\rightarrow$ Tầng 4 (Local UI State/Refs) $\rightarrow$ Tầng 5 (Derived UI flags `isDisabled`) $\rightarrow$ Tầng 8 (UI Event Handlers) $\rightarrow$ Tầng 10 (JSX Render).
- **`layouts/` (5 Tầng):** Tầng 1 (Imports) $\rightarrow$ Tầng 2 (Slot/Children Types) $\rightarrow$ Tầng 3 & 4 (Auth Store + Sidebar toggle State) $\rightarrow$ Tầng 8 (Navigation/Toggle Handlers) $\rightarrow$ Tầng 10 (Layout JSX + `{children}` / `<Outlet />`).
- **`core/hooks/` (6 Tầng):** Tầng 1 (Imports) $\rightarrow$ Tầng 2 (Types & Constants) $\rightarrow$ Tầng 3 (Global Store) $\rightarrow$ Tầng 4 (State & Refs) $\rightarrow$ Tầng 6 (`useEffect` + Cleanup) $\rightarrow$ Tầng 7 (Action Functions & `return { state, actions }`). *(Không có Tầng 10 JSX)*.
- **`api/` (4 Tầng):** Tầng 1 (Imports `httpClient`, `config/`) $\rightarrow$ Tầng 2 (`RequestDTO`, `ResponseDTO` & Endpoint Constants) $\rightarrow$ Tầng 7 (Pure Async CRUD Functions).

---

## 5. QUY TẮC COMMENT TIẾNG VIỆT BẮT BUỘC CHO AI AGENT

Để người điều phối không cần đọc sâu cú pháp vẫn nắm được cấu trúc file, AI Agent **bắt buộc** phải:
1. Chèn tiêu đề phân tầng tiếng Việt ngay trên đầu mỗi khối mã theo đúng định dạng:
   `// === [TẦNG X - TÊN TẦNG]: Mô tả ngắn gọn bằng tiếng Việt khối này đang làm gì ===`
2. Với mỗi hàm nghiệp vụ ở **Tầng 7**, viết 1 dòng comment tiếng Việt giải thích mục đích trước khi khai báo hàm (VD: `// Kiểm tra điều kiện giỏ hàng trước khi gửi đơn lên Server`).
3. Tự kiểm tra lại toàn bộ file trước khi trả kết quả: đảm bảo không có `useEffect` nào dùng để tính toán `Derived State`, không có `api/` nào được gọi trực tiếp trong `components/` hay trong `onClick` của Tầng 10.