import { useState } from 'react';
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
    <div className={cn('mt-3 animate-in overflow-hidden rounded-2xl border border-line-strong bg-surface', done && 'opacity-80')}>
      <div className="flex items-center gap-2 border-b border-line px-4 py-3 text-sm font-semibold">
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
                    className="mt-0.5 size-5 shrink-0 accent-[var(--brand-text)]"
                  />
                  <span className="min-w-0">
                    <span className={cn('block text-sm font-medium', !row.checked && 'text-subtle line-through')}>{cost.name}</span>
                    <span className="block text-xs text-subtle">{t.categories[cost.category]}</span>
                  </span>
                </label>
                <div className="flex items-center gap-2 pl-8 sm:pl-0">
                  <input
                    inputMode="numeric"
                    aria-label={`${t.costs.amount}: ${cost.name}`}
                    value={groupDigits(row.amount)}
                    disabled={!row.checked || done || saving}
                    onChange={(e) => {
                      const amount = Number(e.target.value.replace(/\D/g, '')) || 0;
                      setRows((list) => list.map((r, j) => (j === i ? { ...r, amount } : r)));
                    }}
                    className="h-11 w-32 rounded-lg border border-line-strong bg-surface px-2.5 text-right text-sm num outline-none focus:border-ink disabled:opacity-50 sm:h-9 sm:w-28"
                  />
                  <span className="text-xs whitespace-nowrap text-muted">{per(cost)}</span>
                </div>
              </div>
              {cost.hint && <p className="mt-1.5 pl-8 text-xs leading-relaxed text-muted">{cost.hint}</p>}
            </li>
          );
        })}
      </ul>
      <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-3">
        <span className="text-xs text-muted">{!done && rows.every((r) => !r.checked) ? t.suggestions.none : ''}</span>
        {done ? (
          <span className="flex items-center gap-1.5 text-sm font-medium text-brand-text">
            <Check size={16} /> {t.suggestions.confirmed}
          </span>
        ) : (
          <Button loading={saving} onClick={submit}>
            {t.suggestions.confirm}
          </Button>
        )}
      </div>
    </div>
  );
}
