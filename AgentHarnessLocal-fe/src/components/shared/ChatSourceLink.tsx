// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: Dùng chung thao tác mở nguồn trong Chat ===
import { useState } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from '../../effects/useTranslation.effect';

import { Icon } from '../ui/Icon';

interface ChatSourceLinkProps {
  href?: string;
  children: ReactNode;
  numericCitationIcon?: boolean;
}

export function ChatSourceLink({ href, children, numericCitationIcon }: ChatSourceLinkProps) {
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
  const isWebLink = /^https?:\/\//i.test(href);
  const isCitation = numericCitationIcon && isWebLink &&
    typeof children === 'string' && /^\d+$/.test(children.trim());
  const label = isCitation ? `${t('Open citation')} ${children}: ${href}` : undefined;
  const content = isCitation ? <Icon name="link" /> : children;
  const citationClass = isCitation ? ' chat-citation-link' : '';

  if (!openSource || !isWebLink) {
    return <a href={href} target="_blank" rel="noopener noreferrer" className={isCitation ? 'chat-citation-link' : undefined}
      aria-label={label} data-tooltip={isCitation ? href : undefined}>{content}</a>;
  }
  return <>
    <button type="button" className={`agent-web-source-link${citationClass}`} aria-label={label}
      data-tooltip={isCitation ? href : undefined} onClick={() => void handleOpen()}>{content}</button>
    {error && <span className="ui-field-error" role="alert">{t(error)}</span>}
  </>;
}
