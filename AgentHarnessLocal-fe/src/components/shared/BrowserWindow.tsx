// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Trình duyệt tích hợp trong workspace, native nhận bounds qua effect ===
import { useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { BROWSER_DEFAULT_SIZE, BROWSER_MAX_SIZE, BROWSER_MIN_SIZE, BROWSER_PRESETS } from '../../config/browser.config';
import type { BrowserController, BrowserSize } from '../../config/browser.config';
import { useBrowserViewport } from '../../effects/useBrowserViewport.effect';
import { useBrowserSurface } from '../../effects/useBrowserSurface.effect';
import { useTranslation } from '../../effects/useTranslation.effect';
import { BrowserChrome } from './BrowserChrome';
import { Icon } from '../ui/Icon';
// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Desktop lấp đầy workspace, thiết bị chỉ đổi vùng web ===
interface BrowserWindowProps { active:boolean; browser:BrowserController; headingActions?:ReactNode; standalone?:boolean; }
interface SizeFieldProps { value: number; label: string; minimum: number; disabled?:boolean; onCommit: (value:number)=>void; }
function SizeField({value,label,minimum,disabled,onCommit}: SizeFieldProps) {
  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Áp dụng sau khi nhập xong, không chặn gõ từng chữ số ===
  function commit(event: React.FocusEvent<HTMLInputElement>) { const number=Number(event.currentTarget.value);if(Number.isFinite(number)&&number>=minimum&&number<=BROWSER_MAX_SIZE)onCommit(Math.round(number));else event.currentTarget.value=String(value); }
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Nhãn trợ năng giữ ý nghĩa hai chiều kích thước ===
  return <input key={value} className="browser-size-input" type="number" disabled={disabled} min={minimum} max={BROWSER_MAX_SIZE} defaultValue={value} onBlur={commit} onKeyDown={event=>{if(event.key==='Enter')event.currentTarget.blur();}} aria-label={label} data-tooltip={label} />;
}
export function BrowserWindow({active,browser,headingActions,standalone=false}:BrowserWindowProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Lưu kích thước thiết bị; không tạo khung nổi ===
  const t=useTranslation();
  const [requested,setRequested]=useState<BrowserSize>(BROWSER_DEFAULT_SIZE),[fit,setFit]=useState(true);
  const viewportRef=useRef<HTMLDivElement>(null);
  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Toolbar không bị thu nhỏ theo website ===
  const elsewhere=!standalone&&browser.state.detached;
  const device=!standalone&&!fit&&!elsewhere;
  const {canvasRef,size,display,scale}=useBrowserViewport(requested,!device,active);
  const dimensions=fit?size:requested;
  // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Đồng bộ vùng web độc lập với thanh công cụ phía trên ===
  useBrowserSurface({viewportRef,canvasRef,visible:active&&!elsewhere,width:size.width,height:size.height,zoom:scale,onViewport:browser.updateViewport});
  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Chọn desktop để trở lại chế độ lấp đầy workspace ===
  function resize(value:BrowserSize){setFit(false);setRequested(value);}
  function preset(option:typeof BROWSER_PRESETS[number]){setFit(option.id==='desktop');setRequested(option);}
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Tab/địa chỉ ở cỡ thường, nội dung chiếm phần còn lại ===
  return <section className={`browser-window${standalone?' is-standalone':' is-embedded'}${standalone&&browser.state.maximized?' is-maximized':''}`} aria-label={t('Browser preview')}>
    {!standalone&&<header className="browser-heading">
      <div className="browser-presets" role="group" aria-label={t('Device size')}>{BROWSER_PRESETS.map(option=><button className="ui-button" type="button" key={option.id} disabled={elsewhere} onClick={()=>preset(option)} aria-pressed={option.id==='desktop'?fit:!fit&&requested.width===option.width&&requested.height===option.height}>{t(option.label)}</button>)}</div>
      <div className="browser-dimensions" role="group" aria-label={t('Viewport size')}><SizeField value={dimensions.width} minimum={Math.min(dimensions.width,BROWSER_MIN_SIZE.width)} disabled={elsewhere} label={t('Viewport width')} onCommit={width=>resize({...dimensions,width})} /><span aria-hidden="true">×</span><SizeField value={dimensions.height} minimum={Math.min(dimensions.height,BROWSER_MIN_SIZE.height)} disabled={elsewhere} label={t('Viewport height')} onCommit={height=>resize({...dimensions,height})} /><span aria-hidden="true">px</span></div>
      {headingActions&&<div className="browser-heading-actions">{headingActions}</div>}
    </header>}
    <BrowserChrome browser={browser} standalone={standalone} />
    <div ref={canvasRef} className={`browser-canvas${device?' is-device':''}`}>
      <div className="browser-frame" style={{'--browser-width':`${display.width}px`,'--browser-height':`${display.height}px`} as CSSProperties}>
        <div ref={viewportRef} className="browser-viewport">
          {elsewhere&&<div className="browser-empty-state"><Icon name="window" /><p>{t('Browser is open in a separate window.')}</p><div className="browser-detached-actions"><button className="ui-button" type="button" onClick={browser.focus}>{t('Show window')}</button><button className="ui-button" type="button" onClick={browser.dock}>{t('Return to app')}</button></div></div>}
          {!elsewhere&&!browser.opened&&<div className="browser-empty-state"><Icon name="language" /><p>{t(browser.available?'Enter a URL to preview a website.':'Open the Linux app to browse websites.')}</p></div>}
        </div>
      </div>
    </div>
    {standalone&&<div className="browser-resize-handle" aria-hidden="true" />}
    {browser.state.error&&<p className="browser-error" role="alert">{t(browser.state.error)}</p>}
  </section>;
}
