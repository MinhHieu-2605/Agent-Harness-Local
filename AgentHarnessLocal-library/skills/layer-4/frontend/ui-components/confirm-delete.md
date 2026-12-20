# Tầng 4 · Mẫu dùng ConfirmDeleteDialog

**Loại mục** · Dùng lại component có sẵn.

Nguồn dùng chung là [ConfirmDeleteDialog.tsx](../../../../../AgentHarnessLocal-fe/src/components/ui/ConfirmDeleteDialog.tsx). Import component này từ màn đang chỉnh sửa bằng đường dẫn phù hợp. Ví dụ dưới đây là phần JSX của màn quản lý phiên.

```tsx
{pendingChat && (
  <ConfirmDeleteDialog
    name={pendingChat.title}
    onClose={handleCancelDelete}
    onConfirm={handleConfirmDelete}
  />
)}
```

`pendingChat` là phiên người dùng vừa chọn để xóa. `handleCancelDelete` xóa lựa chọn chờ xác nhận. `handleConfirmDelete` gọi luồng xóa hiện có với ID của phiên đã chọn. Khi áp dụng cho đối tượng khác, đặt nhãn xác nhận theo [hướng dẫn tầng 3](../../../layer-3/frontend/ui-components/delete-action.md).
