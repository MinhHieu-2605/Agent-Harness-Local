import { ChatActivityDetails } from './ChatActivityDetails';
import { useMemo } from 'react';
import { Icon } from '../ui/Icon';
import type { WebCardState } from '../../core/utils/webProgress.util';
import { citationLinks, webAddress } from '../../core/utils/webProgress.util';
import { useTranslation } from '../../effects/useTranslation.effect';

interface Props extends WebCardState {
  streaming: boolean;
  paused: boolean;
  content: string;
}

export function WebProgressCard({ goal, steps, streaming, paused, content }: Props) {
  const t = useTranslation();
  const answer = streaming || paused ? '' : content;
  const links = useMemo(() => citationLinks(answer), [answer]);
  const latest = steps.at(-1);
  if (!latest) return null;
  const search = [...steps].reverse().find(step => step.preview.name === 'web_search');
  const planning = latest.preview.name === 'read_tool_catalog';
  if (planning && !streaming && !paused) return null;
  const reading = latest.preview.name === 'web_fetch';
  const running = latest.status === 'running';
  const failed = latest.status === 'error' || latest.status === 'blocked';
  const reads = new Map(steps.filter(a => a.preview.name === 'web_fetch' && a.status === 'succeeded' && a.preview.webSource)
    .map(a => [webAddress(a.preview.webSource?.url), a.preview.webSource]));
  const matching = links.size > 0 && [...links].every(link => reads.has(link));
  const citedSource = matching ? reads.get([...links][0]) : undefined;
  const source = citedSource ?? (latest.status === 'succeeded' ? latest.preview.webSource
    : reading && search?.preview.webSource?.url === latest.preview.query ? search?.preview.webSource : undefined);
  const url = webAddress(source?.url);
  const read = !!url && reading && latest.status === 'succeeded';
  const cited = read && !!citedSource;
  const stage = planning ? 'planning' : failed ? 'failed' : running ? (reading ? 'reading' : 'searching')
    : cited ? 'cited' : read ? 'read' : url ? 'found' : latest.status === 'cancelled' ? 'paused' : 'empty';
  const nextStep = streaming || paused
    ? stage === 'planning' || stage === 'searching' ? 'search'
      : stage === 'found' || stage === 'reading' ? 'read'
      : stage === 'read' ? 'cite' : undefined
    : undefined;
  const log = {
    status: paused && !failed ? 'paused' : stage,
    goal: goal || undefined,
    query: search?.preview.query,
    steps: {
      search: search?.status,
      read: reading ? latest.status : undefined,
      cite: cited ? 'succeeded' : read && !streaming && !paused ? 'unverified' : undefined,
    },
    source: url ? { title: source?.title || undefined, url } : undefined,
    nextStep,
    error: failed ? latest.error : undefined,
  };
  return <ChatActivityDetails className="web-progress" data-web-stage={stage} aria-label={t('Web research')}>
    <summary><Icon name="chevron"/><Icon name="language"/>{t('Web research')}</summary>
    <pre className="agent-activity-source web-progress-json" tabIndex={0}><code>{JSON.stringify(log, null, 2)}</code></pre>
  </ChatActivityDetails>;
}
