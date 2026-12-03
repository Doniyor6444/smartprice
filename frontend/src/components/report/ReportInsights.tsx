/**
 * Report additions from FRONTEND_API §6–7 (2026-12-03): the verdict at the top, profit levers,
 * what the market average is based on, the official (state statistics) price, prices by brand and
 * the listings that were left out with the reason.
 */
import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, CircleAlert, ExternalLink, Landmark, Lightbulb, TrendingDown, TrendingUp } from 'lucide-react';
import type { BrandStats, Lever, Market, OfficialPrice, Verdict } from '@/api';
import { useLanguage } from '@/contexts/LanguageContext';
import { cn } from '@/utils/cn';
import { groupDigits, money } from '@/utils/format';
import { Card } from './ReportParts';

const VERDICT_TONE: Record<Verdict['status'], { box: string; icon: typeof TrendingUp }> = {
  profitable: { box: 'border-[#1c7f86]/30 bg-[#1c7f86]/[0.07] text-ink', icon: TrendingUp },
  thin: { box: 'border-warn-ink/25 bg-warn-bg text-ink', icon: CircleAlert },
  loss: { box: 'border-danger/30 bg-danger-soft text-ink', icon: TrendingDown },
};

export function VerdictCard({ verdict }: { verdict: Verdict }) {
  const { t } = useLanguage();
  const tone = VERDICT_TONE[verdict.status];
  const Icon = tone.icon;
  return (
    <div className={cn('flex gap-4 rounded-2xl border p-4 sm:p-5', tone.box)}>
      <span
        className={cn(
          'flex size-11 shrink-0 items-center justify-center rounded-2xl text-white',
          verdict.status === 'profitable' ? 'bg-[#1c7f86]' : verdict.status === 'thin' ? 'bg-warn-ink' : 'bg-danger',
        )}
      >
        <Icon size={22} aria-hidden />
      </span>
      <div className="min-w-0">
        <p className="text-xs font-semibold tracking-wide text-muted uppercase">{t.report.verdictLabel}</p>
        <h2 className="text-xl font-bold tracking-tight">{verdict.title}</h2>
        <p className="mt-1 text-[14.5px] leading-relaxed text-ink/85">{verdict.text}</p>
      </div>
    </div>
  );
}

export function LeversCard({ levers }: { levers: Lever[] }) {
  const { t } = useLanguage();
  if (!levers.length) return null;
  return (
    <Card title={t.report.levers}>
      <ul className="space-y-2.5">
        {levers.map((lever) => (
          <li key={lever.kind} className="flex gap-3 rounded-xl bg-surface-2 p-3 text-sm leading-relaxed">
            <Lightbulb size={17} className="mt-0.5 shrink-0 text-brand-text" aria-hidden />
            <span className="min-w-0 flex-1">{lever.text}</span>
            {lever.gainPerMonth != null && lever.gainPerMonth > 0 && (
              <span className="shrink-0 self-start rounded-full bg-[#1c7f86]/10 px-2 py-0.5 text-xs font-semibold text-[#1c7f86] num dark:text-[#5fd3da]">
                {t.report.gain(money(lever.gainPerMonth, t))}
              </span>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}

function OfficialBlock({ official, unit }: { official: OfficialPrice; unit: string }) {
  const { t } = useLanguage();
  return (
    <div className="flex gap-3 rounded-xl border border-line p-3">
      <Landmark size={18} className="mt-0.5 shrink-0 text-muted" aria-hidden />
      <div className="min-w-0 text-sm">
        <p className="font-semibold">
          {t.report.official}: <span className="num">{money(official.price, t)}</span> / {official.unit}
        </p>
        {official.comparable != null && official.unit !== unit && (
          <p className="text-[13px] text-muted num">{t.report.comparable(money(official.comparable, t), unit)}</p>
        )}
        <p className="mt-1 text-xs text-subtle">
          {official.source} · {official.date} · {t.report.officialNote}
        </p>
      </div>
    </div>
  );
}

function BrandsTable({ brands }: { brands: BrandStats[] }) {
  const { t } = useLanguage();
  const max = Math.max(...brands.map((b) => b.max));
  return (
    <div>
      <p className="mb-2 text-sm font-semibold">{t.report.brands}</p>
      <ul className="space-y-2">
        {brands.map((b) => (
          <li key={b.name} className="text-[13px]">
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-medium">
                {b.name} <span className="text-xs text-subtle">· {b.count}</span>
              </span>
              <span className="text-muted num">
                {groupDigits(b.min)} – {groupDigits(b.max)}
              </span>
            </div>
            {/* range bar with the median tick */}
            <div className="relative mt-1 h-1.5 rounded-full bg-surface-3" aria-hidden>
              <div className="absolute inset-y-0 rounded-full bg-[#1c7f86]/35" style={{ left: `${(b.min / max) * 100}%`, right: `${100 - (b.max / max) * 100}%` }} />
              <div className="absolute -top-0.5 h-2.5 w-0.5 rounded bg-[#1c7f86]" style={{ left: `${(b.median / max) * 100}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ExcludedList({ excluded }: { excluded: NonNullable<Market['excluded']> }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-xl border border-line">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left text-sm font-medium">
        {t.report.excluded(excluded.length)}
        <ChevronDown size={16} className={cn('shrink-0 text-muted transition-transform', open && 'rotate-180')} aria-hidden />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.ul
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="scroll-thin max-h-72 divide-y divide-line overflow-y-auto border-t border-line"
          >
            {excluded.map((item, i) => (
              <li key={`${item.url ?? item.name}-${i}`} className="flex items-center gap-3 px-3 py-2 text-[13px]">
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{item.title ?? item.name}</span>
                  <span className="block truncate text-xs text-muted">
                    {item.sourceName} · <span className="text-warn-ink">{item.reasonText}</span>
                  </span>
                </span>
                <span className="shrink-0 text-muted num line-through decoration-subtle/60">{groupDigits(item.price)}</span>
                {item.url && (
                  <a href={item.url} target="_blank" rel="noopener noreferrer" aria-label={t.report.open} className="shrink-0 p-1 text-subtle hover:text-brand-text">
                    <ExternalLink size={13} />
                  </a>
                )}
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Basis text, official price, brands and left-out listings in one card; renders nothing when none is present. */
export function MarketDetails({ market, unit }: { market: Market; unit: string }) {
  const { t } = useLanguage();
  const brands = market.brands ?? [];
  const excluded = market.excluded ?? [];
  if (!market.basis && !market.official && !brands.length && !excluded.length) return null;
  return (
    <Card title={t.report.basis}>
      <div className="space-y-4">
        {market.basis && <p className="text-[14px] leading-relaxed text-ink/85">{market.basis.text}</p>}
        {market.official && <OfficialBlock official={market.official} unit={unit} />}
        {brands.length > 0 && <BrandsTable brands={brands} />}
        {excluded.length > 0 && <ExcludedList excluded={excluded} />}
      </div>
    </Card>
  );
}
