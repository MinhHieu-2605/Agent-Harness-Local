import { ChatActivityDetails } from './ChatActivityDetails';
import {Fragment, type ReactNode} from 'react';
import type {AgentActivity, ModelStep, PromptDocument} from '../../config/chatApi.config';
import {useTranslation} from '../../effects/useTranslation.effect';
import {Icon} from '../ui/Icon';
import {ChatThinking} from './ChatThinking';
import {ModelDiagnostic} from './ModelDiagnostic';
import {PromptDocumentRow} from './PromptDocumentRow';

interface Props {
  steps: ModelStep[];
  activities: AgentActivity[];
  initial: PromptDocument[];
  linked: Map<string, PromptDocument[]>;
  renderActivity: (activity: AgentActivity) => ReactNode;
  streaming: boolean;
  thinkingActive?: boolean;
}

function WebReminderRow({step, reminder, retry}: {
  step: number;
  reminder: NonNullable<ModelStep['webReminder']>;
  retry: ModelStep['webRetry'];
}) {
  const t = useTranslation();
  const missing = reminder.reason === 'missing_source';
  const route = reminder.reason === 'route';
  const resume = reminder.reason === 'continue_read';
  const title = resume ? 'Read the saved URL' : route ? 'Review the request' : missing ? 'Request to read a source' : 'Request to correct citations';
  const reason = resume ? 'The reading guide is ready.' : route ? 'Only the analysis guide was opened.' : missing ? 'No usable source was read in this turn.' : 'No matching citation';
  return <ChatActivityDetails className="agent-prompt-document web-reminder">
    <summary>
      <Icon name="chevron"/>
      <Icon name="refresh"/>
      <span>{t('Step')} {step}</span>
      <strong>{t(title)}</strong>
      {retry && <span>{t('Retry {count}/{limit}').replace('{count}', String(retry.attempt)).replace('{limit}', String(retry.limit))}</span>}
      <code>BE → Model</code>
    </summary>
    <div className="agent-activity-metadata">
      {t(reason)}{retry && <code>{retry.stage}</code>}
    </div>
    <div className="agent-raw-field">
      <span>{t(resume ? 'Instruction for this step' : 'Instruction added to the system message')}</span>
      <pre className="agent-activity-source" tabIndex={0}><code>{reminder.instruction}</code></pre>
    </div>
    {retry && <div className="agent-raw-field">
      <span>{t('Progress at retry')}</span>
      <pre className="agent-activity-source" tabIndex={0}><code>{JSON.stringify(retry, null, 2)}</code></pre>
    </div>}
  </ChatActivityDetails>;
}

function ColabTraceRow({trace}: {trace: NonNullable<ModelStep['colabTrace']>}) {
  const t = useTranslation();
  const status = trace.status === 'matched' ? 'Delivery confirmed'
    : trace.status === 'mismatch' ? 'Delivery mismatch' : 'Delivery unconfirmed';
  return <ChatActivityDetails className="agent-prompt-document colab-delivery">
    <summary>
      <Icon name="chevron"/><Icon name="terminal"/>
      <span>BE → Colab</span>
      <strong>{t(status)}</strong>
    </summary>
    <pre className="agent-activity-source" tabIndex={0}><code>{JSON.stringify(trace, null, 2)}</code></pre>
  </ChatActivityDetails>;
}

export function ChatModelSteps({steps, activities, initial, linked, renderActivity,
  streaming, thinkingActive}: Props) {
  const t = useTranslation();
  // Offsets refer to the original activity stream, including retries.
  const boundaries = [0];
  for (const step of steps.slice(1)) {
    const start = Number.isSafeInteger(step.activityStart) ? step.activityStart : 0;
    boundaries.push(Math.max(boundaries.at(-1)!, Math.min(activities.length, start)));
  }
  boundaries.push(activities.length);
  return <>
    {initial.length > 0 && <div className="chat-model-step">
      {initial.map(doc => <PromptDocumentRow key={doc.id ?? doc.path} document={doc}/>)}
    </div>}
    {steps.map((step, index) => {
      const items = activities.slice(boundaries[index], boundaries[index+1]);
      const thought = step.thinking;
      if (!thought && !items.length && !step.webReminder && !step.colabTrace) return null;
      const number = index + 1;
      const current = streaming && number === steps.length;
      return <section key={index} className="chat-model-step" data-model-step={number}
        aria-label={`${t('Step')} ${number}`}>
        {step.webReminder && <WebReminderRow step={number} reminder={step.webReminder} retry={step.webRetry}/>}
        {thought
          ? <ChatThinking step={step.webReminder ? undefined : number} content={thought} durationMs={step.thinkingMs}
              active={current && thinkingActive}/>
          : !step.webReminder && <div className="chat-model-step-label"><Icon name="terminal"/>{t('Step')} {number}</div>}
        {step.colabTrace && <ColabTraceRow trace={step.colabTrace}/>}
        {items.map(a => <Fragment key={a.id}>
          {a.preview.name === 'model_diagnostic'
            ? <ModelDiagnostic activity={a} collapsed/>
            : renderActivity(a)}
          {linked.get(a.id)?.map(doc => <PromptDocumentRow key={doc.id ?? doc.path} document={doc}/>)}
        </Fragment>)}
      </section>;
    })}
  </>;
}
