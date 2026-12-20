---
name: frontend-folder-architecture
description: Dùng khi khởi tạo frontend web React/TypeScript theo chuẩn 9 thư mục, phân loại file mới hoặc rà soát chiều import trong dự án dùng cấu trúc này.
metadata:
  globs: "src/**/*"
---

# Tầng 2 · Kiến trúc thư mục frontend

<scope>

Dùng cho frontend web mới chọn chuẩn 9 thư mục hoặc frontend hiện có đã áp dụng chuẩn này. Với dự án hiện có, kiểm tra cây thư mục và quy tắc riêng của dự án trước khi thêm hay di chuyển file.

</scope>

<core_rules>

- **ARCH-01 · Giữ đúng 9 thư mục trực tiếp dưới `src/`.** Theo thứ tự cấp từ thấp đến cao: `config/`, `assets/`, `styles/`, `api/`, `core/`, `effects/`, `components/`, `layouts/`, `pages/`.
- **ARCH-02 · Giữ một chiều phụ thuộc.** Cấp dưới không import cấp trên. Cấp trên chỉ import các thư mục đã được cấp quyền trong [ma trận](../../../layer-3/frontend/frontend-folder-architecture/file-placement-and-imports.md). Các page không import lẫn nhau.
- **ARCH-03 · Tách UI, nghiệp vụ và giao tiếp mạng.** Component nhận dữ liệu qua props, không gọi API trực tiếp hay đọc/ghi global store nghiệp vụ. `core/` có `stores/`, `hooks/`, `services/`, `utils/` và không chứa JSX. Listener DOM trong `effects/` phải có cleanup.
- **ARCH-04 · Đặt tên theo vai trò.** Component, page và layout dùng PascalCase. File logic, API, config, effect và style dùng camelCase hoặc kebab-case kèm hậu tố vai trò khi phù hợp. Page nằm trong `pages/<feature>/` và tối đa 300 dòng.
- **ARCH-05 · Kiểm tra trước khi bàn giao.** Với các file vừa thêm hoặc di chuyển, kiểm tra đúng vị trí, chiều import và các import bị ảnh hưởng. Khi dự án có lệnh typecheck hoặc build, dùng lệnh sẵn có để xác minh.

</core_rules>

<references>

- [Phân loại file và ma trận import](../../../layer-3/frontend/frontend-folder-architecture/file-placement-and-imports.md) khi đặt file mới hoặc rà soát phụ thuộc.
- [Cây mẫu và luồng đặt file](../../../layer-4/frontend/frontend-folder-architecture/checkout-folder-example.md) khi dựng cấu trúc mới hoặc cần ví dụ hoàn chỉnh.
- [Tài liệu kiến trúc gốc trong repo](../../../../../AgentHarnessLocal-fe/docs/rules01/rules01.md).

</references>
