import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { AlertTriangle, ExternalLink, Send, ShoppingBag, Star } from 'lucide-react';
import { api, type PriceCheck, type Report, type Scenario, type Shop, type Warning } from '@/api';
import { useLanguage } from '@/contexts/LanguageContext';
import { cn } from '@/utils/cn';
import { groupDigits, money, orDash, percent } from '@/utils/format';

export function Card({ children, className, title, action }: { children: ReactNode; className?: string; title?: ReactNode; action?: ReactNode }) {
  return (
    <section className={cn('rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-5', className)}>
      {title && (
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-xs font-semibold tracking-wide text-subtle uppercase">{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function WarningBanner({ warnings }: { warnings: Warning[] }) {
  if (!warnings.length) return null;
  return (
    <ul className="space-y-2">
      {warnings.map((w) => (
        <li key={w.code} role="alert" className="flex items-start gap-2.5 rounded-xl bg-warn-bg px-4 py-3 text-sm text-warn-ink">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden />
          {w.message}
        </li>
      ))}
    </ul>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: 'loss' | 'gain' }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
      <span className="text-muted">{label}</span>
      <span className={cn('font-semibold num', tone === 'loss' && 'text-danger')}>{value}</span>
    </div>
  );
}

/** Unit cost · market · recommended price (FRONTEND_GUIDE §6.7). */
export function SummaryCards({ report, unit }: { report: Report; unit: string }) {
  const { t } = useLanguage();
  const { calculation: calc, market, recommendation: rec } = report;
  return (
    <div className="grid gap-3 sm:gap-4 md:grid-cols-3">
      <Card title={t.report.unitCost(unit)}>
        <p className="text-[28px] leading-none font-bold tracking-tight num">
          {groupDigits(calc.unitCost)} <span className="text-base font-semibold text-muted">{t.meta.currency}</span>
        </p>
        <div className="mt-4 divide-y divide-line">
          <Stat label={t.report.variable} value={groupDigits(calc.variablePerUnit)} />
          <Stat label={t.report.fixed} value={groupDigits(calc.fixedPerUnit)} />
        </div>
      </Card>

      {market.stats && (
        <Card title={t.report.market(market.stats.count)}>
          <p className="text-[28px] leading-none font-bold tracking-tight num">
            {groupDigits(market.stats.median)} <span className="text-base font-semibold text-muted">{t.meta.currency}</span>
          </p>
          <p className="mt-1 text-xs text-muted">{t.report.median}</p>
          <div className="mt-3 divide-y divide-line">
            <Stat label={t.report.min} value={groupDigits(market.stats.min)} />
            <Stat label={t.report.max} value={groupDigits(market.stats.max)} />
          </div>
        </Card>
      )}

      {rec && (
        <section className={cn('max-md:order-first rounded-2xl bg-brand p-5 text-brand-ink shadow-card', !market.stats && 'md:col-span-2')}>
          <h2 className="mb-4 flex items-center gap-1.5 text-xs font-semibold tracking-wide text-brand-ink/70 uppercase">
            <Star size={13} className="fill-current text-brand-ink" aria-hidden /> {t.report.recommended}
          </h2>
          <p className="text-[34px] leading-none font-bold tracking-tight num">
            {groupDigits(rec.price)} <span className="text-base font-semibold text-brand-ink/75">{t.meta.currency}</span>
          </p>
          <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
            <div>
              <dt className="text-xs text-brand-ink/65">{t.report.margin}</dt>
              <dd className="font-semibold num">{percent(rec.marginPercent)}</dd>
            </div>
            <div>
              <dt className="text-xs text-brand-ink/65">{t.report.profitPerUnit}</dt>
              <dd className="font-semibold num">{groupDigits(rec.profitPerUnit)}</dd>
            </div>
            <div>
              <dt className="text-xs text-brand-ink/65">{t.report.profitPerMonth}</dt>
              <dd className="font-semibold num">{orDash(rec.profitPerMonth, groupDigits)}</dd>
            </div>
            <div>
              <dt className="text-xs text-brand-ink/65">{t.report.breakEven}</dt>
              <dd className="font-semibold num">{orDash(rec.breakEvenVolume, (v) => `${groupDigits(v)} ${unit}`)}</dd>
            </div>
          </dl>
        </section>
      )}
    </div>
  );
}

/** Scenario table on desktop, horizontally scrolling cards on phones (§11). */
export function Scenarios({ scenarios, recommendedPrice, unit }: { scenarios: Scenario[]; recommendedPrice: number | null; unit: string }) {
  const { t } = useLanguage();
  if (!scenarios.length) return null;
  const isRec = (s: Scenario) => recommendedPrice !== null && s.price === recommendedPrice;
  return (
    <Card title={t.report.scenarios}>
      <div className="no-scrollbar -mx-5 flex snap-x snap-mandatory gap-3 overflow-x-auto px-5 pb-1 md:hidden">
        {scenarios.map((s) => (
          <div
            key={s.label + s.price}
            className={cn(
              'w-[72%] shrink-0 snap-start rounded-xl border p-4',
              isRec(s) ? 'border-brand bg-brand-soft' : 'border-line',
              s.isLoss && 'border-danger/40 bg-danger-soft',
            )}
          >
            <p className="flex items-center gap-1.5 text-[13px] font-medium">
              {isRec(s) && <Star size={13} className="fill-current text-brand-text" aria-hidden />}
              {s.label}
            </p>
            <p className={cn('mt-1 text-xl font-bold num', s.isLoss && 'text-danger')}>{money(s.price, t)}</p>
            <div className="mt-2 space-y-0.5 text-xs text-muted num">
              <p>
                {t.report.margin}: <span className={cn('font-medium text-ink', s.isLoss && 'text-danger')}>{percent(s.marginPercent)}</span>
              </p>
              <p>
                {t.report.profitPerUnit}: <span className={cn('font-medium text-ink', s.isLoss && 'text-danger')}>{groupDigits(s.profitPerUnit)}</span>
              </p>
              <p>
                {t.report.profitPerMonth}: <span className="font-medium text-ink">{orDash(s.profitPerMonth, groupDigits)}</span>
              </p>
              <p>
                {t.report.breakEven}: <span className="font-medium text-ink">{orDash(s.breakEvenVolume, groupDigits)}</span>
              </p>
            </div>
          </div>
        ))}
      </div>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs text-subtle">
              <th className="py-2 pr-3 font-medium">{t.report.scenario}</th>
              <th className="px-3 py-2 text-right font-medium">{t.report.price}</th>
              <th className="px-3 py-2 text-right font-medium">{t.report.margin}</th>
              <th className="px-3 py-2 text-right font-medium">{t.report.profitPerUnit}</th>
              <th className="px-3 py-2 text-right font-medium">{t.report.profitPerMonth}</th>
              <th className="py-2 pl-3 text-right font-medium">{t.report.breakEvenUnit(unit)}</th>
            </tr>
          </thead>
          <tbody className="num">
            {scenarios.map((s) => (
              <tr key={s.label + s.price} className={cn('border-b border-line last:border-0', isRec(s) && 'bg-brand-soft', s.isLoss && 'text-danger')}>
                <td className="py-2.5 pr-3 font-medium">
                  <span className="flex items-center gap-1.5">
                    {isRec(s) && <Star size={13} className="fill-current text-brand-text" aria-label={t.report.recommendedTag} />}
                    {s.label}
                    {s.isLoss && <span className="rounded bg-danger-soft px-1.5 text-[11px] font-semibold">{t.report.loss}</span>}
                  </span>
                </td>
                <td className="px-3 py-2.5 text-right font-semibold">{groupDigits(s.price)}</td>
                <td className="px-3 py-2.5 text-right">{percent(s.marginPercent)}</td>
                <td className="px-3 py-2.5 text-right">{groupDigits(s.profitPerUnit)}</td>
                <td className="px-3 py-2.5 text-right">{orDash(s.profitPerMonth, groupDigits)}</td>
                <td className="py-2.5 pl-3 text-right">{orDash(s.breakEvenVolume, groupDigits)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

/** Price slider with a debounced, last-request-wins price check (FRONTEND_GUIDE §6.7). */
export function PriceSlider({ productId, report, unit }: { productId: string; report: Report; unit: string }) {
  const { t } = useLanguage();
  const min = report.calculation.unitCost;
  const max = Math.max(min + 1, report.market.stats?.max ?? report.calculation.unitCost * 3);
  const step = max - min > 200_000 ? 500 : 100;
  const [price, setPrice] = useState(report.recommendation?.price ?? Math.round((min + max) / 2));
  const [result, setResult] = useState<PriceCheck | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    const ticket = ++seq.current;
    const timer = window.setTimeout(async () => {
      try {
        const check = await api().priceCheck(productId, price);
        if (ticket === seq.current) setResult(check);
      } catch {
        /* keep last result */
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, [price, productId]);

  const fill = ((price - min) / (max - min)) * 100;
  const loss = result?.isLoss;

  return (
    <Card title={t.report.tryPrice}>
      <div className="text-center">
        <p className={cn('text-[32px] font-bold tracking-tight num', loss && 'text-danger')}>{money(price, t)}</p>
        {loss && <p className="text-sm font-medium text-danger">{t.report.lossText}</p>}
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={price}
        onChange={(e) => setPrice(Number(e.target.value))}
        aria-label={t.report.tryPrice}
        aria-valuetext={money(price, t)}
        className="mt-4 h-2 w-full cursor-pointer appearance-none rounded-full"
        style={{ background: `linear-gradient(to right, var(--brand) ${fill}%, var(--surface-3) ${fill}%)` }}
      />
      <div className="mt-1.5 flex justify-between text-xs text-subtle num">
        <span>{groupDigits(min)}</span>
        <span>{groupDigits(max)}</span>
      </div>
      <dl className={cn('mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4', !result && 'opacity-50')}>
        {[
          [t.report.margin, result ? percent(result.marginPercent) : '—'],
          [t.report.profitPerUnit, result ? groupDigits(result.profitPerUnit) : '—'],
          [t.report.profitPerMonth, result ? orDash(result.profitPerMonth, groupDigits) : '—'],
          [t.report.breakEven, result ? orDash(result.breakEvenVolume, (v) => `${groupDigits(v)} ${unit}`) : '—'],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl bg-surface-2 px-3 py-2.5">
            <dt className="text-xs text-muted">{label}</dt>
            <dd className={cn('mt-0.5 font-semibold num', loss && 'text-danger')}>{value}</dd>
          </div>
        ))}
      </dl>
      {result && (result.position || result.cheaperThanPercent !== null || result.rank !== null) && (
        <p className="mt-3 text-center text-[13px] text-muted">
          {[
            result.position && `${t.report.position}: ${t.positions[result.position]}`,
            result.cheaperThanPercent !== null && t.report.cheaperThan(result.cheaperThanPercent),
            result.rank !== null && t.report.rank(result.rank),
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      )}
    </Card>
  );
}

function SourceBadge({ shop }: { shop: Shop }) {
  const Icon = shop.source === 'telegram' ? Send : ShoppingBag;
  return (
    <span className="inline-flex max-w-full items-center gap-1 text-xs text-muted">
      <Icon size={12} aria-hidden className="shrink-0" />
      <span className="truncate">{shop.sourceName ?? (shop.source === 'telegram' ? 'Telegram' : 'OLX')}</span>
    </span>
  );
}

/** Competitor listings with the highlighted "You" row (cards on phones). */
export function ShopsTable({ shops }: { shops: Shop[] }) {
  const { t } = useLanguage();
  const youRow = useRef<HTMLElement | null>(null);
  const [condition, setCondition] = useState<'all' | 'new' | 'used'>('all');
  const hasCondition = shops.some((s) => s.condition);
  const ordered = useMemo(() => shops.filter((s) => s.isYou || condition === 'all' || s.condition === condition), [shops, condition]);
  /** Brand · details, and the original price when it was converted to the product unit. */
  const meta = (shop: Shop) => [shop.brand, shop.details].filter(Boolean).join(' · ');
  const listed = (shop: Shop) =>
    shop.listedPrice && shop.unit && shop.listedPrice !== shop.price ? t.report.listed(groupDigits(shop.listedPrice), shop.unit) : null;

  useEffect(() => {
    // Bring the user's position into view inside the list (not the page).
    const el = youRow.current;
    const box = el?.closest('[data-shops-scroll]') as HTMLElement | null;
    if (el && box) box.scrollTop = el.offsetTop - box.clientHeight / 2;
  }, [ordered]);

  if (!shops.length) return null;
  return (
    <Card title={t.report.shops} action={<span className="text-xs text-subtle num">{shops.filter((s) => !s.isYou).length}</span>}>
      <p className="-mt-2 mb-3 text-xs text-muted">{t.report.shopsNote}</p>
      {hasCondition && (
        <div className="mb-3 flex gap-1.5" role="group" aria-label={t.report.shops}>
          {(['all', 'new', 'used'] as const).map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={condition === c}
              onClick={() => setCondition(c)}
              className={cn(
                'h-7 rounded-full border px-3 text-xs font-medium transition-colors',
                condition === c ? 'border-[#1c7f86] bg-[#1c7f86] text-white' : 'border-line-strong text-muted hover:text-ink',
              )}
            >
              {t.report.condition[c]}
            </button>
          ))}
        </div>
      )}
      <div data-shops-scroll className="scroll-thin relative max-h-[480px] overflow-y-auto rounded-xl border border-line">
        {/* phones: cards */}
        <ul className="divide-y divide-line md:hidden">
          {ordered.map((shop) => (
            <li
              key={shop.rank + shop.name + shop.price}
              ref={shop.isYou ? (el) => void (youRow.current = el) : undefined}
              className={cn('flex items-center gap-3 px-3 py-2.5', shop.isYou && 'bg-brand text-brand-ink')}
            >
              <span className={cn('w-7 shrink-0 text-xs num', shop.isYou ? 'text-brand-ink/80' : 'text-subtle')}>{shop.rank}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{shop.isYou ? t.report.you : shop.name}</p>
                {!shop.isYou && (
                  <>
                    {shop.title && <p className="truncate text-xs text-muted">{shop.title}</p>}
                    {meta(shop) && <p className="truncate text-xs text-subtle">{meta(shop)}</p>}
                    <SourceBadge shop={shop} />
                  </>
                )}
              </div>
              <span className="shrink-0 text-right text-sm font-semibold num">
                {groupDigits(shop.price)}
                {listed(shop) && <span className="block text-[11px] font-normal text-subtle">{listed(shop)}</span>}
              </span>
              {shop.url && (
                <a href={shop.url} target="_blank" rel="noopener noreferrer" aria-label={t.report.open} className="shrink-0 p-1.5 text-subtle hover:text-brand-text">
                  <ExternalLink size={15} />
                </a>
              )}
            </li>
          ))}
        </ul>
        {/* desktop: table */}
        <table className="hidden w-full text-sm md:table">
          <thead className="sticky top-0 z-10 bg-surface-2 text-left text-xs text-subtle">
            <tr>
              <th className="w-12 px-3 py-2 font-medium">#</th>
              <th className="px-3 py-2 font-medium">{t.report.shop}</th>
              <th className="px-3 py-2 font-medium">{t.report.listing}</th>
              <th className="px-3 py-2 text-right font-medium">{t.report.price}</th>
              <th className="px-3 py-2 font-medium">{t.report.source}</th>
            </tr>
          </thead>
          <tbody>
            {ordered.map((shop) => (
              <tr
                key={shop.rank + shop.name + shop.price}
                ref={shop.isYou ? (el) => void (youRow.current = el) : undefined}
                className={cn('border-t border-line', shop.isYou ? 'bg-brand font-semibold text-brand-ink' : 'hover:bg-surface-2/60')}
              >
                <td className="px-3 py-2 num">{shop.isYou ? '▶' : shop.rank}</td>
                <td className="max-w-[180px] truncate px-3 py-2">{shop.isYou ? t.report.you : shop.name}</td>
                <td className="max-w-[260px] px-3 py-2 text-muted">
                  <span className="block truncate">{shop.title ?? ''}</span>
                  {!shop.isYou && meta(shop) && <span className="block truncate text-xs text-subtle">{meta(shop)}</span>}
                </td>
                <td className="px-3 py-2 text-right font-semibold num">
                  {groupDigits(shop.price)}
                  {listed(shop) && <span className="block text-[11px] font-normal text-subtle">{listed(shop)}</span>}
                </td>
                <td className="px-3 py-2">
                  {shop.url ? (
                    <a href={shop.url} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-[180px] items-center gap-1.5 hover:text-brand-text">
                      <SourceBadge shop={shop} />
                      <ExternalLink size={12} className="shrink-0 text-subtle" aria-label={t.report.open} />
                    </a>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

export const fadeUp = {
  hidden: { opacity: 0, y: 10 },
  show: (i: number) => ({ opacity: 1, y: 0, transition: { delay: i * 0.05, duration: 0.4, ease: [0.22, 1, 0.36, 1] as const } }),
};
export const MotionBlock = motion.div;
