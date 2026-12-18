# Layer 3 · File placement and import matrix

| Layer | Folder | Responsibility | Allowed imports from other folders in `src/` |
| --- | --- | --- | --- |
| 1 | `config/` | Constants, environment variables, and static configuration. | None. |
| 2 | `assets/` | Images, icons, fonts, and static resources. | None. |
| 3 | `styles/` | Tokens, resets, global styles, and animation definitions. Prefer existing tokens. | Internal CSS and tokens. |
| 4 | `api/` | HTTP clients, DTOs, endpoints, and functions for sending and receiving data. | `config/`. |
| 5 | `core/` | Global state in `stores/`, reusable state and flows in `hooks/`, business logic in `services/`, and pure functions in `utils/`. | `config/`, `api/`. |
| 6 | `effects/` | Scrolling, observers, feedback, and DOM interactions with cleanup. | `config/`, `core/utils/`. |
| 7 | `components/` | UI driven by props. Place primitives in `ui/` and reusable blocks in `shared/`. | `config/`, `assets/`, `styles/`, `core/utils/`, `effects/`. |
| 8 | `layouts/` | Header, Sidebar, Footer, Outlet, and shared layouts. Child screens handle their own data loading and forms. | `config/`, `assets/`, `styles/`, `core/`, `effects/`, `components/`. |
| 9 | `pages/` | Coordinate routing, data, and UI for one screen. | Layers 1–8. |

## Asset folders under `assets/`

| Subfolder | Purpose |
| --- | --- |
| `icons/` | Action and navigation icons such as `search.svg`. |
| `logos/` | Logos, wordmarks, and brand variants such as `brand-dark.svg`. |
| `images/` | Content images such as `product-preview.webp`. |
| `backgrounds/` | Background images and patterns such as `sign-in-pattern.svg`. CSS background colors and gradients belong in `styles/`. |
| `illustrations/` | Illustrations for onboarding, empty states, and error pages. |
| `fonts/` | Font files and their licenses. Keep `@font-face` declarations in `styles/`. |
| `audio/` | Audio files such as `notification.ogg`. |
| `videos/` | Static videos bundled with the app, such as `intro.webm`. |
| `locales/` | Static translation data such as `vi.json`. |

Create subfolders as assets become available. Place audio playback, theme selection, and language switching logic in the appropriate frontend layers according to responsibility.

## Applying the matrix

1. Identify each file's primary responsibility before placing it. For a new screen, separate route coordination, data logic, and presentation.
2. Check actual imports against the table. For instance, `components/shared/OrderSummary.tsx` receives data through props. `pages/checkout/CheckoutPage.tsx` calls a hook in `core/`, which may call `api/order.api.ts`.
3. When two pages share functionality, move UI into `components/` and logic into `core/` according to responsibility. Apply the same rule to split a page that exceeds 300 lines.

[Sample tree for the Checkout screen](../../../layer-4/frontend/frontend-folder-architecture/checkout-folder-example.md)
