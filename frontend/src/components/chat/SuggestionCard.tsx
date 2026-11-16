import { useState } from 'react';
import { motion } from 'framer-motion';
import { Check, Sparkles, FileSpreadsheet } from 'lucide-react';
import type { Cost } from '@/api/types';
import { useLanguage } from '@/contexts/LanguageContext';
import { cn } from '@/utils/cn';
import { groupDigits } from '@/utils/format';
import { Button } from '../ui/Button';

interface Row {
  id: string;
  checked: boolean;
  amount: number;
  original: number;
}

interface SuggestionCardProps {
  items: Cost[];
  source: 'ai' | 'file';
  done?: boolean;
  unit: string;
  onConfirm: (rows: { id: string; accepted: boolean; amount?: number }[]) => Promise<void>;
}

/** Checkbox card for AI suggestions and costs read from a file (FRONTEND_GUIDE §6.4). */
export function SuggestionCard({ items, source, done, unit, onConfirm }: SuggestionCardProps) {
  const { t } = useLanguage();
  const [rows, setRows] = useState<Row[]>(() => items.map((c) => ({ id: c.id, checked: true, amount: c.amount, original: c.amount })));
  const [saving, setSaving] = useState(false);

  const per = (c: Cost) =>
    c.per === 'unit' ? `${t.meta.currency} / ${unit}` : c.per === 'batch' ? `${t.meta.currency} / ${groupDigits(c.batchSize ?? 0)} ${unit}` : `${t.meta.currency} / ${t.common.month}`;

  const submit = async () => {
    setSaving(true);
    try {
      await onConfirm(
        rows.map((r) => ({
          id: r.id,
          accepted: r.checked,
          ...(r.checked && r.amount !== r.original ? { amount: r.amount } : {}),
        })),
      );
    } catch {
      /* toast already shown */
    } finally {
      setSaving(false);
    }
  };

  const Icon = source === 'file' ? FileSpreadsheet : Sparkles;

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      className={cn('mt-3 overflow-hidden rounded-2xl border border-line bg-surface', done && 'opacity-80')}
    >
      <div className="flex items-center gap-2 border-b border-line bg-surface-2/60 px-4 py-2.5 text-[13px] font-semibold">
        <Icon size={15} className="text-brand-text" aria-hidden />
        {source === 'file' ? t.suggestions.fromFile : t.suggestions.title}
      </div>
      <ul className="divide-y divide-line">
        {items.map((cost, i) => {
          const row = rows[i];
          return (
            <li key={cost.id} className="px-4 py-3">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <label className="flex min-w-0 flex-1 basis-40 cursor-pointer items-start gap-3">
                  <input
                    type="checkbox"
                    checked={row.checked}
                    disabled={done || saving}
                    onChange={(e) => setRows((list) => list.map((r, j) => (j === i ? { ...r, checked: e.target.checked } : r)))}
                    className="mt-0.5 size-[18px] shrink-0 accent-[var(--brand)]"
                  />
                  <span className="min-w-0">
                    <span className={cn('block text-sm font-medium', !row.checked && 'text-subtle line-through')}>{cost.name}</span>
                    <span className="block text-xs text-subtle">{t.categories[cost.category]}</span>
                  </span>
                </label>
                <div className="flex items-center gap-2 pl-[30px] sm:pl-0">
                  <input
                    inputMode="numeric"
                    aria-label={`${t.costs.amount}: ${cost.name}`}
                    value={groupDigits(row.amount)}
                    disabled={!row.checked || done || saving}
                    onChange={(e) => {
                      const amount = Number(e.target.value.replace(/\D/g, '')) || 0;
                      setRows((list) => list.map((r, j) => (j === i ? { ...r, amount } : r)));
                    }}
                    className="h-9 w-28 rounded-lg border border-line-strong bg-surface px-2.5 text-right text-sm num outline-none focus:border-brand focus:ring-4 focus:ring-brand/12 disabled:opacity-50"
                  />
                  <span className="text-xs whitespace-nowrap text-muted">{per(cost)}</span>
                </div>
              </div>
              {cost.hint && <p className="mt-1.5 pl-[30px] text-xs leading-relaxed text-muted">{cost.hint}</p>}
            </li>
          );
        })}
      </ul>
      <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-2.5">
        <span className="text-xs text-muted">{!done && rows.every((r) => !r.checked) ? t.suggestions.none : ''}</span>
        {done ? (
          <span className="flex items-center gap-1.5 text-sm font-medium text-brand-text">
            <Check size={16} /> {t.suggestions.confirmed}
          </span>
        ) : (
          <Button size="sm" loading={saving} onClick={submit}>
            {t.suggestions.confirm}
          </Button>
        )}
      </div>
    </motion.div>
  );
}
