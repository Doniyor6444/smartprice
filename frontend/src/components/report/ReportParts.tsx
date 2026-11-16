import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, CircleCheck, CircleX, ExternalLink, Landmark, Send, ShoppingBag, Star, TriangleAlert } from 'lucide-react';
import { api, type Lever, type OfficialPrice, type Verdict, type BrandStats, type ExcludedShop, type PriceCheck, type Report, type Scenario, type Shop, type Warning } from '@/api';
import { useLanguage } from '@/contexts/LanguageContext';
import { cn } from '@/utils/cn';
import { groupDigits, money, orDash, percent, shortDate } from '@/utils/format';

export function Card({ children, className, title, action }: { children: ReactNode; className?: string; title?: ReactNode; action?: ReactNode }) {
  return (
    <section className={cn('rounded-3xl bg-surface p-4 shadow-card sm:p-6', className)}>
      {title && (
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>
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

const VERDICT_TONE = {
  profitable: { icon: CircleCheck, text: 'text-brand-text', bar: 'bg-brand' },
  thin: { icon: TriangleAlert, text: 'text-warn-ink', bar: 'bg-amber-400' },
  loss: { icon: CircleX, text: 'text-danger', bar: 'bg-danger' },
} as const;

/** The decision, before any figure: is this product worth selling at what the market pays. */
export function VerdictCard({ verdict }: { verdict?: Verdict | null }) {
  const { t } = useLanguage();
  if (!verdict) return null;
  const tone = VERDICT_TONE[verdict.status];
  const Icon = tone.icon;
  return (
    <section className="relative overflow-hidden rounded-3xl bg-surface p-5 pl-6 shadow-card sm:p-7 sm:pl-8">
      <span className={cn('absolute inset-y-0 left-0 w-1.5', tone.bar)} aria-hidden />
      <h2 className={cn('flex items-center gap-2 text-[28px] leading-none font-extrabold tracking-[-0.02em] sm:text-[36px]', tone.text)}>
        <Icon size={28} strokeWidth={2.4} aria-hidden />
        {verdict.title}
      </h2>
      <p className="mt-3 text-base leading-relaxed sm:text-[15px]">{verdict.text}</p>
      {verdict.offers !== null && <p className="mt-2 text-[13px] text-subtle">{t.report.verdictBasis(verdict.offers)}</p>}
    </section>
  );
}

/** What would raise the profit: each line carries its own arithmetic, the gain is shown where it is one figure. */
export function LeversCard({ levers }: { levers?: Lever[] }) {
  const { t } = useLanguage();
  if (!levers?.length) return null;
  return (
    <Card title={t.report.levers}>
      <ul className="divide-y divide-line">
        {levers.map((lever) => (
          <li key={lever.kind} className="py-3 first:pt-0 last:pb-0">
            <p className="text-[15px] leading-relaxed">{lever.text}</p>
            {lever.gainPerMonth !== null && lever.gainPerMonth > 0 && (
              <p className="mt-1.5 inline-block rounded-full bg-brand-soft px-2.5 py-1 text-[13px] font-semibold text-brand-text">
                {t.report.leverGain(money(lever.gainPerMonth, t))}
              </p>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}

/**
 * The answer first: the recommended price is the one mint block on the page (mint = your price).
 * Unit cost and the market figure sit under it as two plain columns.
 */
export function SummaryCards({ report, unit }: { report: Report; unit: string }) {
  const { t } = useLanguage();
  const { calculation: calc, market, recommendation: rec } = report;
  const facts = rec
    ? [
        [t.report.margin, percent(rec.marginPercent)],
        [t.report.profitPerUnit, groupDigits(rec.profitPerUnit)],
        [t.report.profitPerMonth, orDash(rec.profitPerMonth, groupDigits)],
        [t.report.breakEven, orDash(rec.breakEvenVolume, (v) => `${groupDigits(v)} ${unit}`)],
      ]
    : [];
  return (
    <div className="space-y-3 sm:space-y-4">
      {rec && (
        <section className="rounded-3xl bg-brand p-5 text-brand-ink shadow-[0_18px_40px_-18px_rgb(0_200_150/0.7)] sm:p-7">
          <h2 className="text-sm font-semibold">{t.report.recommended}</h2>
          <p className="mt-1 text-[48px] leading-none font-extrabold tracking-[-0.04em] num sm:text-[72px]">
            {groupDigits(rec.price)}
            <span className="ml-2 text-lg font-semibold tracking-normal sm:text-2xl">{t.meta.currency}</span>
          </p>
          <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-brand-ink/15 pt-4 text-sm sm:grid-cols-4">
            {facts.map(([label, value]) => (
              <div key={label}>
                <dt className="text-[13px] text-brand-ink/70">{label}</dt>
                <dd className="mt-0.5 text-base font-bold num">{value}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      <div className={cn('grid gap-3 sm:gap-4', market.stats && 'grid-cols-2')}>
        <section className="rounded-3xl bg-hero p-4 text-hero-ink shadow-card sm:p-6">
          <h2 className="text-[13px] text-hero-ink/70">{t.report.unitCost(unit)}</h2>
          <p className="mt-1 text-2xl leading-tight font-bold tracking-tight num sm:text-[32px]">{groupDigits(calc.unitCost)}</p>
          <p className="mt-2 text-xs leading-relaxed text-hero-ink/60 num">
            {t.report.variable} {groupDigits(calc.variablePerUnit)}
            <br />
            {t.report.fixed} {groupDigits(calc.fixedPerUnit)}
          </p>
        </section>
        {market.stats && (
          <section className="rounded-3xl bg-surface p-4 shadow-card sm:p-6">
            <h2 className="text-[13px] text-muted">{t.report.market(market.stats.count)}</h2>
            <p className="mt-1 text-2xl leading-tight font-bold tracking-tight num sm:text-[32px]">{groupDigits(market.stats.median)}</p>
            <p className="mt-2 text-xs leading-relaxed text-muted num">
              {t.report.min} {groupDigits(market.stats.min)}
              <br />
              {t.report.max} {groupDigits(market.stats.max)}
            </p>
          </section>
        )}
      </div>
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
        className="mt-4 h-2 w-full cursor-pointer appearance-none rounded-full touch-pan-y"
        style={{ background: `linear-gradient(to right, var(--brand-text) ${fill}%, var(--surface-3) ${fill}%)` }}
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
        <p className="mt-3 text-center text-[13px] leading-relaxed text-muted">
          {[
            result.position && `${t.report.position}: ${t.positions[result.position]}`,
            result.cheaperThanPercent !== null && t.report.cheaperThan(result.cheaperThanPercent),
            result.rank !== null && t.report.rank(result.rank),
          ]
            .filter(Boolean)
            .join(', ')}
        </p>
      )}
    </Card>
  );
}

/** Under a price that was restated for the product's unit: what the offer itself says ("36 000 / 50 kg"). */
function ListedPrice({ shop }: { shop: Shop }) {
  const { t } = useLanguage();
  if (shop.listedPrice === undefined) return null;
  return <span className="block text-[11px] font-normal text-subtle">{t.report.listedAs(groupDigits(shop.listedPrice), shop.unit ?? '')}</span>;
}

function SourceBadge({ shop }: { shop: Shop }) {
  // A marketplace offer is already named after its site: do not print the site twice.
  if (shop.sourceName && shop.name.toLowerCase() === shop.sourceName.toLowerCase()) return null;
  const Icon = shop.source === 'telegram' ? Send : ShoppingBag;
  return (
    <span className="inline-flex max-w-full items-center gap-1 text-xs text-muted">
      <Icon size={12} aria-hidden className="shrink-0" />
      <span className="truncate">{shop.sourceName ?? (shop.source === 'telegram' ? 'Telegram' : 'OLX')}</span>
    </span>
  );
}

/** Brand, condition and variant of one offer as small chips; nothing when the offer carries none. */
function Attributes({ shop, onBrand }: { shop: Shop; onBrand?: boolean }) {
  const { t } = useLanguage();
  const condition = shop.condition === 'new' ? t.report.conditionNew : shop.condition === 'used' ? t.report.conditionUsed : null;
  if (!shop.brand && !condition && !shop.details) return null;
  const chip = 'rounded-md px-1.5 py-0.5 text-[11px] leading-4';
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-1">
      {shop.brand && <span className={cn(chip, 'font-semibold', onBrand ? 'bg-black/10' : 'bg-brand-soft text-brand-text')}>{shop.brand}</span>}
      {condition && <span className={cn(chip, shop.condition === 'used' ? 'bg-warn-bg text-warn-ink' : 'bg-surface-3 text-muted')}>{condition}</span>}
      {shop.details && <span className="min-w-0 truncate text-xs text-muted">{shop.details}</span>}
    </span>
  );
}

/** The sentence that says what the market figures were computed from. */
export function MarketBasis({ text }: { text?: string }) {
  if (!text) return null;
  return <p className="px-1 text-sm leading-relaxed text-muted">{text}</p>;
}

/** The statistics committee's own figure for the product: the one number here that nobody advertised. */
export function OfficialNote({ official }: { official?: OfficialPrice | null }) {
  const { t } = useLanguage();
  if (!official) return null;
  return (
    <p className="flex items-start gap-3 rounded-2xl bg-surface p-4 text-sm leading-relaxed shadow-card">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-2 text-ink" aria-hidden>
        <Landmark size={17} />
      </span>
      <span className="min-w-0">
        <span className="block text-[13px] text-muted">{t.report.official}</span>
        <span className="block text-base font-bold whitespace-nowrap">
          {money(official.price, t)}
          {official.unit && <span className="font-semibold text-muted"> / {official.unit}</span>}
        </span>
        <span className="block text-[13px] text-muted">
          {[official.name, official.region, t.report.officialSource, shortDate(official.date)].filter(Boolean).join(', ')}
        </span>
      </span>
    </p>
  );
}

/** Lowest, typical and highest price per brand among the counted offers. */
export function BrandsCard({ brands }: { brands?: BrandStats[] }) {
  const { t } = useLanguage();
  if (!brands || brands.length < 2) return null;
  const top = Math.max(...brands.map((b) => b.max));
  return (
    <Card title={t.report.brands}>
      <ul className="space-y-3">
        {brands.map((brand) => (
          <li key={brand.name}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 truncate font-semibold">
                {brand.name} <span className="text-xs font-normal text-subtle">{t.report.brandCount(brand.count)}</span>
              </span>
              <span className="shrink-0 font-semibold num">{groupDigits(brand.median)}</span>
            </div>
            <div className="relative mt-1.5 h-1.5 rounded-full bg-surface-3" aria-hidden>
              <span
                className="absolute inset-y-0 rounded-full bg-brand"
                style={{ left: `${(brand.min / top) * 100}%`, width: `${Math.max(1.5, ((brand.max - brand.min) / top) * 100)}%` }}
              />
            </div>
            <div className="mt-1 flex justify-between text-xs text-muted num">
              <span>{t.report.min}: {groupDigits(brand.min)}</span>
              <span>{t.report.max}: {groupDigits(brand.max)}</span>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** Offers that were found but not counted, each with its reason; collapsed until asked for. */
export function ExcludedList({ excluded }: { excluded?: ExcludedShop[] }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  if (!excluded?.length) return null;
  return (
    <Card
      title={t.report.excluded(excluded.length)}
      action={
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="text-xs font-medium text-brand-text hover:underline">
          {open ? t.report.hide : t.report.show}
        </button>
      }
    >
      {open && (
        <ul className="scroll-thin max-h-[360px] divide-y divide-line overflow-y-auto rounded-xl border border-line">
          {excluded.map((shop, index) => (
            <li key={index + shop.name + shop.price} className="flex items-center gap-3 px-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{shop.name}</p>
                {shop.title && <p className="truncate text-xs text-muted">{shop.title}</p>}
                <Attributes shop={shop} />
                <p className="mt-0.5 text-xs text-warn-ink">{shop.reasonText}</p>
              </div>
              <span className="shrink-0 text-sm font-semibold text-muted num">{groupDigits(shop.price)}</span>
              {shop.url && (
                <a href={shop.url} target="_blank" rel="noopener noreferrer" aria-label={t.report.open} className="shrink-0 p-1.5 text-subtle hover:text-brand-text">
                  <ExternalLink size={15} />
                </a>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** Competitor listings with the highlighted "You" row (cards on phones). */
export function ShopsTable({ shops }: { shops: Shop[] }) {
  const { t } = useLanguage();
  const youRow = useRef<HTMLElement | null>(null);
  const ordered = useMemo(() => shops, [shops]);

  useEffect(() => {
    // Bring the user's position into view inside the list (not the page).
    const el = youRow.current;
    const box = el?.closest('[data-shops-scroll]') as HTMLElement | null;
    if (el && box) box.scrollTop = el.offsetTop - box.clientHeight / 2;
  }, [ordered]);

  if (!shops.length) return null;
  return (
    <Card title={t.report.shops} action={<span className="text-xs text-subtle num">{shops.filter((s) => !s.isYou).length}</span>}>
      <div data-shops-scroll className="scroll-thin relative max-h-[480px] overflow-y-auto rounded-xl border border-line">
        {/* phones: cards */}
        <ul className="divide-y divide-line md:hidden">
          {ordered.map((shop) => (
            <li
              key={shop.rank + shop.name + shop.price}
              ref={shop.isYou ? (el) => void (youRow.current = el) : undefined}
              className={cn('flex items-center gap-3 px-3 py-3', shop.isYou && 'bg-brand text-brand-ink')}
            >
              <span className={cn('w-7 shrink-0 text-xs num', shop.isYou ? 'text-brand-ink/80' : 'text-subtle')}>{shop.rank}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{shop.isYou ? t.report.you : shop.name}</p>
                {!shop.isYou && (
                  <>
                    {shop.title && <p className="truncate text-xs text-muted">{shop.title}</p>}
                    <Attributes shop={shop} />
                    <SourceBadge shop={shop} />
                  </>
                )}
              </div>
              <span className="shrink-0 text-right text-sm font-semibold num">
                {groupDigits(shop.price)}
                <ListedPrice shop={shop} />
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
                className={cn('border-t border-line', shop.isYou ? 'bg-brand font-semibold text-brand-ink' : 'hover:bg-surface-2')}
              >
                <td className="px-3 py-2 num">{shop.isYou ? '▶' : shop.rank}</td>
                <td className="max-w-[180px] truncate px-3 py-2">{shop.isYou ? t.report.you : shop.name}</td>
                <td className="max-w-[300px] px-3 py-2">
                  <p className="truncate text-muted">{shop.title ?? ''}</p>
                  {!shop.isYou && <Attributes shop={shop} />}
                </td>
                <td className="px-3 py-2 text-right font-semibold num">
                  {groupDigits(shop.price)}
                  <ListedPrice shop={shop} />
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
