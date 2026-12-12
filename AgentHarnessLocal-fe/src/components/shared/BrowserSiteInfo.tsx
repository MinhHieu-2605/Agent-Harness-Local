// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Thông tin kết nối chỉ đọc từ URL trang đã mở ===
import { useId } from 'react';
import type { CSSProperties } from 'react';
import { useTranslation } from '../../effects/useTranslation.effect';
import { Icon } from '../ui/Icon';
// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Không suy đoán quyền hoặc độ tin cậy website ===
interface BrowserSiteInfoProps { url: string; disabled: boolean; }
export function BrowserSiteInfo({url,disabled}:BrowserSiteInfoProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Popover dùng neo chuẩn của UI chung ===
  const t=useTranslation(),id=useId();
  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Chỉ báo giao thức truyền tải và origin ===
  const anchor=`--site-${id.replace(/[^a-zA-Z0-9-]/g,'')}`;
  const origin=url?new URL(url).origin:'';
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Tab trống dùng kính lúp; trang đã mở có nút thông tin ===
  return <><button className="ui-icon-button browser-site-info" type="button" disabled={disabled} popoverTarget={id} aria-label={t('Site information')} data-tooltip={t('Site information')} style={{anchorName:anchor} as CSSProperties}><Icon name={disabled?'search':'settings'} /></button>
    <div id={id} popover="auto" className="ui-action-menu browser-site-menu" style={{positionAnchor:anchor} as CSSProperties}><p>{origin}</p><p>{t(url.startsWith('https:')?'HTTPS connection':'HTTP connection is not encrypted')}</p></div></>;
}
