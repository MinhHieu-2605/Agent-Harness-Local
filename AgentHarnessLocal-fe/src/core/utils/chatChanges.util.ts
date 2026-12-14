// === [TẦNG 1 - KHAI BÁO PHỤ THUỘC]: So sánh bản chụp đã lưu của mỗi thao tác ===
import { CHAT_CHANGES_MAX_MATCH_CELLS } from '../../config/agentActivity.config';
import type { AgentDiff, AgentDiffRow, ChatChangeRow } from '../../config/agentActivity.config';
import type { AgentActivity } from '../../config/chatApi.config';
import { parseAgentDiff } from './agentDiff.util';

export interface ChatFileChange {
  path: string;
  operations: { activity: AgentActivity; rows: ChatChangeRow[] | null; coarse: boolean }[];
  added: number;
  removed: number;
  complete: boolean;
}

export function isChatFileChange(activity: AgentActivity) {
  const { name, path, diff } = activity.preview;
  return activity.status === 'succeeded' && !activity.error && !!path && typeof diff === 'string'
    && (name === 'write_file' || name === 'edit_file' || name === 'copy_file' || name === 'delete_file');
}

function sameLine(before?: AgentDiffRow, after?: AgentDiffRow) {
  return before !== undefined && after !== undefined && before.text === after.text
    && before.crlf === after.crlf && !!before.noNewline === !!after.noNewline;
}

function appendRevisions(rows: ChatChangeRow[], before: AgentDiffRow[], after: AgentDiffRow[]) {
  let first = 0;
  let oldEnd = before.length;
  let newEnd = after.length;
  while (sameLine(before[first], after[first])) {
    rows.push({ before: before[first], after: after[first] });
    first++;
  }
  while (oldEnd > first && newEnd > first && sameLine(before[oldEnd - 1], after[newEnd - 1])) {
    oldEnd--;
    newEnd--;
  }

  const oldSize = oldEnd - first;
  const newSize = newEnd - first;
  const stride = newSize + 1;
  const coarse = oldSize > 0 && newSize > 0 && (oldSize + 1) * stride > CHAT_CHANGES_MAX_MATCH_CELLS;
  function appendEdit(oldStart: number, oldStop: number, newStart: number, newStop: number) {
    const count = Math.max(oldStop - oldStart, newStop - newStart);
    for (let index = 0; index < count; index++) {
      rows.push({ before: oldStart + index < oldStop ? before[oldStart + index] : undefined,
        after: newStart + index < newStop ? after[newStart + index] : undefined });
    }
  }
  let oldStart = first;
  let newStart = first;
  if (oldSize && newSize && !coarse) {
    const lengths = new Uint32Array((oldSize + 1) * stride);
    for (let old = oldSize - 1; old >= 0; old--) {
      for (let current = newSize - 1; current >= 0; current--) {
        const index = old * stride + current;
        lengths[index] = sameLine(before[first + old], after[first + current])
          ? 1 + lengths[index + stride + 1] : Math.max(lengths[index + stride], lengths[index + 1]);
      }
    }
    let old = 0;
    let current = 0;
    while (old < oldSize && current < newSize) {
      if (sameLine(before[first + old], after[first + current])) {
        appendEdit(oldStart, first + old, newStart, first + current);
        rows.push({ before: before[first + old], after: after[first + current] });
        oldStart = first + ++old;
        newStart = first + ++current;
      } else if (lengths[(old + 1) * stride + current] >= lengths[old * stride + current + 1]) old++;
      else current++;
    }
  }
  appendEdit(oldStart, oldEnd, newStart, newEnd);
  for (let index = oldEnd; index < before.length; index++) {
    rows.push({ before: before[index], after: after[newEnd + index - oldEnd] });
  }
  return coarse;
}

function compare(diff: AgentDiff) {
  const rows: ChatChangeRow[] = [];
  let before: AgentDiffRow[] = [];
  let after: AgentDiffRow[] = [];
  let coarse = false;
  function flush() {
    coarse = appendRevisions(rows, before, after) || coarse;
    before = [];
    after = [];
  }
  const boundaries = new Set(diff.hunkStarts);
  for (const [index, row] of diff.rows.entries()) {
    if (index && boundaries.has(index)) flush();
    if (row.kind === 'context') {
      flush();
      rows.push({ before: row, after: row });
    } else if (row.kind === 'remove') before.push(row);
    else if (row.kind === 'add') after.push(row);
  }
  flush();
  return { rows, coarse };
}

export function isChangedRow(row: ChatChangeRow) {
  return !sameLine(row.before, row.after);
}

export function collectChatChanges(activities: readonly AgentActivity[] = []): ChatFileChange[] {
  const files = new Map<string, ChatFileChange>();
  for (const activity of activities) {
    if (!isChatFileChange(activity)) continue;
    const { path, diff } = activity.preview;
    if (!path || diff === undefined) continue;
    const parsed = parseAgentDiff(diff);
    const operation = parsed ? compare(parsed) : { rows: null, coarse: false };
    if (operation.rows && !operation.rows.some(isChangedRow)
        && activity.preview.name === 'write_file' && !/^@@ -0,0 \+0,0 @@/m.test(diff)) continue;
    const file = files.get(path) ?? { path, operations: [], added: 0, removed: 0, complete: true };
    file.operations.push({ activity, ...operation });
    file.complete &&= !!operation.rows && !operation.coarse;
    for (const row of operation.rows ?? []) {
      if (!isChangedRow(row)) continue;
      if (row.before) file.removed++;
      if (row.after) file.added++;
    }
    files.set(path, file);
  }
  return [...files.values()];
}
