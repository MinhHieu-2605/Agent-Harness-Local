// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Khung đọc nhận dữ liệu từ core; token chỉ render text/span ===
import { useTranslation } from '../../effects/useTranslation.effect';
import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { CodeEditorMode, OpenCodeFile } from '../../config/folder.config';
import { getFileIcon } from '../../core/utils/getFileIcon.util';
import { highlightCode } from '../../core/utils/highlightCode.util';
import { getCodeDraft, hasCodeChanges } from '../../core/utils/fileViewer.util';
import { citedLine } from '../../core/utils/projectSource.util';
import { useCodeEditor } from '../../effects/useCodeEditor.effect';
import { ConfirmDiscardDialog } from '../ui/ConfirmDiscardDialog';
import { ImagePreview } from './ImagePreview';
import { Icon } from '../ui/Icon';
import {CodeTokenNode} from './CodeTokenNode';

// === [TẦNG 2 - ĐỊNH NGHĨA KIỂU & HẰNG SỐ]: Callback ghi file do core điều phối ===
interface CodeWindowProps { files: OpenCodeFile[]; activeId: string | null; onSelect: (id: string) => void; onClose: (id: string) => void; onReload: (id: string) => void; onEdit: (id: string, value: string) => void; mode?: CodeEditorMode; onMode: (mode: CodeEditorMode) => void; onSave: (id: string) => void; headingActions?: ReactNode; }
interface CodeFileTabProps { file: OpenCodeFile; active: boolean; onSelect: (id: string) => void; onClose: (id: string) => void; }
interface CodeDocumentProps { readOnly?: boolean; mode: CodeEditorMode; file: OpenCodeFile; active: boolean; onEdit?: CodeWindowProps["onEdit"]; onSave?: CodeWindowProps["onSave"]; }

