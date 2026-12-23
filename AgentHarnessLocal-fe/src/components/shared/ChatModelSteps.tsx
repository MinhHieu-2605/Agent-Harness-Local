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
      if (!thought && !items.length) return null;
      const number = index + 1;
      const current = streaming && number === steps.length;
      return <section key={index} className="chat-model-step" data-model-step={number}
        aria-label={`${t('Step')} ${number}`}>
        {thought
          ? <ChatThinking step={number} content={thought} durationMs={step.thinkingMs}
              active={current && thinkingActive}/>
          : <div className="chat-model-step-label"><Icon name="terminal"/>{t('Step')} {number}</div>}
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
