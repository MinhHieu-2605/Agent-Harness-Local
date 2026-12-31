import type {AgentActivity, ModelStep} from '../../config/chatApi.config';
import type {ChatMessage} from '../../config/chat.config';

type MemoryTool = Pick<AgentActivity, 'id' | 'status' | 'output' | 'error'> & {
  name: string;
  target?: string;
};

export interface SavedMemoryCard {
  id: string;
  createdAt?: number;
  request: string;
  answer?: string;
  reads: MemoryTool[];
  executions: MemoryTool[];
  title: string;
  output: string;
}

export interface MemoryLog {
  id: string;
  output: string;
  flow: 'input' | 'output';
  journal?: {groupId: string; turnId: string; sessionId: string; request: string; startedAt: string | null; status: string};
}

export type MemoryKind = 'store' | 'execution';
export type MemoryFilterMode = 'all' | 'recent' | 'most';

export interface MemoryWindowData {
  kind?: MemoryKind;
  sessionId?: string;
  title?: string;
  store: SavedMemoryCard[];
  execution: MemoryLog[];
  executionHistory?: MemoryLog[][];
  readsByCard?: Record<string, number>;
}

const READ_TOOLS = new Set(['read_file', 'list_files', 'search_files', 'web_api', 'web_browser', 'web_fetch', 'web_inspect', 'web_search', 'list_ssh_files', 'read_ssh_file']);
const EXECUTION_TOOLS = new Set(['code_mode', 'copy_file', 'create_directory', 'delete_file', 'edit_file', 'run_command', 'run_ssh_command', 'write_file']);

function savedTitle(activity: AgentActivity) {
  if (activity.preview.name !== 'save_memory' || activity.status !== 'succeeded') return;
  try {
    const {title} = JSON.parse(activity.output) ?? {};
    return typeof title === 'string' && title.trim() ? title.trim() : undefined;
  } catch {
    // Older activities can have an incomplete tool result.
  }
}

function toolEntry({id, preview, status, output, error}: AgentActivity): MemoryTool {
  return {id, name: preview.name, target: preview.path ?? preview.command ?? preview.query, status, output, error};
}

