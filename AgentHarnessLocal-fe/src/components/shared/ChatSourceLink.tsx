// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Dùng chung thao tác mở nguồn trong Chat ===
import { useState } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from '../../effects/useTranslation.effect';

interface ChatSourceLinkProps {
  href?: string;
  children: ReactNode;
}

export function ChatSourceLink({ href, children }: ChatSourceLinkProps) {
  const t = useTranslation();
  const [error, setError] = useState('');
  const openSource = typeof window === 'undefined' ? undefined : window.desktop?.openBrowserSource;

  async function handleOpen() {
    if (!href || !openSource) return;
    setError('');
    try {
      await openSource(href);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  }

  if (!href || !/^(https?:\/\/|mailto:)/i.test(href)) return <span>{children}</span>;
  if (!openSource || !/^https?:\/\//i.test(href)) {
    return <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>;
  }
  return <>
    <button type="button" className="agent-web-source-link" onClick={() => void handleOpen()}>{children}</button>
    {error && <span className="ui-field-error" role="alert">{t(error)}</span>}
  </>;
}
