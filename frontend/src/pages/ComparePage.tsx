/**
 * Comparison with the monitored market (FRONTEND_GUIDE §3.8a, FRONTEND_API "Solishtirish").
 * Story order from FRONTEND_DESIGN §6: recommendation → monthly chart → "my price" slider →
 * price table → profit curve → cost ring → legal check (confirmed monopolists only).
 * No AI here: every number comes from the backend calculation.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { AlertTriangle, ArrowLeft, Check, ChevronRight, Info, RefreshCw, RotateCcw, Scale, Search, Sparkles } from 'lucide-react';
import { api, ApiFailure, type Comparison, type ComparisonCheck, type ComparisonRow, type MonitoredProduct } from '@/api';
import { ChangeBadge, formatPercent } from '@/components/charts/ChangeBadge';
import { compactSum, LineChart, monthLabels } from '@/components/charts/LineChart';
import { CostRing, PriceSlider, ProfitCurve } from '@/components/compare/CompareParts';
import { Card } from '@/components/report/ReportParts';
import { Button } from '@/components/ui/Button';
import { Segmented, Skeleton } from '@/components/ui/Controls';
import { Dialog } from '@/components/ui/Dialog';
import { useLanguage } from '@/contexts/LanguageContext';
import { useToast } from '@/contexts/ToastContext';
import { cn } from '@/utils/cn';
import { groupDigits } from '@/utils/format';

const PERIODS = ['4', '6', '12'] as const;
type Period = (typeof PERIODS)[number];
const BRAND = 'var(--color-brand-text)';
const MUTED = 'var(--color-muted)';
const INK = 'var(--color-ink)';
const SUBTLE = 'var(--color-subtle)';

const money = (v: number | null | undefined) => (v == null ? '—' : `${groupDigits(v)} so'm`);
const pct = (v: number | null | undefined, signed = true) => (v == null ? '—' : formatPercent(v, signed));

export function ComparePage() {
  const { id = '' } = useParams();
  const { t } = useLanguage();
  const notify = useToast();
  const [months, setMonths] = useState<Period>('4');
  const [data, setData] = useState<Comparison | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [picking, setPicking] = useState(false);
  const request = useRef(0);

  const load = (m: Period = months) => {
    const n = ++request.current;
    setLoading(true);
    setError(null);
    api()
      .getComparison(id, Number(m))
      .then((d) => n === request.current && setData(d))
      .catch((e) => n === request.current && setError(e))
      .finally(() => n === request.current && setLoading(false));
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => load(months), [id, months]);

  /** PUT/DELETE answer with a fresh 4-month comparison. */
  const applyBenchmark = async (action: () => Promise<Comparison>) => {
    try {
      const d = await action();
      setMonths('4');
      setData(d);
      setPicking(false);
    } catch (e) {
      notify(e instanceof ApiFailure ? e.message : t.toast.error, 'error');
    }
  };

  const c = t.compare;
  if (error && !data)
    return (
      <Shell id={id}>
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-line bg-surface py-14 text-center">
          <p className="text-sm text-muted">{error instanceof ApiFailure ? error.message : t.toast.error}</p>
          <Button variant="outline" icon={<RefreshCw size={15} />} onClick={() => load()}>
            {t.common.retry}
          </Button>
        </div>
      </Shell>
    );
  if (!data)
    return (
      <Shell id={id}>
        <div className="space-y-4" aria-busy>
          <Skeleton className="h-8 w-72" />
          <Skeleton className="h-36 w-full rounded-2xl" />
          <Skeleton className="h-72 w-full rounded-2xl" />
        </div>
      </Shell>
    );

  const hasCosts = data.rows.length > 0;
  return (
    <Shell id={id}>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-brand-text uppercase">
            <Scale size={14} aria-hidden /> {c.title}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">{data.product.name}</h1>
          <BenchmarkChip data={data} onChange={() => setPicking(true)} onReset={() => applyBenchmark(() => api().resetBenchmark(id))} />
        </div>
        <Segmented<Period> label={t.monitoring.period} value={months} onChange={setMonths} options={PERIODS.map((p) => ({ value: p, label: t.monitoring.months(Number(p)) }))} />
      </header>

      {data.warnings.length > 0 && (
        <ul className="space-y-1.5">
          {data.warnings.map((w) => (
            <li key={w.code} className="flex items-start gap-2 rounded-xl bg-warn-bg px-3.5 py-2.5 text-[13px] text-warn-ink">
              <Info size={15} className="mt-px shrink-0" aria-hidden />
              <span className="flex-1">{w.message}</span>
              {w.code === 'BENCHMARK_NOT_FOUND' && (
                <button type="button" onClick={() => setPicking(true)} className="font-semibold underline-offset-2 hover:underline">
                  {c.pick}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      <div className={cn('space-y-4 transition-opacity', loading && 'opacity-60')}>
        {data.recommendation ? <RecommendationCard rec={data.recommendation} /> : !hasCosts && <NoCosts id={id} />}
        <MonthlyChart data={data} />
        {hasCosts && <MyPrice id={id} data={data} />}
        {hasCosts && <RowsTable rows={data.rows} />}
        {data.curve.length > 1 && (
          <Card title={c.curveTitle}>
            <ProfitCurve
              ariaLabel={c.curveTitle}
              points={data.curve.map((p) => ({ price: p.price, profit: p.profitPerMonth ?? p.profitPerUnit, isLoss: p.isLoss }))}
              marker={data.recommendation ? { price: data.recommendation.price, label: c.recommended } : undefined}
              summary={data.breakEvenPrice != null ? c.curveSummary(money(data.breakEvenPrice)) : undefined}
            />
          </Card>
        )}
        {data.cost && <CostBlock cost={data.cost} />}
        {data.legal?.applies && <LegalBlock legal={data.legal} />}
      </div>

      <BenchmarkPicker
        open={picking}
        current={data.benchmark?.id ?? null}
        onClose={() => setPicking(false)}
        onPick={(mid) => applyBenchmark(() => api().setBenchmark(id, mid))}
      />
    </Shell>
  );
}

function Shell({ id, children }: { id: string; children: React.ReactNode }) {
  const { t } = useLanguage();
  return (
    <div className="scroll-thin flex-1 overflow-y-auto">
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: 'easeOut' }}
        className="mx-auto w-full max-w-[1120px] space-y-4 px-4 py-6 pb-[calc(env(safe-area-inset-bottom)+2rem)] sm:px-6 sm:py-8"
      >
        <Link to={`/p/${id}/report`} className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
          <ArrowLeft size={15} aria-hidden /> {t.common.back}
        </Link>
        {children}
      </motion.div>
    </div>
  );
}

function BenchmarkChip({ data, onChange, onReset }: { data: Comparison; onChange: () => void; onReset: () => void }) {
  const { t } = useLanguage();
  const c = t.compare;
  const b = data.benchmark;
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 text-[13px]">
      <span className="text-muted">{c.against}:</span>
      <button type="button" onClick={onChange} className="inline-flex items-center gap-1.5 rounded-full bg-surface-2 px-3 py-1 font-medium hover:bg-surface-3">
        {b ? (
          <>
            {b.name} <span className="text-muted">· {b.source === 'auto' ? c.auto : c.manual}</span>
          </>
        ) : (
          <span className="text-muted">{c.none}</span>
        )}
        <ChevronRight size={14} className="text-subtle" aria-hidden />
      </button>
      {b?.source === 'manual' && (
        <button type="button" onClick={onReset} className="inline-flex items-center gap-1 text-muted hover:text-ink">
          <RotateCcw size={13} aria-hidden /> {c.backToAuto}
        </button>
      )}
    </div>
  );
}

function RecommendationCard({ rec }: { rec: NonNullable<Comparison['recommendation']> }) {
  const { t } = useLanguage();
  const c = t.compare;
  return (
    <section className="overflow-hidden rounded-2xl bg-ink p-5 text-white shadow-card sm:p-6 dark:bg-surface-2">
      <p className="flex items-center gap-1.5 text-[13px] font-medium text-white/70">
        <Sparkles size={14} className="text-brand" aria-hidden /> {c.recommended} · {c.basis[rec.basis]}
      </p>
      <p className="mt-1 text-[40px] leading-none font-bold tracking-[-0.02em] num sm:text-[48px]">
        {groupDigits(rec.price)} <span className="text-lg font-medium text-white/60">so'm</span>
      </p>
      <p className="mt-3 max-w-2xl text-[14.5px] leading-relaxed text-white/80">{rec.summary}</p>
      <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-4">
        <Stat label={c.perUnit} value={money(rec.profitPerUnit)} />
        <Stat label={c.perMonth} value={rec.profitPerMonth != null ? money(rec.profitPerMonth) : c.perMonthUnknown} />
        <Stat label={c.margin} value={pct(rec.marginPercent, false)} />
        <Stat label={c.vsMarket} value={pct(rec.vsMarketPercent)} />
      </dl>
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[12px] text-white/55">{label}</dt>
      <dd className="mt-0.5 font-semibold num">{value}</dd>
    </div>
  );
}

function NoCosts({ id }: { id: string }) {
  const { t } = useLanguage();
  return (
    <div className="flex flex-col items-start gap-3 rounded-2xl border border-dashed border-line-strong bg-surface p-5 sm:flex-row sm:items-center">
      <Info size={18} className="shrink-0 text-brand-text" aria-hidden />
      <p className="flex-1 text-sm text-muted">{t.compare.noCosts}</p>
      <Link to={`/p/${id}`} className="rounded-xl border border-line-strong px-4 py-2 text-sm font-medium hover:bg-surface-2">
        {t.compare.toChat}
      </Link>
    </div>
  );
}

function MonthlyChart({ data }: { data: Comparison }) {
  const { t } = useLanguage();
  const c = t.compare;
  const median = data.market.map((m) => m?.median ?? null);
  const known = median.filter((v): v is number => v != null);
  const change = known.length > 1 ? ((known[known.length - 1] - known[0]) / known[0]) * 100 : null;
  const refs = [
    ...(data.cost ? [{ key: 'cost', label: c.yourCost, value: data.cost.unitCost, color: SUBTLE, dashed: true }] : []),
    ...(data.recommendation ? [{ key: 'rec', label: c.recommended, value: data.recommendation.price, color: BRAND }] : []),
  ];
  const nothing = !known.length && !data.official.some((v) => v != null);
  return (
    <Card title={c.chartTitle}>
      {nothing ? (
        <p className="py-10 text-center text-sm text-muted">{t.monitoring.noData}</p>
      ) : (
        <LineChart
          ariaLabel={c.chartTitle}
          labels={monthLabels(data.months)}
          series={[
            ...(known.length ? [{ key: 'median', label: c.marketMedian, values: median, color: MUTED, width: 1.5 }] : []),
            ...(data.official.some((v) => v != null) ? [{ key: 'official', label: c.official, values: data.official, color: INK, dashed: true }] : []),
          ]}
          band={known.length ? { label: c.marketRange, min: data.market.map((m) => m?.min ?? null), max: data.market.map((m) => m?.max ?? null), color: 'var(--color-muted)' } : undefined}
          refs={refs}
          format={(v) => compactSum(v)}
          summary={change != null && Math.abs(change) >= 0.05 ? (change > 0 ? c.summaryUp : c.summaryDown)(formatPercent(Math.abs(change))) : undefined}
        />
      )}
    </Card>
  );
}

function MyPrice({ id, data }: { id: string; data: Comparison }) {
  const { t } = useLanguage();
  const c = t.compare;
  const prices = data.rows.map((r) => r.price);
  const min = Math.floor(Math.min(...prices) * 0.8);
  const max = Math.ceil(Math.max(...prices) * 1.15);
  const [price, setPrice] = useState(data.recommendation?.price ?? prices[Math.floor(prices.length / 2)]);
  const [result, setResult] = useState<ComparisonCheck | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  // 250 ms debounce (FRONTEND_HANDOFF §7: rate limit).
  useEffect(() => {
    let alive = true;
    const timer = setTimeout(() => {
      api()
        .checkComparison(id, price)
        .then((r) => alive && (setResult(r), setFailed(null)))
        .catch((e) => alive && setFailed(e instanceof ApiFailure ? e.message : t.toast.error));
    }, 250);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [id, price, t]);

  const median = [...data.market].reverse().find(Boolean)?.median;
  const official = [...data.official].reverse().find((v) => v != null);
  const marks = useMemo(
    () =>
      [
        data.breakEvenPrice != null && { value: data.breakEvenPrice, label: c.breakEven },
        median != null && { value: median, label: c.marketMedian },
        official != null && { value: official, label: c.official },
      ].filter((m): m is { value: number; label: string } => !!m && m.value >= min && m.value <= max),
    [data.breakEvenPrice, median, official, min, max, c],
  );

  return (
    <Card title={c.sliderTitle} action={<span className="text-xs text-muted">{c.sliderHint}</span>}>
      <PriceSlider value={price} min={min} max={max} onChange={setPrice} marks={marks} breakEven={data.breakEvenPrice} label={c.sliderTitle} />
      {failed ? (
        <p className="text-sm text-danger">{failed}</p>
      ) : (
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            [c.margin, pct(result?.marginPercent, false), result?.isLoss],
            [c.perUnit, money(result?.profitPerUnit), result?.isLoss],
            [c.perMonth, result?.profitPerMonth != null ? money(result.profitPerMonth) : '—', result?.isLoss],
            [c.vsMarket, pct(result?.vsMarketPercent), false],
          ].map(([label, value, loss]) => (
            <div key={label as string} className="rounded-xl bg-surface-2 px-3 py-2.5">
              <dt className="text-[12px] text-muted">{label}</dt>
              <dd className={cn('mt-0.5 text-[17px] font-semibold num transition-colors duration-150', loss ? 'text-danger' : 'text-ink')}>{value as string}</dd>
            </div>
          ))}
        </dl>
      )}
      {result?.legal?.applies && result.legal.signals.length > 0 && (
        <ul className="mt-3 space-y-1.5">
          {result.legal.signals.map((s) => (
            <li key={s.code} className="flex items-start gap-2 rounded-xl bg-warn-bg px-3 py-2 text-[13px] text-warn-ink">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden />
              {s.message}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function RowsTable({ rows }: { rows: ComparisonRow[] }) {
  const { t } = useLanguage();
  const c = t.compare;
  return (
    <Card title={c.rowsTitle}>
      {/* desktop table */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-[13.5px]">
          <thead className="text-left text-xs text-subtle">
            <tr className="border-b border-line">
              <th className="py-2 pr-3 font-medium" />
              <th className="py-2 pr-3 text-right font-medium">{c.price}</th>
              <th className="py-2 pr-3 text-right font-medium">{c.margin}</th>
              <th className="py-2 pr-3 text-right font-medium">{c.perUnit}</th>
              <th className="py-2 pr-3 text-right font-medium">{c.perMonth}</th>
              <th className="py-2 pr-3 text-right font-medium">{c.vsMarket}</th>
              <th className="py-2 text-right font-medium">{c.vsOfficial}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key ?? r.label} className={cn('border-b border-line last:border-0', r.key === 'SCENARIO_RECOMMENDED' && 'bg-brand-soft')}>
                <td className="py-2.5 pr-3 font-medium">
                  {r.key === 'SCENARIO_RECOMMENDED' && <Check size={14} className="mr-1 inline text-brand-text" aria-hidden />}
                  {r.label}
                </td>
                <td className="py-2.5 pr-3 text-right font-semibold num">{groupDigits(r.price)}</td>
                <td className={cn('py-2.5 pr-3 text-right num', r.isLoss && 'text-danger')}>{pct(r.marginPercent, false)}</td>
                <td className={cn('py-2.5 pr-3 text-right num', r.isLoss && 'text-danger')}>{groupDigits(r.profitPerUnit)}</td>
                <td className={cn('py-2.5 pr-3 text-right num', r.isLoss && 'text-danger')}>{r.profitPerMonth != null ? groupDigits(r.profitPerMonth) : '—'}</td>
                <td className="py-2.5 pr-3 text-right">
                  <ChangeBadge value={r.vsMarketPercent} className="text-[13px]" />
                </td>
                <td className="py-2.5 text-right">
                  <ChangeBadge value={r.vsOfficialPercent} className="text-[13px]" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {/* phone: cards */}
      <ul className="space-y-2 md:hidden">
        {rows.map((r) => (
          <li key={r.key ?? r.label} className={cn('rounded-xl border border-line p-3', r.key === 'SCENARIO_RECOMMENDED' && 'border-transparent bg-brand-soft')}>
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-medium">{r.label}</span>
              <span className="text-lg font-semibold num">{groupDigits(r.price)}</span>
            </div>
            <div className={cn('mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted', r.isLoss && 'text-danger')}>
              <span>
                {c.margin}: {pct(r.marginPercent, false)}
              </span>
              <span>
                {c.perUnit}: {groupDigits(r.profitPerUnit)}
              </span>
              {r.vsMarketPercent != null && (
                <span>
                  {c.vsMarket}: {pct(r.vsMarketPercent)}
                </span>
              )}
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function CostBlock({ cost }: { cost: NonNullable<Comparison['cost']> }) {
  const { t } = useLanguage();
  const c = t.compare;
  return (
    <Card title={c.costTitle}>
      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <CostRing totalLabel={c.fullCost} total={cost.fullCost} slices={cost.groups.map((g) => ({ label: g.label, value: g.amountPerUnit, percent: g.percent }))} />
        <dl className="space-y-2 text-sm">
          {[
            [c.productionCost, cost.productionCost],
            [c.periodExpenses, cost.periodExpenses],
            [c.financialExpenses, cost.financialExpenses],
          ].map(([label, v]) => (
            <div key={label as string} className="flex justify-between gap-3 border-b border-line pb-2">
              <dt className="text-muted">{label}</dt>
              <dd className="font-medium num">{money(v as number)}</dd>
            </div>
          ))}
          <div className="flex justify-between gap-3 pt-1">
            <dt className="font-semibold">{c.fullCost}</dt>
            <dd className="font-semibold num">{money(cost.fullCost)}</dd>
          </div>
        </dl>
      </div>
      {cost.excluded.length > 0 && (
        <div className="mt-5 rounded-xl bg-surface-2 p-3.5">
          <p className="mb-2 text-[13px] font-medium">{c.excluded}</p>
          <ul className="space-y-1.5 text-[13px]">
            {cost.excluded.map((e) => (
              <li key={e.name + e.point} className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  {e.name} <span className="ml-1 rounded-full bg-surface px-2 py-0.5 text-[11px] text-muted">{c.excludedPoint(e.point)}</span>
                </span>
                <span className="num">{money(e.amountPerUnit)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

function LegalBlock({ legal }: { legal: NonNullable<Comparison['legal']> }) {
  const { t } = useLanguage();
  const c = t.compare;
  return (
    <section className="rounded-2xl bg-warn-bg p-4 text-warn-ink sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold">
          <Scale size={16} aria-hidden /> {c.legalTitle}
        </h2>
        <span className="text-sm">
          {c.profitability}: <b className="num">{pct(legal.profitabilityPercent, false)}</b>
        </span>
      </div>
      <ul className="mt-3 space-y-2.5">
        {legal.signals.map((s) => (
          <li key={s.code} className="flex items-start gap-2.5 text-[13.5px]">
            {s.severity === 'warning' ? <AlertTriangle size={15} className="mt-0.5 shrink-0" aria-hidden /> : <Info size={15} className="mt-0.5 shrink-0" aria-hidden />}
            <div className="min-w-0">
              <p>{s.message}</p>
              {s.unjustifiedIncomePerMonth != null && <p className="mt-0.5 font-semibold">{c.possibleIncome(`${compactSum(s.unjustifiedIncomePerMonth)} so'm`)}</p>}
              {s.possibleFinePerMonth != null && <p className="font-semibold">{c.possibleFine(`${compactSum(s.possibleFinePerMonth)} so'm`)}</p>}
              <div className="mt-1 flex flex-wrap gap-1">
                {s.clauses.map((cl) => (
                  <span key={cl} className="rounded-full bg-surface/60 px-2 py-0.5 text-[11px]">
                    {c.clause(cl)}
                  </span>
                ))}
              </div>
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-4 border-t border-warn-ink/15 pt-3 text-xs">{c.legalNote}</p>
    </section>
  );
}

function BenchmarkPicker({ open, current, onClose, onPick }: { open: boolean; current: string | null; onClose: () => void; onPick: (id: string | null) => void }) {
  const { t } = useLanguage();
  const c = t.compare;
  const [q, setQ] = useState('');
  const [items, setItems] = useState<MonitoredProduct[] | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    const timer = setTimeout(() => {
      api()
        .getMonitoringProducts({ q: q.trim() || undefined, pageSize: 30 })
        .then((r) => alive && setItems(r.products))
        .catch(() => alive && setItems([]));
    }, 250);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [open, q]);

  const pick = async (id: string | null) => {
    setBusy(true);
    await onPick(id);
    setBusy(false);
  };

  return (
    <Dialog open={open} onClose={onClose} title={c.pickTitle} closeLabel={t.common.close}>
      <div className="relative">
        <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-subtle" aria-hidden />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={c.pickSearch}
          aria-label={c.pickSearch}
          autoFocus
          className="h-11 w-full rounded-xl border border-line-strong bg-surface pr-3 pl-9 text-sm outline-none focus:border-brand-text"
        />
      </div>
      <ul className={cn('scroll-thin mt-3 max-h-[50vh] space-y-1 overflow-y-auto', busy && 'pointer-events-none opacity-60')}>
        {items == null
          ? Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-12 w-full rounded-xl" />)
          : items.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => pick(p.id)}
                  className={cn('flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-surface-2', current === p.id && 'bg-brand-soft')}
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{p.name}</span>
                    <span className="block text-xs text-muted">{p.unit}</span>
                  </span>
                  <span className="text-sm text-muted num">{p.price ? groupDigits(p.price.median) : p.officialPrice != null ? groupDigits(p.officialPrice) : '—'}</span>
                </button>
              </li>
            ))}
      </ul>
      <button type="button" onClick={() => pick(null)} className="mt-3 text-[13px] text-muted hover:text-ink">
        {c.pickNone}
      </button>
    </Dialog>
  );
}
