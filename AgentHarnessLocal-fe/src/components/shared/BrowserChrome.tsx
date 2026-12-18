// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Thanh tab và địa chỉ luôn giữ cỡ UI, độc lập viewport website ===
import type { FormEvent } from 'react';
import type { BrowserController } from '../../config/browser.config';
import { useTranslation } from '../../effects/useTranslation.effect';
import { BrowserTabs } from './BrowserTabs';
import { BrowserSiteInfo } from './BrowserSiteInfo';
import { BrowserBookmarks } from './BrowserBookmarks';
import { WindowControls } from './WindowControls';
import { Icon } from '../ui/Icon';
// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Chỉ nhận controller qua props ===
interface BrowserChromeProps { browser:BrowserController; standalone:boolean; }
export function BrowserChrome({browser,standalone}:BrowserChromeProps) {
  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Cửa sổ app nhường quyền điều khiển khi trang đã tách ===
  const t=useTranslation();
  const elsewhere=!standalone&&browser.state.detached;
  const returning=standalone||elsewhere;
  const windowLabel=t(returning?'Return to app':'Open in separate window');
  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Backend xử lý nút đóng theo nơi mở cửa sổ ===
  function submit(event:FormEvent<HTMLFormElement>){event.preventDefault();browser.navigate();}
  function closePage(){if(browser.state.canDock)browser.closeWindow();else browser.close();}
  function minimize(){browser.windowAction('minimize');}
  function maximize(){browser.windowAction('maximize');}
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Chrome gắn trực tiếp phía trên nội dung web ===
  return <div className="browser-frame-chrome">
          <div className="browser-toolbar" aria-label={t('Browser tabs')}>
          <BrowserTabs browser={browser} disabled={elsewhere} />
          {standalone&&<WindowControls isMaximized={browser.state.maximized} onMinimize={minimize} onToggleMaximize={maximize} onClose={closePage} />}
          </div>
          <div className="browser-navigation">
          <form className="browser-addressbar" onSubmit={submit}>
            <button className="ui-icon-button browser-back" type="button" disabled={elsewhere||!browser.opened||!browser.state.canGoBack} onClick={()=>browser.action('back')} aria-label={t('Go back')} data-tooltip={t('Go back')}><Icon name="arrow" /></button><button className="ui-icon-button" type="button" disabled={elsewhere||!browser.opened||!browser.state.canGoForward} onClick={()=>browser.action('forward')} aria-label={t('Go forward')} data-tooltip={t('Go forward')}><Icon name="arrow" /></button><button className={browser.state.loading ? "ui-icon-button ui-text-warning" : "ui-icon-button"} type="button" disabled={elsewhere||!browser.opened} onClick={()=>browser.action(browser.state.loading?'stop':'reload')} aria-label={t(browser.state.loading?'Stop loading':'Reload page')} data-tooltip={t(browser.state.loading?'Stop loading':'Reload page')}><Icon name={browser.state.loading?'close':'refresh'} /></button>
            <div className="browser-url-field"><BrowserSiteInfo url={browser.state.url} disabled={elsewhere||!browser.opened} /><input type="text" inputMode="url" autoComplete="off" aria-label={t('Website URL')} placeholder={t('Search or enter URL')} value={browser.address} onChange={event=>browser.editAddress(event.target.value)} spellCheck={false} autoCorrect="off" autoCapitalize="off" disabled={elsewhere||!browser.available} /><button className="ui-icon-button browser-bookmark-toggle" type="button" disabled={elsewhere||!browser.opened||browser.state.loading} onClick={()=>browser.toggleBookmark()} aria-pressed={browser.state.bookmarks.some(item=>item.url===browser.state.url)} aria-label={t(browser.state.bookmarks.some(item=>item.url===browser.state.url)?'Remove bookmark':'Bookmark this page')} data-tooltip={t(browser.state.bookmarks.some(item=>item.url===browser.state.url)?'Remove bookmark':'Bookmark this page')}><Icon name="star" /></button><button className="ui-icon-button" type="submit" disabled={elsewhere||!browser.available||!browser.viewportReady||!browser.address.trim()} aria-label={t('Open website')} data-tooltip={t('Open website')}><Icon name="chevron" /></button></div>
          </form>
          <BrowserBookmarks browser={browser} disabled={elsewhere} />
          <button className={`ui-icon-button ${returning?'browser-dock':'browser-detach'}`} type="button" onClick={()=>returning?browser.dock():browser.detach()} disabled={returning?!browser.state.canDock:!browser.available} aria-label={windowLabel} data-tooltip={windowLabel}><Icon name={returning?'window-restore':'open-window'} /></button>
          </div>
          {browser.state.loading && <progress className="browser-loading" max={1} value={browser.state.progress} aria-label={t('Loading website')} />}
        </div>;
}
