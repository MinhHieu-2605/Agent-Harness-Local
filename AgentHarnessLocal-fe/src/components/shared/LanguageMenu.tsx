// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Dùng lớp popover và bàn phím chung của ứng dụng ===
import { useId, useRef, useState } from 'react';
import type { CSSProperties, SyntheticEvent } from 'react';
import { LANGUAGE_OPTIONS } from '../../config/appearance.config';
import type { UiLanguage } from '../../config/appearance.config';
import { useActionMenuKeyboard } from '../../effects/useActionMenuKeyboard.effect';
import { useTranslation } from '../../effects/useTranslation.effect';
import { Icon } from '../ui/Icon';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Trang điều phối giá trị; menu không tự lưu dữ liệu ===
interface LanguageMenuProps { id: string; value: UiLanguage; disabled?: boolean; onChange: (language: UiLanguage) => void; }
export function LanguageMenu({id,value,disabled=false,onChange}: LanguageMenuProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Giữ trạng thái đóng/mở và tham chiếu bàn phím ===
  const t=useTranslation();
  const menuId=useId();
  const [open,setOpen]=useState(false);
  const menuRef=useRef<HTMLDivElement>(null);
  const triggerRef=useRef<HTMLButtonElement>(null);
  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Neo menu vào nút chọn, tên ngôn ngữ dùng tên gốc ===
  const anchor=`--language-${menuId.replace(/[^a-zA-Z0-9-]/g,'')}`;
  const current=LANGUAGE_OPTIONS.find(option=>option.value===value) ?? LANGUAGE_OPTIONS[0];
  // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Dùng lại focus, mũi tên và Escape có cleanup ===
  useActionMenuKeyboard(menuRef,triggerRef,open);
  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Chọn xong đóng menu và trả focus về nút ===
  function choose(language: UiLanguage) { menuRef.current?.hidePopover();onChange(language);triggerRef.current?.focus(); }
  function toggle(event: SyntheticEvent<HTMLDivElement>) { setOpen(event.currentTarget.matches(':popover-open')); }
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Hai lựa chọn, đánh dấu rõ ngôn ngữ hiện tại ===
  return <>
    <button id={id} ref={triggerRef} className="ui-input language-menu-trigger" type="button" disabled={disabled} popoverTarget={menuId} aria-label={t('Interface language')} aria-haspopup="menu" aria-expanded={open} aria-controls={menuId} style={{anchorName:anchor} as CSSProperties}><Icon name="language" /><span>{current.label}</span><Icon name="chevron" /></button>
    <div ref={menuRef} id={menuId} className="ui-action-menu language-menu" role="menu" aria-label={t('Language')} popover="auto" onToggle={toggle} style={{positionAnchor:anchor} as CSSProperties}>
      {LANGUAGE_OPTIONS.map(option=><button key={option.value} type="button" className="ui-menu-item language-menu-option" role="menuitemradio" aria-checked={value===option.value} data-language={option.value} onClick={()=>choose(option.value)}><span>{option.label}</span><span className="language-code" aria-hidden="true">{option.value.toUpperCase()}</span>{value===option.value && <Icon name="check" />}</button>)}
    </div>
  </>;
}