export function CodeFileTab({ file, active, onSelect, onClose }: CodeFileTabProps) {
  const t = useTranslation();
  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Icon cùng registry với cây file ===
  const icon = getFileIcon(file.name);
  const iconClass = icon === 'file' ? '' : 'file-type-icon';
  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Đóng chỉ bỏ tab, không tác động file thật ===
  function handleSelect() { onSelect(file.id); }
  function handleClose() { onClose(file.id); }
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Tooltip có đường dẫn để phân biệt file trùng tên ===
  return <div className={`code-file-tab${active ? ' is-active' : ''}${hasCodeChanges(file) ? ' is-dirty' : ''}`}>
    <button type="button" className="code-file-tab-name" role="tab" aria-selected={active} onClick={handleSelect} data-tooltip={file.path}><Icon name={icon} className={iconClass} /><span>{file.name}</span></button>
    <button className="ui-icon-button" type="button" onClick={handleClose} disabled={file.saving} aria-label={`${t('Close')} ${file.name}`} data-tooltip={`${t('Close')} ${file.path}`}><Icon name="close" /></button>
  </div>;
}
export const CodeDocument = memo(function CodeDocument({ file, active, mode, onEdit, onSave, readOnly = false }: CodeDocumentProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Ngôn ngữ giao diện dùng chung ===
  const t = useTranslation();
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Mỗi file giữ viewport riêng ===
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const highlightRef = useRef<HTMLElement>(null);
  const gutterRef = useRef<HTMLPreElement>(null);
  const viewRef = useRef<HTMLDivElement>(null);
  const citationRef = useRef<HTMLSpanElement>(null);
  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: View hiển thị cả bản nháp chưa lưu ===
  const draft = getCodeDraft(file);
  const showImage = Boolean(file.image && (file.image.mime !== 'image/svg+xml' || mode === 'view'));
  const imageSource = useMemo(() => file.image?.mime === 'image/svg+xml' ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new TextDecoder().decode(new TextEncoder().encode(draft)))}` : file.image?.dataUrl ?? '', [draft, file.image]);
  const tokens = useMemo(() => showImage ? [] : highlightCode(draft, file.language), [draft, file.language, showImage]);
  const lineNumbers = useMemo(() => Array.from({ length: draft.split('\n').length }, (_, index) => index + 1).join('\n'), [draft]);
  const evidenceLine = useMemo(() => file.citation ? citedLine(draft, file.citation) : null, [draft, file.citation]);
  // === [TẦNG 6 - VÒNG ĐỜI & CHẠY NGẦM]: Đồng bộ cuộn, Tab và phím lưu có cleanup ===
  useCodeEditor({ editorRef, highlightRef, gutterRef, viewRef, ready: file.status === 'ready' && !showImage, active, mode, onChange: (value) => onEdit?.(file.id, value), onSave: () => onSave?.(file.id) });
  useLayoutEffect(() => {
    const view = viewRef.current;
    const highlight = citationRef.current;
    if (!active || mode !== 'view' || !evidenceLine || !view || !highlight) return;
    const source = highlight.offsetParent;
    if (source instanceof HTMLElement) {
      view.scrollTop = source.offsetTop + highlight.offsetTop - (view.clientHeight - highlight.offsetHeight) / 2;
    }
  }, [active, evidenceLine, file.requestId, mode]);
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: React escape code; hai chế độ giữ DOM riêng ===
  if (file.status === 'loading') return <div hidden={!active} className="code-view-message" role="status">{t("Loading file…")}</div>;
  if (file.status === 'error') return <div hidden={!active} className="code-view-message" role="alert">{file.error ? t(file.error) : null}</div>;
  if (showImage) return <>{active && file.saveError && <p className="code-save-error" role="alert">{t(file.saveError)}</p>}<ImagePreview name={file.name} src={imageSource} active={active} /></>;
  return <>
    {active && file.saveError && <p className="code-save-error" role="alert">{t(file.saveError)}</p>}
    {active && file.citation && !evidenceLine && <p className="code-citation-status" role="status">{t('The cited line has changed. Run project analysis again to verify the source.')}</p>}
    <div ref={viewRef} className="code-document" hidden={!active || mode !== 'view'} role="region" aria-label={`${t('Code')}: ${file.path}`} tabIndex={0}>
      <pre className="code-line-numbers" aria-hidden="true">{lineNumbers}</pre>
      <pre className={`code-source${evidenceLine ? ' code-source--cited' : ''}`}>
        {evidenceLine && <span ref={citationRef} className="code-citation-highlight" aria-hidden="true" style={{ top: `calc(var(--space-control-inline) + ${evidenceLine - 1} * var(--line-height-code))` }} />}
        <code>{tokens.map((token, index) => <CodeTokenNode key={index} token={token} />)}</code>
      </pre>
    </div>
    {!readOnly && <div className="code-edit-document" hidden={!active || mode !== 'edit'}>
      <pre ref={gutterRef} className="code-line-numbers" aria-hidden="true">{lineNumbers}</pre>
      <div className="code-edit-surface">
        <pre className="code-source code-edit-highlight" aria-hidden="true"><code ref={highlightRef}>{tokens.map((token, index) => <CodeTokenNode key={index} token={token} />)}{'\n'}</code></pre>
      <textarea ref={editorRef} aria-label={`${t('Edit')} ${file.name}`} value={draft} onChange={(event) => onEdit?.(file.id, event.target.value)} spellCheck={false} autoCapitalize="off" autoCorrect="off" wrap="off" />
      </div>
    </div>}
  </>;
});

export function CodeModeSwitch({ mode, onMode }: { mode: CodeEditorMode; onMode: (mode: CodeEditorMode) => void }) {
  const t = useTranslation();
  return <div className="code-mode-switch" role="group" aria-label={t("Code mode")}>{(['view', 'edit'] as const).map((option) => <button key={option} className="ui-button" type="button" aria-pressed={mode === option} onClick={() => onMode(option)}>{option === 'view' ? t("View") : t("Edit")}</button>)}</div>;
}

export function CodeWindow({ files, activeId, onSelect, onClose, onReload, onEdit, onMode, onSave, mode = 'view', headingActions }: CodeWindowProps) {
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Ngôn ngữ giao diện dùng chung ===
  const t = useTranslation();
  // === [TẦNG 4 - TRÍ NHỚ TRANG & THAM CHIẾU DOM]: Bỏ bản nháp phải xác nhận rõ ràng ===
  const [pending, setPending] = useState<{ id: string; kind: 'close' | 'reload' } | null>(null);
  // === [TẦNG 5 - DỮ LIỆU TÍNH TOÁN TỰ ĐỘNG]: Toolbar thuộc file đang chọn ===
  const activeFile = files.find((file) => file.id === activeId);
  const pendingFile = files.find((file) => file.id === pending?.id);
  const ready = activeFile?.status === 'ready';
  // === [TẦNG 8 - TƯƠNG TÁC GIAO DIỆN & HIỆU ỨNG]: Đổi View/Edit giữ bản nháp ===
  function requestAction(id: string, kind: 'close' | 'reload') {
    const file = files.find((item) => item.id === id);
    if (!file || file.saving) return;
    if (hasCodeChanges(file)) { setPending({ id, kind }); return; }
    if (kind === 'close') onClose(id); else onReload(id);
  }
  function discard() { if (pending) { if (pending.kind === 'close') onClose(pending.id); else onReload(pending.id); } setPending(null); }
  // === [TẦNG 10 - HIỂN THỊ GIAO DIỆN (JSX)]: Không có metadata lặp ở chân khung ===
  return <section className="code-window" aria-label={t("Code viewer")}>
    <header className="code-window-heading">
      {activeFile?.citation ? <span className="code-citation-location">{activeFile.path}:{activeFile.citation.line}</span> : <CodeModeSwitch mode={mode} onMode={onMode} />}
      {activeFile && <>{!activeFile.citation && <button className="ui-icon-button" type="button" onClick={() => onSave(activeFile.id)} aria-label={t("Save file")} data-tooltip={activeFile.canSave ? t("Save file (Ctrl+S)") : t("Open this file in the Linux app to save changes.")} disabled={!ready || !activeFile.canSave || !hasCodeChanges(activeFile) || activeFile.saving} aria-busy={activeFile.saving}><Icon name="save" /></button>}<button className="ui-icon-button" type="button" onClick={() => requestAction(activeFile.id, 'reload')} aria-label={t("Reload file")} data-tooltip={t("Reload file")} disabled={activeFile.status === 'loading' || activeFile.saving}><Icon name="refresh" /></button></>}{headingActions}
    </header>
    {files.length > 0 && <div className="code-file-tabs" role="tablist" aria-label={t("Open code files")}>{files.map((file) => <CodeFileTab key={file.id} file={file} active={activeId === file.id} onSelect={onSelect} onClose={(id) => requestAction(id, 'close')} />)}</div>}
    {!files.length && <div className="code-empty-state" role="status"><Icon name="file-code" /><p>{t("Open a file from File or the folder tree.")}</p></div>}
    {files.map((file) => <CodeDocument key={file.id} file={file} active={activeId === file.id} mode={file.citation ? 'view' : mode} readOnly={!!file.citation} onEdit={onEdit} onSave={onSave} />)}
    {pendingFile && <ConfirmDiscardDialog name={pendingFile.name} onConfirm={discard} onClose={() => setPending(null)} />}
  </section>;
}