function memoryTime(timestamp: number | undefined) {
  const date = new Date(timestamp ?? NaN);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

export function collectSavedCards(messages: readonly ChatMessage[], sessionId?: string): SavedMemoryCard[] {
  const cards: SavedMemoryCard[] = [];
  let turn: SavedMemoryCard | undefined;
  let finishedAt: number | undefined;

  function addCard() {
    if (!turn || (!turn.answer && !turn.title)) return;
    const {id, createdAt, request, answer, reads, executions} = turn;
    const title = turn.title || Array.from(request.trim().split(/\s+/).slice(0, 20).join(' ')).slice(0, 96).join('');
    const type = reads.length ? (executions.length ? 'read_and_execute' : 'read') : executions.length ? 'execute' : null;
    const reference = ({id, name, target, status}: MemoryTool) => ({tool: name, target, status, log_ref: id});
    const output = JSON.stringify({
      schema_version: 1, card_id: id, session_id: sessionId, title,
      started_at: memoryTime(createdAt), finished_at: memoryTime(finishedAt),
      status: answer ? 'completed' : 'interrupted', type,
      request, reads: reads.map(reference), executions: executions.map(reference), answer: answer ?? null,
    });
    cards.push({...turn, title, output});
  }

  for (const message of messages) {
    if (message.role === 'user') {
      addCard();
      turn = {id: message.id, createdAt: message.createdAt, request: message.content, title: '', output: '', reads: [], executions: []};
      finishedAt = undefined;
    } else if (turn) {
      if (!message.interrupted && message.content?.trim()) turn.answer = message.content;
      finishedAt = message.createdAt;
      for (const activity of message.activities ?? []) {
        if (READ_TOOLS.has(activity.preview.name)) turn.reads.push(toolEntry(activity));
        if (EXECUTION_TOOLS.has(activity.preview.name)) turn.executions.push(toolEntry(activity));
        turn.title = savedTitle(activity) ?? turn.title;
      }
    }
  }
  addCard();
  return cards.reverse();
}

function readSnapshot(activity: AgentActivity): string | undefined {
  if (activity.preview.name !== 'update_memory' || activity.status !== 'succeeded') return;
  try {
    const data = JSON.parse(activity.output);
    const card = data?.card;
    if (!Number.isInteger(data?.step) || typeof card?.summary !== 'string' ||
        typeof card.next_action !== 'string' || !Array.isArray(card.refs) ||
        !card.refs.every((id: unknown) => typeof id === 'string')) return;
    return activity.output;
  } catch {
    // Older activities can have an incomplete tool result.
  }
}

export function collectExecutionLogs(messages: readonly ChatMessage[], live?: readonly AgentActivity[],
  liveSteps?: readonly ModelStep[]): MemoryLog[] {
  let start = messages.length;
  while (start > 0 && messages[start - 1].role !== 'user') start--;
  return logsForTurn(messages.slice(Math.max(0, start - 1)), live, liveSteps);
}

function logsForTurn(messages: readonly ChatMessage[], live?: readonly AgentActivity[],
  liveSteps?: readonly ModelStep[]): MemoryLog[] {
  const actions = new Map<string, {item: AgentActivity; groupId: string}>();
  const legacy = new Map<string, string>();
  const request = messages[0]?.role === 'user' ? messages[0] : undefined;
  const replies = messages.filter(message => message.role === 'assistant');
  const segments = [
    ...replies.map(message => ({activities: message.activities, steps: message.modelSteps})),
    {activities: live, steps: liveSteps},
  ];
  for (const {activities = [], steps} of segments) {
    // Model step offsets refer to every activity, including diagnostic records.
    const starts = new Set(steps?.slice(1).map(step => step.activityStart));
    let startId = steps?.length ? activities[0]?.id : undefined;
    for (const [index, item] of activities.entries()) {
      if (starts.has(index) && index > 0) startId = item.id;
      const action = item.preview.executionAction;
      if (action) {
        const batchId = typeof action.batch_id === 'string' ? action.batch_id : undefined;
        const groupId = startId ?? actions.get(item.id)?.groupId ?? batchId ?? item.id;
        actions.set(item.id, {item, groupId});
      } else {
        const output = readSnapshot(item);
        if (output) legacy.set(item.id, output);
      }
    }
  }
  if (actions.size) {
    const last = replies.at(-1);
    const date = new Date(request?.createdAt ?? NaN);
    const journal = {
      turnId: request?.id ?? actions.values().next().value?.item.requestId ?? '',
      sessionId: actions.values().next().value?.item.sessionId ?? '',
      request: request?.content ?? '',
      startedAt: Number.isFinite(date.getTime()) ? date.toISOString() : null,
      status: live ? 'running' : last?.interrupted ? 'interrupted' : 'completed',
    };
    return [...actions.values()].reverse().map(({item, groupId}, index) => ({
      id: item.id, output: JSON.stringify(item.preview.executionAction),
      flow: index === 0 ? 'output' : 'input', journal: {...journal, groupId},
    }));
  }
  return [...legacy].reverse().map(([id, output], index) => ({id, output, flow: index === 0 ? 'output' : 'input'}));
}

export function collectExecutionHistory(messages: readonly ChatMessage[]): MemoryLog[][] {
  const history: MemoryLog[][] = [];
  let start = 0;
  for (const [index, message] of messages.entries()) {
    if (message.role === 'user') {
      const logs = logsForTurn(messages.slice(start, index));
      if (logs.length) history.push(logs);
      start = index;
    }
  }
  return history.reverse();
}

export function executionJournalCards(logs: readonly MemoryLog[]): MemoryLog[] {
  const actionsByGroup = new Map<string, MemoryLog[]>();
  for (const log of logs) {
    if (!log.journal) continue;
    const key = log.journal.groupId;
    const values = actionsByGroup.get(key) ?? [];
    values.push(log);
    actionsByGroup.set(key, values);
  }
  const seen = new Set<string>();
  return logs.flatMap(log => {
    if (!log.journal) return [log];
    const {groupId: key, turnId, sessionId, request, startedAt, status} = log.journal;
    if (seen.has(key)) return [];
    seen.add(key);
    const group = [...actionsByGroup.get(key)!].reverse();
    const actions = group.map(item => JSON.parse(item.output));
    return [{...log, id: group[0].id, output: JSON.stringify({
      schema_version: 1, session_id: sessionId, turn_id: turnId, user_request: request,
      started_at: startedAt, status, actions,
    })}];
  });
}

export function countMemoryReads(messages: readonly ChatMessage[], live: readonly AgentActivity[] = []): Record<string, number> {
  const counts = new Map<string, number>();
  const seen = new Set<string>();
  const activities = messages.flatMap(message => message.role === 'assistant' ? message.activities ?? [] : []);
  for (const activity of [...activities, ...live]) {
    if (activity.preview.name !== 'read_memory' || activity.status !== 'succeeded' || seen.has(activity.id)) continue;
    try {
      const result = JSON.parse(activity.output);
      const cardId = result?.card_id ?? result?.card?.card_id;
      if (typeof cardId === 'string' && cardId) {
        seen.add(activity.id);
        counts.set(cardId, (counts.get(cardId) ?? 0) + 1);
      }
    } catch {
      // Invalid payloads provide no evidence of a read.
    }
  }
  return Object.fromEntries(counts);
}

export function filterExecutionLogs(data: MemoryWindowData | undefined, mode: MemoryFilterMode): MemoryLog[] {
  const latest = data?.execution ?? [];
  if (mode === 'recent') return latest;
  const history = data?.executionHistory ?? [];
  if (mode === 'all') return [...latest, ...history.flat()];
  return history.reduce((most, turn) => turn.length > most.length ? turn : most, latest);
}

export function filterSavedMemory(cards: SavedMemoryCard[], readsByCard: Record<string, number>, mode: MemoryFilterMode) {
  if (mode === 'recent') return cards.slice(0, 5);
  if (mode === 'all') return cards;
  const count = (card: SavedMemoryCard) => Object.hasOwn(readsByCard, card.id) ? readsByCard[card.id] : 0;
  return [...cards].sort((a,b) => count(b)-count(a));
}
