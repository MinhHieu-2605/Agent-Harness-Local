import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { useTranslation } from '../../effects/useTranslation.effect';
import { Icon } from '../ui/Icon';

interface Props {
  count: number;
  active: boolean;
  pendingId?: string;
  children: ReactNode;
}

export function AgentActivityGroup({ count, active, pendingId, children }: Props) {
  const t = useTranslation();
  const details = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    if (active && pendingId && details.current) details.current.open = true;
  }, [active, pendingId]);

  return <details ref={details} className="agent-activity-group" open={active}>
    <summary>
      <Icon name="terminal" />
      <span>{t('Tool activity')}</span>
      <span className="agent-activity-group-count">{count}</span>
      <Icon name="chevron" className="agent-activity-chevron" />
    </summary>
    <div className="agent-activity-group-list">{children}</div>
  </details>;
}
