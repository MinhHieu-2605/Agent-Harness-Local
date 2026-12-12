// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Danh sách dấu trang nhận dữ liệu và thao tác qua props ===
import { useId, useRef } from 'react';
import type { CSSProperties } from 'react';
import type { BrowserController } from '../../config/browser.config';
import { useTranslation } from '../../effects/useTranslation.effect';
import { Icon } from '../ui/Icon';
// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Native controller chịu trách nhiệm lưu trên máy ===
interface BrowserBookmarksProps { browser: BrowserController; disabled: boolean; }
export function BrowserBookmarks({browser,disabled}:BrowserBookmarksProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Giữ menu và nút để đóng/trả focus khi chọn ===
  const t=useTranslation(),id=useId(),menu=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null);
  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Tên anchor độc lập cho từng cửa sổ ===
  const anchor=`--bookmarks-${id.replace(/[^a-zA-Z0-9-]/g,'')}`;
  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Đóng menu trước khi mở website ===
  function open(url:string){menu.current?.hidePopover();trigger.current?.focus();browser.navigate(url);}
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Có trạng thái trống và xóa riêng từng dấu trang ===
  return <><button ref={trigger} type="button" className="ui-icon-button browser-bookmarks-trigger" disabled={disabled} popoverTarget={id} aria-label={t('Bookmarks')} data-tooltip={t('Bookmarks')} style={{anchorName:anchor} as CSSProperties}><Icon name="bookmark" /></button>
    <div ref={menu} id={id} className="ui-action-menu browser-bookmarks-list" popover="auto" aria-label={t('Bookmarks')} style={{positionAnchor:anchor} as CSSProperties}>
      {!browser.state.bookmarks.length&&<p className="browser-bookmarks-empty">{t('No bookmarks yet.')}</p>}
      {browser.state.bookmarks.map(item=><div key={item.url} className="browser-bookmark-row"><button className="ui-menu-item" type="button" onClick={()=>open(item.url)}>{item.title||item.url}</button><button className="ui-icon-button" type="button" onClick={()=>browser.toggleBookmark(item.url)} aria-label={t('Remove bookmark')} data-tooltip={t('Remove bookmark')}><Icon name="trash" /></button></div>)}
    </div></>;
}
