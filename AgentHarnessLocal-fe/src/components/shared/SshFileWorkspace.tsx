// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Dùng lại bộ xem mã nguồn và tab tệp ===
import type { CodeEditorMode, OpenCodeFile } from '../../config/folder.config';
import { useTranslation } from '../../effects/useTranslation.effect';
import { hasCodeChanges } from '../../core/utils/fileViewer.util';
import { Icon } from '../ui/Icon';
import { CodeDocument, CodeFileTab, CodeModeSwitch } from './CodeWindow';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Chia sẻ giao diện xem và sửa của màn Mã nguồn ===
interface SshFileWorkspaceProps {
  files: OpenCodeFile[];
  activeId: string | null;
  canRead: boolean;
  canSave?: boolean;
  modes?: Record<string, CodeEditorMode>;
  setMode?: (mode: CodeEditorMode) => void;
  edit?: (id: string, value: string) => void;
  save?: (id: string) => void;
  error: string | null;
  reload: (id: string) => void;
}

export function SshFileWorkspace({ files, activeId, canRead, canSave, modes, setMode, edit, save, error, reload }: SshFileWorkspaceProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Nhãn giao diện lấy theo ngôn ngữ máy ===
  const t = useTranslation();

  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Giữ DOM của các tab đã mở ===
  const active = files.find(file => file.id === activeId);
  const mode = active ? modes?.[active.id] ?? 'view' : 'view';

  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Tải lại đúng tệp đang xem ===
  function saveActive() { if (active) save?.(active.id); }
  function refresh() { if (active) reload(active.id); }

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Xem và sửa trong cùng vùng nội dung ===
  return <>
    {error && <p className="terminal-error" role="alert">{t(error)}</p>}
    <section className="ssh-file-view" hidden={!active} aria-label={t('Code viewer')}>
      {active && <header className="code-window-heading ssh-file-heading">
        {setMode && active.status === 'ready' && <CodeModeSwitch mode={mode} onMode={setMode} />}
        <span className="ssh-file-path" data-tooltip={active.path}>{active.path}</span>
        {save && <button className="ui-icon-button" type="button" onClick={saveActive}
          disabled={!canSave || active.status !== 'ready' || active.saving || !hasCodeChanges(active)}
          aria-busy={active.saving} aria-label={t('Save file')} data-tooltip={t('Save file')}><Icon name="save" /></button>}
        <button className="ui-icon-button" type="button" onClick={refresh}
          disabled={!canRead || active.saving || active.status === 'loading'} aria-label={t('Reload file')}
          data-tooltip={t('Reload file')}><Icon name="refresh" /></button>
      </header>}
      {active?.status === 'ready' && active.error && <p className="terminal-error" role="alert">{t(active.error)}</p>}
      {files.map(file => <CodeDocument key={file.id} file={file} active={file.id === activeId} mode={modes?.[file.id] ?? 'view'} readOnly={!edit} onEdit={edit} onSave={save} />)}
    </section>
  </>;
}

interface SshFileTabsProps {
  files: OpenCodeFile[];
  activeId: string | null;
  select: (id: string) => void;
  close: (id: string) => void;
}

export function SshFileTabs({ files, activeId, select, close }: SshFileTabsProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Nhãn theo ngôn ngữ giao diện ===
  const t = useTranslation();

  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Một hàng tệp riêng dưới dải Terminal ===
  if (!files.length) return null;
  return <div className="code-file-tabs ssh-file-tabs" role="tablist" aria-label={t('Open code files')}>
    {files.map(file => <CodeFileTab key={file.id} file={file} active={file.id === activeId} onSelect={select} onClose={close} />)}
  </div>;
}
