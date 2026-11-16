import { AlertTriangle } from 'lucide-react';
import type { Calculation } from '@/api/types';
import { useLanguage } from '@/contexts/LanguageContext';
import { cn } from '@/utils/cn';
import { groupDigits, money } from '@/utils/format';

export function BreakdownBars({ breakdown, compact }: { breakdown: Calculation['breakdown']; compact?: boolean }) {
  const { t } = useLanguage();
  return (
    <ul className={cn('space-y-2.5', compact && 'space-y-2')}>
      {breakdown.map((row, i) => (
        <li key={row.category}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-[13px]">
            <span className="truncate font-medium">{row.label}</span>
            <span className="shrink-0 text-muted num">
              {groupDigits(row.amountPerUnit)} <span className="text-subtle">({row.percent}%)</span>
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-surface-3">
            <div
              className="h-full rounded-full bg-ink transition-[width] duration-500"
              style={{ width: `${Math.max(2, row.percent)}%`, opacity: Math.max(0.3, 1 - i * 0.16) }}
              role="img"
              aria-label={`${row.label} ${row.percent}% (${money(row.amountPerUnit, t)})`}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** The dark cost block (dark always means "your cost"), then the breakdown and warnings. */
export function UnitCostCard({ calculation, unit }: { calculation: Calculation | null; unit: string }) {
  const { t } = useLanguage();
  const empty = !calculation || calculation.unitCost === 0;
  return (
    <section aria-label={t.costs.unitCost(unit)} className="space-y-4">
      <div className="rounded-2xl bg-hero px-5 py-4 text-hero-ink">
        <p className="text-[13px] text-hero-ink/65">{t.costs.unitCost(unit)}</p>
        <p className="mt-1 flex items-baseline gap-1.5 overflow-hidden text-[32px] leading-tight font-bold tracking-tight">
          <span className="num">{groupDigits(calculation?.unitCost ?? 0)}</span>
          <span className="text-base font-semibold text-hero-ink/80">{t.meta.currency}</span>
        </p>
        {!empty && calculation && (
          <p className="mt-2 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-hero-ink/60 num">
            <span>
              {t.costs.variable}: {groupDigits(calculation.variablePerUnit)}
            </span>
            <span>
              {t.costs.fixed}: {groupDigits(calculation.fixedPerUnit)}
            </span>
          </p>
        )}
      </div>
      {empty ? (
        <p className="text-[13px] text-muted">{t.costs.noCalc}</p>
      ) : (
        calculation && <BreakdownBars breakdown={calculation.breakdown} />
      )}
      {calculation && calculation.warnings.length > 0 && (
        <ul className="space-y-1.5">
          {calculation.warnings
            .filter((w) => !(empty && w.code === 'NO_COSTS'))
            .map((w) => (
              <li key={w.code} className="flex gap-2 rounded-xl bg-warn-bg px-3 py-2 text-[13px] leading-snug text-warn-ink">
                <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden />
                {w.message}
              </li>
            ))}
        </ul>
      )}
    </section>
  );
}
