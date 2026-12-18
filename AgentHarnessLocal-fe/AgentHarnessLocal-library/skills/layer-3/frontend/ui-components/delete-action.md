# Layer 3 · Confirm a delete action

1. Show the actual item name so the user knows what will be deleted. For a row menu, take the name from that row.
2. Track the item awaiting confirmation in the screen that opens the dialog. Show the dialog only when an item is selected.
3. Match the labels to the item. The default labels in `ConfirmDeleteDialog` refer to a chat. Other screens must provide appropriate `title` and `confirmLabel` values using the app's translation keys.
4. Call the existing delete operation from the confirmation callback. On cancellation, clear only the pending selection.

See the [ConfirmDeleteDialog example](../../../layer-4/frontend/ui-components/confirm-delete.md) for integration.
