import { useCallback, useSyncExternalStore } from 'react';
import { readJson, writeJson } from '@/utils/storage';

/**
 * Thumbs up / down per assistant message. The backend has no feedback endpoint yet, so votes
 * are kept on this device (key smp.feedback) — ready to be POSTed once an endpoint exists.
 */
export type Vote = 'up' | 'down';
const KEY = 'smp.feedback';
const listeners = new Set<() => void>();
let cache = readJson<Record<string, Vote>>(KEY, {});

function setVote(id: string, vote: Vote | null) {
  const next = { ...cache };
  if (vote) next[id] = vote;
  else delete next[id];
  cache = next;
  writeJson(KEY, next);
  listeners.forEach((l) => l());
}

export function useFeedback(messageId: string) {
  const vote = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => cache[messageId] ?? null,
  );
  const toggle = useCallback((value: Vote) => setVote(messageId, vote === value ? null : value), [messageId, vote]);
  return { vote, toggle };
}
