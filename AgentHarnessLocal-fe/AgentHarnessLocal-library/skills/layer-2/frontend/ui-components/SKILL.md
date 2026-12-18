---
name: ui-components
description: Apply the shared design system when creating, changing, or reviewing React components in Apex Local.
metadata:
  globs: "src/components/**/*.tsx;src/layouts/**/*.tsx;src/pages/**/*.tsx"
---

# Layer 2 · Core rules

Use consistent components, icons, and semantic colors when adding or changing Apex Local interfaces.

- **UI-01 · Shared components.** Check the [shared UI folder](../../../../../src/components/ui) before creating a variant. Reuse existing props and behavior when they meet the requirements.
- **UI-02 · Action colors.** Use red for deletion, yellow for stopping or disconnecting, and green for connected status. Use the [app's design tokens](../../../../../src/styles/tokens.css).
- **UI-03 · Confirm deletion.** When confirmation is required, invoke deletion from the confirmation callback. Cancel, Close, and Escape only dismiss the dialog.

For delete actions, read the [button and confirmation guide](../../../layer-3/frontend/ui-components/delete-action.md).
