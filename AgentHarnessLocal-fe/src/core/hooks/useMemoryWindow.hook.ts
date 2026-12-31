import {useEffect, useMemo, useRef, useState} from 'react';
import {canOpenMemoryWindow, onMemoryWindowClosed, openMemoryWindow, publishMemoryWindow} from '../../api/memoryWindow.api';
import type {ChatMessage, ChatSession} from '../../config/chat.config';
import type {ChatPartial} from '../../config/chatApi.config';
import {collectExecutionHistory, collectExecutionLogs, collectSavedCards, countMemoryReads, type MemoryKind, type MemoryWindowData} from '../utils/memoryWindow.util';

const EMPTY_MESSAGES: readonly ChatMessage[] = [];

export function useMemoryWindow(visible: boolean, kind: MemoryKind, session: ChatSession | null, partial?: ChatPartial) {
  const [expanded, setExpanded] = useState(false);
  const [error, setError] = useState('');
  const opening = useRef(false);
  const lastPublished = useRef<MemoryWindowData | undefined>(undefined);
  const available = canOpenMemoryWindow();
  const enabled = visible || expanded;
  const messages = enabled ? session?.messages ?? EMPTY_MESSAGES : EMPTY_MESSAGES;
  const live = enabled && partial?.sessionId === session?.id ? partial : undefined;
  const activities = live?.activities;
  const modelSteps = live?.modelSteps;
  const store = useMemo(() => collectSavedCards(messages, session?.id), [messages, session?.id]);
  const execution = useMemo(() => collectExecutionLogs(messages, activities, modelSteps), [messages, activities, modelSteps]);
  const executionHistory = useMemo(() => collectExecutionHistory(messages), [messages]);
  const readsByCard = useMemo(() => countMemoryReads(messages, activities), [messages, activities]);
  const data = useMemo<MemoryWindowData>(() => ({
    kind, sessionId: session?.id, title: session?.title, store, execution, executionHistory, readsByCard,
  }), [kind, session?.id, session?.title, store, execution, executionHistory, readsByCard]);

  useEffect(() => {
    if (!available) return;
    let active = true;
    const stop = onMemoryWindowClosed(() => {
      if (active) setExpanded(false);
    });
    void stop.catch(() => {});
    return () => { active = false; void stop.then(unlisten => unlisten()).catch(() => {}); };
  }, [available]);

  useEffect(() => {
    if (!expanded) return;
    const previous = lastPublished.current;
    if (previous && previous.kind === data.kind && previous.sessionId === data.sessionId && previous.title === data.title && previous?.store === data.store &&
      previous.executionHistory === data.executionHistory &&
      Object.entries(previous.readsByCard ?? {}).length === Object.entries(data.readsByCard ?? {}).length &&
      Object.entries(previous.readsByCard ?? {}).every(([id, count]) => data.readsByCard?.[id] === count) &&
      previous.execution.length === data.execution.length &&
      previous.execution.every((log, index) => log.id === data.execution[index].id && log.output === data.execution[index].output &&
        log.journal?.groupId === data.execution[index].journal?.groupId &&
        log.journal?.status === data.execution[index].journal?.status)) return;
    lastPublished.current = data;
    void publishMemoryWindow(data).catch(() => setError('Could not update the memory window.'));
  }, [data, expanded]);

  async function expand(nextKind: MemoryKind = kind) {
    if (opening.current) return;
    opening.current = true;
    setError('');
    try {
      const snapshot = {...data, kind: nextKind};
      await openMemoryWindow(snapshot);
      lastPublished.current = snapshot;
      setExpanded(true);
    } catch {
      setError('Could not open the memory window.');
    } finally {
      opening.current = false;
    }
  }

  return {data, expanded, expand: available ? expand : undefined, error};
}
