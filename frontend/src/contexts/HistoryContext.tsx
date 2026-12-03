/**
 * The signed-in user's products for the sidebar ("Mahsulotlarim", FRONTEND_GUIDE §3.3).
 * Loaded from GET /products once the user is ready; pages keep it fresh with upsert/touch so the
 * sidebar updates without refetching. The backend has no delete: "remove" hides a product from the
 * list on this device (smp.hidden), the product itself stays on the server.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api } from '@/api';
import type { Stage } from '@/api/types';
import { readJson, writeJson } from '@/utils/storage';
import { useAuth } from './AuthContext';

export interface HistoryItem {
  id: string;
  name: string;
  stage: Stage;
  updatedAt: string;
}
const HIDDEN_KEY = 'smp.hidden';

interface HistoryValue {
  items: HistoryItem[];
  loading: boolean;
  upsert: (item: Omit<HistoryItem, 'updatedAt'>) => void;
  touch: (id: string, patch: Partial<Pick<HistoryItem, 'name' | 'stage'>>) => void;
  remove: (id: string) => void;
  clear: () => void;
}

const HistoryContext = createContext<HistoryValue | null>(null);

const byDate = (a: HistoryItem, b: HistoryItem) => b.updatedAt.localeCompare(a.updatedAt);

export function HistoryProvider({ children }: { children: ReactNode }) {
  const { status, user } = useAuth();
  const [all, setAll] = useState<HistoryItem[]>([]);
  const [hidden, setHidden] = useState<string[]>(() => readJson<string[]>(HIDDEN_KEY, []));
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (status !== 'ready') {
      setAll([]);
      return;
    }
    let alive = true;
    setLoading(true);
    api()
      .listProducts()
      .then(({ products }) => {
        if (!alive) return;
        // The server lists newest first; without timestamps keep that order.
        const base = Date.now();
        setAll(
          products.map((p, i) => ({
            id: p.id,
            name: p.name,
            stage: p.stage,
            updatedAt: p.updatedAt ?? p.createdAt ?? new Date(base - i * 1000).toISOString(),
          })),
        );
      })
      .catch(() => undefined)
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [status, user?.id]);

  const hide = useCallback((ids: string[]) => {
    setHidden((list) => {
      const next = [...new Set([...list, ...ids])];
      writeJson(HIDDEN_KEY, next);
      return next;
    });
  }, []);

  const upsert = useCallback(
    (item: Omit<HistoryItem, 'updatedAt'>) =>
      setAll((list) => [{ ...item, updatedAt: new Date().toISOString() }, ...list.filter((x) => x.id !== item.id)]),
    [],
  );

  const touch = useCallback(
    (id: string, patch: Partial<Pick<HistoryItem, 'name' | 'stage'>>) =>
      setAll((list) => {
        const found = list.find((x) => x.id === id);
        if (!found) return list;
        const changed = (Object.keys(patch) as (keyof typeof patch)[]).some((k) => found[k] !== patch[k]);
        if (!changed) return list;
        return list.map((x) => (x.id === id ? { ...x, ...patch, updatedAt: new Date().toISOString() } : x));
      }),
    [],
  );

  const remove = useCallback((id: string) => hide([id]), [hide]);
  const clear = useCallback(() => hide(all.map((x) => x.id)), [all, hide]);

  const items = useMemo(() => all.filter((x) => !hidden.includes(x.id)).sort(byDate), [all, hidden]);
  const value = useMemo(() => ({ items, loading, upsert, touch, remove, clear }), [items, loading, upsert, touch, remove, clear]);
  return <HistoryContext.Provider value={value}>{children}</HistoryContext.Provider>;
}

export function useChatHistory() {
  const value = useContext(HistoryContext);
  if (!value) throw new Error('useChatHistory must be used inside HistoryProvider');
  return value;
}
