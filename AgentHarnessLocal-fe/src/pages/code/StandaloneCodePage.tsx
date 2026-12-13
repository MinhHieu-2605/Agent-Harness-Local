// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Dùng lại khung Mã nguồn, không khởi tạo cây dự án ===
import { useStandaloneCode } from '../../core/hooks/useStandaloneCode.hook';
import { useDesktopWindowControls } from '../../effects/useDesktopWindowControls.effect';
import { WindowControls } from '../../components/shared/WindowControls';
import { useTranslation } from '../../effects/useTranslation.effect';
import { CodeWindow } from '../../components/shared/CodeWindow';
import { Icon } from '../../components/ui/Icon';
import { TooltipLayer } from '../../components/ui/TooltipLayer';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Một khung Code dùng state từ cửa sổ chính ===
// === [TẦNG 9 - HÀM TIỆN ÍCH THUẦN TÚY]: Giữ logic dữ liệu trong core ===
export function StandaloneCodePage() {
  // === [TẦNG 3 - BỐI CẢNH HỆ THỐNG & STORE]: Theo dõi tab và nội dung từ workspace chính ===
  const code = useStandaloneCode();

  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Nhãn theo tùy chọn giao diện ===
  const t = useTranslation();
  const controls = useDesktopWindowControls('code-window');

  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Snapshot null khi cửa sổ mới kết nối ===
  const ready = Boolean(code.snapshot);

  // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Hook xử lý đăng ký và dọn listener ===
  // === [TẦNG 7 - LUỒNG NGHIỆP VỤ CHÍNH]: Mọi thao tác lưu chạy trong cửa sổ chính ===
  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Ghép cửa sổ sau các thao tác đã gửi ===
  function dock() { code.send({ kind: 'dock' }); }

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Toàn bộ vùng hiển thị dành cho khung Code ===
  return <div className="standalone-code-root">
    <header className="topbar standalone-code-titlebar">
      <span>{t('Code')} — Apex Local</span>
      {controls.available && <WindowControls {...controls} />}
    </header>
    {controls.error && <p className="terminal-error" role="alert">{t(controls.error)}</p>}
    {code.error && <p className="code-view-message" role="alert">{t(code.error)}</p>}
    {!ready && !code.error && <p className="code-view-message" role="status">{t('Loading Code…')}</p>}
    {code.snapshot && <CodeWindow files={code.files} activeId={code.snapshot.activeId} mode={code.snapshot.mode}
      onSelect={id => code.send({ kind: 'select', id })} onClose={id => code.send({ kind: 'close', id })}
      onReload={id => code.send({ kind: 'reload', id })} onEdit={code.edit}
      onSave={id => code.send({ kind: 'save', id })} onMode={mode => code.send({ kind: 'mode', mode })}
      headingActions={<button className="ui-icon-button" type="button" onClick={dock}
        aria-label={t('Return Code to app')} data-tooltip={t('Return Code to app')}><Icon name="window-restore" /></button>} />}
    {!controls.isMaximized && <div className="code-native-resize-handle" aria-hidden="true" />}
    <TooltipLayer />
  </div>;
}
