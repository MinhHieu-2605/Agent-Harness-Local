// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Tab nhận trạng thái và thao tác từ controller ===
import type { BrowserController } from '../../config/browser.config';
import { useBrowserTabs } from '../../effects/useBrowserTabs.effect';
import { useTranslation } from '../../effects/useTranslation.effect';
import { BrowserFavicon } from './BrowserFavicon';
import { Icon } from '../ui/Icon';
// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Không gọi native trong component ===
interface BrowserTabsProps { browser: BrowserController; disabled: boolean; }
export function BrowserTabs({browser,disabled}:BrowserTabsProps) {
  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Nhãn trang trống được dịch theo ứng dụng ===
  const t=useTranslation();
  const tabsRef=useBrowserTabs(browser.state.activeTabId);
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Tab có nút chọn và đóng độc lập, không lồng button ===
  return <><div ref={tabsRef} className="browser-tabs" role="tablist" aria-label={t('Browser tabs')}>
    {browser.state.tabs.map(tab=><div className="browser-tab" key={tab.id} data-active={tab.id===browser.state.activeTabId}>
      <button className="browser-tab-select" type="button" role="tab" aria-selected={tab.id===browser.state.activeTabId} disabled={disabled} onClick={()=>browser.selectTab(tab.id)}><BrowserFavicon favicon={tab.favicon} /><span>{tab.title||tab.url||t('New tab')}</span></button>
      <button className="browser-tab-close ui-icon-button" type="button" disabled={disabled} onClick={()=>browser.closeTab(tab.id)} aria-label={t('Close tab')} data-tooltip={t('Close tab')}><Icon name="close" /></button>
    </div>)}
  </div><button className="browser-new-tab ui-icon-button" type="button" disabled={disabled||!browser.available} onClick={browser.newTab} aria-label={t('New tab')} data-tooltip={t('New tab')}><Icon name="plus" /></button></>;
}
