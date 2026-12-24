import type { AgentActivity } from '../../config/chatApi.config';

const steps = new Map([
  ['web_fetch_guide', 'Open the page reading guide'],
  ['web_fetch', 'Read the saved page'],
  ['web_cite', 'Check the text and cite the page'],
  ['route', 'Choose a tool category'],
  ['choose_skill', 'Choose a research skill or tool guide'],
  ['choose_guide', 'Choose a tool guide'],
  ['use_guide', 'Apply the tool guide'],
  ['continue', 'Resume the current step'],
  ['start', 'Process the request'],
]);

// An error log describes the attempt that just ended. A retry starts at count + 1.
// Do not carry over a diagnostic once an accepted response or another tool arrives.
export function retryStatus(activity: AgentActivity | undefined, pending: boolean, errorCode?: string) {
  if (activity?.preview.name !== 'model_diagnostic' || activity.status !== 'error') return;
  try {
    const meta = JSON.parse(activity.preview.query ?? '');
    const { retry_count: count, retry_limit: limit } = meta;
    if (!Number.isSafeInteger(count) || !Number.isSafeInteger(limit) || count < 0 || limit < 1 || count > limit) return;
    if (pending) {
      if (meta.retrying !== true || count >= limit) return;
      return { count: count + 1, limit, step: steps.get(meta.retry_step), label: 'Retrying {count}/{limit}' };
    }
    if (errorCode === 'cancelled' || (errorCode && errorCode !== meta.error) || meta.retrying !== false || !count) return;
    if (meta.stop_reason === 'retry_limit' && count === limit) {
      return { count, limit, label: 'Retry limit reached ({count}/{limit})' };
    }
    if (meta.stop_reason === 'repeated_call') {
      return { count, limit, label: 'Repeated call. Stopped after {count}/{limit} retries.' };
    }
  } catch { /* Older logs may have no structured retry information. */ }
}
