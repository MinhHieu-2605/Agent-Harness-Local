# Tầng 4 · Cây mẫu frontend web

Ví dụ phân bổ file cho màn Checkout. Chỉ thêm file của màn khi có trách nhiệm tương ứng.

<example type="good">

```text
src/
├── config/
│   └── api.config.ts
├── assets/
│   ├── icons/
│   ├── logos/
│   ├── images/
│   ├── backgrounds/
│   ├── illustrations/
│   ├── fonts/
│   ├── audio/
│   ├── videos/
│   └── locales/
├── styles/
│   └── tokens.css
├── api/
│   └── order.api.ts
├── core/
│   ├── stores/
│   ├── hooks/
│   │   └── useCheckout.hook.ts
│   ├── services/
│   └── utils/
├── effects/
├── components/
│   ├── ui/
│   └── shared/
│       └── OrderSummary.tsx
├── layouts/
│   └── MainLayout.tsx
└── pages/
    └── checkout/
        └── CheckoutPage.tsx
```

```text
CheckoutPage.tsx → useCheckout.hook.ts → order.api.ts → api.config.ts
CheckoutPage.tsx → OrderSummary.tsx (nhận dữ liệu qua props)
MainLayout.tsx   → Outlet (bọc route Checkout)
```

</example>

Giữ khung layout dùng chung. Đưa trạng thái và thao tác của Checkout vào hook khi cần dùng lại hoặc tách trách nhiệm. Chọn lại tên feature, tên page và API theo tác vụ thật.

[Đối chiếu ma trận import](../../../layer-3/frontend/frontend-folder-architecture/file-placement-and-imports.md)
