import { useRef, useState } from 'react';
import { writeClipboard } from '../../api/clipboard.api';
import type { WebLogText } from '../../config/chatApi.config';
import type { IconName } from '../../config/navigation.config';
import { useTranslation } from '../../effects/useTranslation.effect';
import { Icon } from '../ui/Icon';

const LOG_PART_LENGTH = 16 * 1024;

function boundary(text: string, offset: number) {
  // A low surrogate at the boundary belongs to the previous code unit.
  const unit = text.charCodeAt(offset);
  return unit >= 0xdc00 && unit <= 0xdfff ? offset - 1 : offset;
}

export function WebLogBlock({ label, icon, data }: { label: string; icon: IconName; data: WebLogText }) {
  const t = useTranslation();
  const [part, setPart] = useState(0);
  const [copyStatus, setCopyStatus] = useState<'copied' | 'error'>();
  const viewport = useRef<HTMLPreElement>(null);
  const partCount = Math.max(1, Math.ceil(data.text.length / LOG_PART_LENGTH));
  const copyLabel = t(copyStatus === 'copied' ? 'Copied' : 'Copy full log');
  const current = Math.min(part, partCount - 1);
  const start = boundary(data.text, current * LOG_PART_LENGTH);
  const end = boundary(data.text, (current + 1) * LOG_PART_LENGTH);

  function changePart(next: number) {
    setPart(next);
    if (viewport.current) viewport.current.scrollTop = 0;
  }

  async function copyFullLog() {
    try {
      await writeClipboard(data.text);
      setCopyStatus('copied');
    } catch {
      setCopyStatus('error');
    }
  }

  return <section className="agent-web-log-block" aria-label={label}>
    <div className="agent-web-log-heading">
      <Icon name={icon} />
      <strong>{label}</strong>
      {partCount > 1 && <div className="agent-web-log-controls">
        <button type="button" className="ui-icon-button agent-web-log-prev"
          aria-label={t('Previous log part')} data-tooltip={t('Previous log part')}
          disabled={current === 0} onClick={() => changePart(current - 1)}><Icon name="chevron" /></button>
        <span aria-live="polite">{current + 1} / {partCount}</span>
        <button type="button" className="ui-icon-button" aria-label={t('Next log part')} data-tooltip={t('Next log part')}
          disabled={current + 1 === partCount} onClick={() => changePart(current + 1)}><Icon name="chevron" /></button>
        <button type="button" className="ui-icon-button" aria-label={copyLabel} data-tooltip={copyLabel}
          onClick={() => void copyFullLog()}><Icon name={copyStatus === 'copied' ? 'check' : 'copy'} /></button>
      </div>}
    </div>
    {copyStatus === 'error' && <p className="ui-field-error" role="alert">{t('Could not copy the log.')}</p>}
    <pre ref={viewport} className="agent-activity-source agent-web-excerpt" tabIndex={0}><code>{data.text.slice(start, end)}</code></pre>
  </section>;
}
