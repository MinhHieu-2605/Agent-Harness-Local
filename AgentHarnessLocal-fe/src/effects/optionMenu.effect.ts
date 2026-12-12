// === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Đóng menu trước khi giá trị form thay đổi, không giữ bản vẽ thoát cũ ===
// Commit là một thao tác đồng bộ; không tạo timer hoặc listener tồn tại sau khi đóng.
export function commitOptionMenu(menu:HTMLDivElement|null,trigger:HTMLButtonElement|null){
 if(menu?.matches(':popover-open')){
  menu.dataset.committing='true';
  // Áp dụng transition:none trước khi đổi trạng thái popover để WebKit không vẽ lại dấu chọn trong fade-out.
  void getComputedStyle(menu).transitionProperty;
  menu.hidePopover();
 }
 trigger?.focus({preventScroll:true});
}
// Lần mở sau dùng lại hiệu ứng mở chung; trạng thái commit chỉ áp dụng lúc chọn.
export function prepareOptionMenu(menu:HTMLDivElement){delete menu.dataset.committing;}
