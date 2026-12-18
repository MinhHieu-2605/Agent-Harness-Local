# Layer 4 · ConfirmDeleteDialog example

**Item type** · Reuse an existing component.

The shared component is [ConfirmDeleteDialog.tsx](../../../../../src/components/ui/ConfirmDeleteDialog.tsx). Import it using the appropriate path from the screen you are editing. The JSX below comes from a chat management screen.

```tsx
{pendingChat && (
  <ConfirmDeleteDialog
    name={pendingChat.title}
    onClose={handleCancelDelete}
    onConfirm={handleConfirmDelete}
  />
)}
```

`pendingChat` holds the chat selected for deletion. `handleCancelDelete` clears the pending selection. `handleConfirmDelete` calls the existing deletion flow with the selected chat ID. For other item types, set confirmation labels according to the [layer 3 guide](../../../layer-3/frontend/ui-components/delete-action.md).
