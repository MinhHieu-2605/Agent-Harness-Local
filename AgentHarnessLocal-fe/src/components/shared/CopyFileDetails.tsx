import type { AgentActivity } from '../../config/chatApi.config';
import { useTranslation } from '../../effects/useTranslation.effect';

function copiedBytes(activity: AgentActivity): number | null {
  if (activity.status !== 'succeeded') return null;
  try {
    const data: unknown = JSON.parse(activity.output);
    if (data && typeof data === 'object' && 'bytesCopied' in data && typeof data.bytesCopied === 'number'
      && Number.isSafeInteger(data.bytesCopied) && data.bytesCopied >= 0) return data.bytesCopied;
  } catch { /* Historical activities may have no structured result. */ }
  return null;
}

export function CopyFileDetails({ activity }: { activity: AgentActivity }) {
  const t = useTranslation();
  const bytes = copiedBytes(activity);
  const { sourcePath, path } = activity.preview;
  if (!sourcePath || !path) return null;

  return <dl className="agent-copy-paths">
    <dt>{t('Source file')}</dt><dd><code>{sourcePath}</code></dd>
    <dt>{t('Destination file')}</dt><dd><code>{path}</code></dd>
    {bytes !== null && <><dt>{t('Bytes copied')}</dt><dd>{bytes}</dd></>}
  </dl>;
}
