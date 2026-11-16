/**
 * Local index of the user's calculations, for the sidebar. The backend has no "list products"
 * endpoint, so ids + names are remembered here; conversation content always comes from the backend.
 */
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import type { Stage } from '@/api/types';
import { readJson, writeJson } from '@/utils/storage';

export interface HistoryItem {
  id: string;
  name: string;
  stage: Stage;
  updatedAt: string;
}
const KEY = 'smp.history';

interface HistoryValue {
  items: HistoryItem[];
  upsert: (item: Omit<HistoryItem, 'updatedAt'>) => void;
  touch: (id: string, patch: Partial<Pick<HistoryItem, 'name' | 'stage'>>) => void;
  remove: (id: string) => void;
  clear: () => void;
}

const HistoryContext = createContext<HistoryValue | null>(null);

export function HistoryProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<HistoryItem[]>(() => readJson<HistoryItem[]>(KEY, []));

  const commit = useCallback((updater: (items: HistoryItem[]) => HistoryItem[]) => {
    setItems((current) => {
      const next = updater(current);
      if (next === current) return current;
      next.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      writeJson(KEY, next);
      return next;
    });
  }, []);

  const upsert = useCallback(
    (item: Omit<HistoryItem, 'updatedAt'>) =>
      commit((list) => [{ ...item, updatedAt: new Date().toISOString() }, ...list.filter((x) => x.id !== item.id)]),
    [commit],
  );

  const touch = useCallback(
    (id: string, patch: Partial<Pick<HistoryItem, 'name' | 'stage'>>) =>
      commit((list) => {
        const found = list.find((x) => x.id === id);
        if (!found) return list;
        const changed = (Object.keys(patch) as (keyof typeof patch)[]).some((k) => found[k] !== patch[k]);
        if (!changed) return list;
        return list.map((x) => (x.id === id ? { ...x, ...patch, updatedAt: new Date().toISOString() } : x));
      }),
    [commit],
  );

  const remove = useCallback((id: string) => commit((list) => list.filter((x) => x.id !== id)), [commit]);
  const clear = useCallback(() => commit(() => []), [commit]);

  const value = useMemo(() => ({ items, upsert, touch, remove, clear }), [items, upsert, touch, remove, clear]);
  return <HistoryContext.Provider value={value}>{children}</HistoryContext.Provider>;
}

export function useChatHistory() {
  const value = useContext(HistoryContext);
  if (!value) throw new Error('useChatHistory must be used inside HistoryProvider');
  return value;
}
