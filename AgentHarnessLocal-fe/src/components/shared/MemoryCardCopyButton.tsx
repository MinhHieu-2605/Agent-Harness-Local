import {useEffect, useState} from 'react';
import {writeClipboard} from '../../api/clipboard.api';
import {useTranslation} from '../../effects/useTranslation.effect';
import {Icon} from '../ui/Icon';

export function MemoryCardCopyButton({source}: {source: string}) {
  const t = useTranslation();
  const [result, setResult] = useState<{source: string; copied: boolean}>();
  const current = result?.source === source ? result : undefined;
  const label = t(current?.copied ? 'Copied' : 'Copy memory card');

  useEffect(() => {
    if (!result?.copied) return;
    const reset = window.setTimeout(() => setResult(undefined), 1000);
    return () => window.clearTimeout(reset);
  }, [result]);

  async function copy() {
    try {
      await writeClipboard(source);
      setResult({source, copied: true});
    } catch {
      setResult({source, copied: false});
    }
  }

  const feedback = current && t(current.copied ? 'Copied' : 'Could not copy the memory card.');
  return <>
    <button type="button" className="ui-button memory-card-copy" aria-label={label}
      data-tooltip={feedback || label} onClick={copy}>
      <Icon name={current?.copied ? 'check' : 'copy'} />
      <span>{t(current?.copied ? 'Copied' : 'Copy')}</span>
    </button>
    <span className="memory-card-copy-status" role="status">{feedback}</span>
  </>;
}
