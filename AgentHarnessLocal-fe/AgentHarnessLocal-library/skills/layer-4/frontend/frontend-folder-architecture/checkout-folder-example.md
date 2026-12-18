# Layer 4 · Sample web frontend tree

This example shows file placement for the Checkout screen. Add files only when the screen needs the corresponding functionality.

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
CheckoutPage.tsx → OrderSummary.tsx (receives data through props)
MainLayout.tsx   → Outlet (wraps the Checkout route)
```

</example>

Keep the shared layout. Move Checkout state and actions into a hook for reuse or separation of responsibilities. Choose feature, page, and API names that match the actual task.

[Check the import matrix](../../../layer-3/frontend/frontend-folder-architecture/file-placement-and-imports.md)
