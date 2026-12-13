import { AGENT_STATUS_PRESENTATION, AGENT_TOOL_PRESENTATION } from '../../config/agentActivity.config';
import type { CodeModeStep } from '../../config/chatApi.config';
import { useTranslation } from '../../effects/useTranslation.effect';
import { Icon } from '../ui/Icon';

const STEP_STATUS = {
  succeeded: AGENT_STATUS_PRESENTATION.succeeded,
  error: AGENT_STATUS_PRESENTATION.error,
  staged: { label: 'Staged', icon: 'edit' },
} as const;

const COUNT_LABELS = {
  list_files: ['{count} entry', '{count} entries'],
  search_files: ['{count} match', '{count} matches'],
  read_file: ['{count} line returned', '{count} lines returned'],
} as const;

function StepDetails({ step }: { step: CodeModeStep }) {
  const t = useTranslation();
  const { startLine, endLine, count, path, query, tool } = step;
  const countLabels = tool === 'write_file' || tool === 'replace_text' ? undefined : COUNT_LABELS[tool];
  const lineLabel = startLine === undefined ? null
    : endLine === undefined ? t('From line {start}').replace('{start}', String(startLine))
    : endLine === startLine ? t('Line {start}').replace('{start}', String(startLine))
    : t('Lines {start}–{end}').replace('{start}', String(startLine)).replace('{end}', String(endLine));

  return <div className="agent-step-details">
    {path && <code data-tooltip={path}>{path}</code>}
    {query !== undefined && <span className="agent-step-query">
      <span>{t('Search query')}</span>
      <code data-tooltip={query}>{query}</code>
    </span>}
    {lineLabel && <span>{lineLabel}</span>}
    {count !== undefined && countLabels && <span>{t(countLabels[count === 1 ? 0 : 1]).replace('{count}', String(count))}</span>}
  </div>;
}

export function CodeModeSteps({ steps }: { steps: CodeModeStep[] }) {
  const t = useTranslation();
  return <div className="agent-code-steps">
    <p>{t('Tool steps')}</p>
    <ol aria-label={t('Tool steps')} role="list">
      {[...steps].sort((first, second) => first.sequence - second.sequence).map(step => {
        const tool = AGENT_TOOL_PRESENTATION[step.tool];
        const status = STEP_STATUS[step.status];
        return <li key={step.sequence} data-status={step.status}>
          <Icon name={tool.icon} />
          <div className="agent-step-tool">
            <span>{tool.label}</span>
            <StepDetails step={step} />
          </div>
          <span className="agent-step-status"><Icon name={status.icon} />{t(status.label)}</span>
        </li>;
      })}
    </ol>
  </div>;
}
