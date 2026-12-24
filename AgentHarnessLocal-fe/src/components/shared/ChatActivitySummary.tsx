import type { ReactNode } from 'react';
import type { ChatMessage } from '../../config/chat.config';
import { hasModelStepLog } from '../../core/utils/chatApi.util';
import type { WebCardState } from '../../core/utils/webProgress.util';
import { useTranslation } from '../../effects/useTranslation.effect';
import { Icon } from '../ui/Icon';
import { LiveActivityContext } from './ChatActivityDetails';

interface Props {
  message: ChatMessage;
  previousMessage?: ChatMessage;
  streaming: boolean;
  webSteps?: WebCardState;
  children: ReactNode;
}

function ActivityTime({message, previousMessage}: Pick<Props, 'message' | 'previousMessage'>) {
  const t = useTranslation();
  // Lịch sử cũ chỉ có mốc gửi và nhận. Không cộng thời gian suy nghĩ thay cho cả lượt.
  const start = previousMessage?.role === 'user' ? previousMessage.createdAt : undefined;
  const estimated = message.activityMs === undefined;
  const ms = message.activityMs ?? (start !== undefined && message.createdAt !== undefined
    ? message.createdAt - start : undefined);
  if (ms === undefined || !Number.isFinite(ms) || ms < 0) return null;
  const seconds = Math.floor(ms / 1000);
  const text = seconds === 0 ? t('Less than 1 s')
    : (seconds < 60 ? t('{seconds} s') : t('{minutes} min {seconds} s'))
        .replace('{minutes}', String(Math.floor(seconds / 60)))
        .replace('{seconds}', String(seconds % 60));
  return <time dateTime={`PT${seconds || ms / 1000}S`}
    data-tooltip={estimated ? t('Estimated from message times') : undefined}>
    {estimated ? '≈ ' : ''}{text}
  </time>;
}

export function ChatActivitySummary({message, previousMessage, streaming, webSteps, children}: Props) {
  const t = useTranslation();
  if (streaming) return <LiveActivityContext.Provider value={true}>{children}</LiveActivityContext.Provider>;
  const hasLogs = message.activities?.length || message.promptDocuments?.length ||
    (message.modelSteps?.length ? message.modelSteps.some(hasModelStepLog) : message.thinking) ||
    webSteps?.steps.some(step => step.preview.name !== 'read_tool_catalog');
  if (message.role !== 'assistant' || !hasLogs) return <>{children}</>;

  return <details className="chat-activity-summary" open={message.interrupted}>
    <summary>
      <Icon name="sparkles" />
      <span>{t('AI activity')}</span>
      <ActivityTime message={message} previousMessage={previousMessage} />
      <Icon name="chevron" className="agent-activity-chevron" />
    </summary>
    {children}
  </details>;
}
