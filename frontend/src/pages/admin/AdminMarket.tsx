/**
 * Anonymous market of ordinary sellers (ADMIN_API §6, FRONTEND_GUIDE regulator "Bozor"):
 * category price index, biggest risers / fallers, sellers by region, platform cost vs market.
 * No seller name, STIR or single-seller price anywhere: the API does not return them.
 */
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, ArrowRight, Boxes, Store, TrendingDown, TrendingUp, Users } from 'lucide-react';
import { adminApi, type MarketMover } from '@/api/admin';
import { ChangeBadge, formatPercent } from '@/components/charts/ChangeBadge';
import { compactSum, LineChart, monthLabels } from '@/components/charts/LineChart';
import { Segmented } from '@/components/ui/Controls';
import { useLanguage } from '@/contexts/LanguageContext';
import { useQuery } from '@/hooks/useQuery';
import { cn } from '@/utils/cn';
import { groupDigits } from '@/utils/format';
import { DataTable, EmptyState, ErrorState, PageHead, Panel, PeriodPicker, StatCard, TableSkeleton, TEAL, type Period } from './ui';

/** FRONTEND_DESIGN §2: at most six lines on one chart, in this order. */
const PALETTE = ['#0a8f6c', '#3b6fd4', '#c98a12', '#8a5cd1', '#d4573b', '#4b9bb0'];
const MAX_LINES = 6;

export function AdminMarket() {
  const { t } = useLanguage();
  const m = t.admin.market;
  const [months, setMonths] = useState<Period>('4');
  const q = useQuery(`market${months}`, () => adminApi.marketOverview(Number(months)));
  const d = q.data;
  const [shown, setShown] = useState<string[] | null>(null);

  // Default selection: the categories that moved most in the period.
  useEffect(() => {
    if (!d || shown) return;
    setShown(
      [...d.categories]
        .sort((a, b) => Math.abs(b.changePercent ?? 0) - Math.abs(a.changePercent ?? 0))
        .slice(0, 4)
        .map((c) => c.id),
    );
  }, [d, shown]);

  const toggle = (id: string) =>
    setShown((list) => {
      const cur = list ?? [];
      if (cur.includes(id)) return cur.filter((x) => x !== id);
      return cur.length >= MAX_LINES ? [...cur.slice(1), id] : [...cur, id];
    });

  if (q.error && !d)
    return (
      <>
        <PageHead title={m.title} sub={m.sub} />
        <Panel>
          <ErrorState error={q.error} onRetry={q.reload} />
        </Panel>
      </>
    );

  const sel = shown ?? [];
  const colorOf = (id: string) => PALETTE[sel.indexOf(id) % PALETTE.length];
  const labels = d ? monthLabels(d.months) : [];
  const maxRegion = Math.max(1, ...(d?.regions.map((r) => r.sellers) ?? []));
  const maxBench = Math.max(1, ...(d?.platform.benchmarks.flatMap((b) => [b.medianUnitCost, b.marketMedian ?? 0]) ?? []));

  return (
    <>
      <PageHead title={m.title} sub={m.sub} action={<PeriodPicker value={months} onChange={setMonths} />} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard index={0} label={m.sellers} value={d ? groupDigits(d.sellers) : '…'} icon={<Store size={18} />} />
        <StatCard index={1} label={m.products} value={d ? groupDigits(d.products) : '…'} icon={<Boxes size={18} />} />
        <StatCard index={2} label={m.platformSellers} value={d ? groupDigits(d.platform.sellers) : '…'} icon={<Users size={18} />} />
        <StatCard index={3} label={m.platformProducts} value={d ? groupDigits(d.platform.products) : '…'} icon={<Boxes size={18} />} />
      </div>

      {!d ? (
        <TableSkeleton rows={6} />
      ) : (
        <div className={cn('space-y-5 transition-opacity', q.loading && 'opacity-60')}>
          <Panel title={m.index} action={<span className="text-xs text-muted">{m.indexHint}</span>}>
            <div className="grid gap-5 xl:grid-cols-[1.5fr_1fr]">
              <div>
                {sel.length ? (
                  <LineChart
                    height={280}
                    ariaLabel={m.index}
                    labels={labels}
                    series={d.categories.filter((c) => sel.includes(c.id)).map((c) => ({ key: c.id, label: c.name, values: c.index, color: colorOf(c.id), width: 2 }))}
                    refs={[{ key: 'base', label: '100', value: 100, color: 'var(--color-subtle)', dashed: true }]}
                    format={(v) => v.toFixed(v % 1 ? 1 : 0).replace('.', ',')}
                  />
                ) : (
                  <EmptyState text={m.indexHint} />
                )}
              </div>
              <div className="scroll-thin max-h-[340px] overflow-y-auto rounded-xl border border-line">
                <table className="w-full text-[13px]">
                  <thead className="sticky top-0 bg-surface-2 text-left text-xs text-subtle">
                    <tr>
                      <th className="px-3 py-2 font-medium">{m.category}</th>
                      <th className="px-3 py-2 text-right font-medium">{m.change}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...d.categories]
                      .sort((a, b) => (b.changePercent ?? -1e9) - (a.changePercent ?? -1e9))
                      .map((c) => {
                        const on = sel.includes(c.id);
                        return (
                          <tr key={c.id} className="border-t border-line">
                            <td className="px-3 py-1.5">
                              <button type="button" aria-pressed={on} onClick={() => toggle(c.id)} className="flex items-center gap-2 text-left hover:text-ink">
                                <span
                                  className={cn('size-3 shrink-0 rounded-[4px] border', on ? 'border-transparent' : 'border-line-strong')}
                                  style={on ? { background: colorOf(c.id) } : undefined}
                                  aria-hidden
                                />
                                <span className={cn(!on && 'text-muted')}>{c.name}</span>
                              </button>
                            </td>
                            <td className="px-3 py-1.5 text-right">
                              <ChangeBadge value={c.changePercent} className="text-[12.5px]" />
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            </div>
          </Panel>

          <div className="grid gap-5 lg:grid-cols-2">
            <Movers title={m.rising} icon={<TrendingUp size={16} className="text-danger" />} items={d.rising} />
            <Movers title={m.falling} icon={<TrendingDown size={16} className="text-brand-text" />} items={d.falling} />
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <Panel title={m.regions}>
              {d.regions.length === 0 ? (
                <EmptyState text={t.admin.noData} />
              ) : (
                <ul className="space-y-2" aria-label={m.regions}>
                  {[...d.regions]
                    .sort((a, b) => b.sellers - a.sellers)
                    .map((r, i) => (
                      <li key={r.region} className="grid grid-cols-[140px_1fr_36px] items-center gap-3 text-[13px]">
                        <span className="truncate text-muted" title={r.region}>
                          {r.region}
                        </span>
                        <span className="h-2.5 overflow-hidden rounded-full bg-surface-2">
                          <motion.span
                            className="block h-full rounded-full"
                            style={{ background: TEAL }}
                            initial={{ width: 0 }}
                            animate={{ width: `${(r.sellers / maxRegion) * 100}%` }}
                            transition={{ delay: Math.min(i, 8) * 0.03, duration: 0.4, ease: 'easeOut' }}
                          />
                        </span>
                        <span className="text-right font-semibold num">{r.sellers}</span>
                      </li>
                    ))}
                </ul>
              )}
            </Panel>

            <Panel title={m.platform}>
              {d.platform.benchmarks.length === 0 ? (
                <EmptyState text={t.admin.noData} />
              ) : (
                <>
                  <ul className="space-y-3">
                    {d.platform.benchmarks.map((b) => (
                      <li key={b.id} className="text-[13px]">
                        <div className="mb-1 flex items-baseline justify-between gap-2">
                          <span className="truncate font-medium">{b.name}</span>
                          <span className="shrink-0 text-xs text-muted">{t.monitoring.sellers(b.sellers)}</span>
                        </div>
                        <Bar value={b.medianUnitCost} max={maxBench} color={TEAL} label={m.medianCost} />
                        {b.marketMedian != null && <Bar value={b.marketMedian} max={maxBench} color="var(--color-muted)" label={m.marketMedian} />}
                      </li>
                    ))}
                  </ul>
                  <ul className="mt-3 flex gap-4 text-xs text-muted">
                    <li className="flex items-center gap-1.5">
                      <span className="size-2.5 rounded-sm" style={{ background: TEAL }} /> {m.medianCost}
                    </li>
                    <li className="flex items-center gap-1.5">
                      <span className="size-2.5 rounded-sm bg-muted" /> {m.marketMedian}
                    </li>
                  </ul>
                </>
              )}
            </Panel>
          </div>
        </div>
      )}
    </>
  );
}

function Bar({ value, max, color, label }: { value: number; max: number; color: string; label: string }) {
  return (
    <div className="mt-1 grid grid-cols-[1fr_84px] items-center gap-2" title={label}>
      <span className="h-2 overflow-hidden rounded-full bg-surface-2">
        <span className="block h-full rounded-full" style={{ width: `${(value / max) * 100}%`, background: color }} />
      </span>
      <span className="text-right text-xs num">{groupDigits(value)}</span>
    </div>
  );
}

function Movers({ title, icon, items }: { title: string; icon: React.ReactNode; items: MarketMover[] }) {
  const { t } = useLanguage();
  return (
    <Panel title={<span className="flex items-center gap-2">{icon}{title}</span>}>
      {items.length === 0 ? (
        <EmptyState text={t.admin.market.none} />
      ) : (
        <ul className="divide-y divide-line">
          {items.map((p) => (
            <li key={p.id}>
              <Link to={`/admin/market/products/${encodeURIComponent(p.id)}`} className="flex items-center gap-3 py-2.5 text-[13.5px] hover:text-[#1c7f86]">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{p.name}</span>
                  <span className="flex items-center gap-1.5 text-xs text-muted num">
                    {groupDigits(p.from)} <ArrowRight size={11} aria-hidden /> {groupDigits(p.to)}
                    <span className="text-subtle">/ {p.unit}</span>
                  </span>
                </span>
                <ChangeBadge value={p.changePercent} className="text-[13px]" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/** One product, anonymous month by month (GET /monitoring/products/:id with the admin token). */
export function AdminMarketProduct() {
  const { id = '' } = useParams();
  const { t } = useLanguage();
  const [months, setMonths] = useState<Period>('4');
  const [view, setView] = useState<'chart' | 'table'>('chart');
  const q = useQuery(`mp${id}${months}`, () => adminApi.monitoringProduct(id, Number(months)));
  const d = q.data;
  const labels = d ? monthLabels(d.months.map((x) => x.month)) : [];
  const median = d?.months.map((x) => x.median) ?? [];
  const known = median.filter((v): v is number => v != null);
  const change = known.length > 1 ? ((known[known.length - 1] - known[0]) / known[0]) * 100 : null;

  return (
    <>
      <Link to="/admin/market" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
        <ArrowLeft size={15} aria-hidden /> {t.admin.market.productBack}
      </Link>
      {q.error && !d ? (
        <Panel>
          <ErrorState error={q.error} onRetry={q.reload} />
        </Panel>
      ) : !d ? (
        <TableSkeleton rows={5} />
      ) : (
        <>
          <PageHead
            title={d.product.name}
            sub={d.product.unit}
            action={
              <div className="flex flex-wrap gap-2">
                <Segmented<'chart' | 'table'> label={t.monitoring.chart} value={view} onChange={setView} options={[{ value: 'chart', label: t.monitoring.chart }, { value: 'table', label: t.monitoring.table }]} />
                <PeriodPicker value={months} onChange={setMonths} />
              </div>
            }
          />
          <Panel className={cn(q.loading && 'opacity-60')}>
            {view === 'chart' ? (
              <LineChart
                ariaLabel={d.product.name}
                labels={labels}
                series={[
                  ...(known.length ? [{ key: 'median', label: t.monitoring.median, values: median, color: TEAL, width: 2.5 }] : []),
                  ...(d.months.some((x) => x.averageCost != null) ? [{ key: 'cost', label: t.admin.catalog.cost, values: d.months.map((x) => x.averageCost), color: '#c98a12', width: 2 }] : []),
                  ...(d.months.some((x) => x.officialPrice != null) ? [{ key: 'official', label: t.monitoring.official, values: d.months.map((x) => x.officialPrice), color: 'var(--color-ink)', dashed: true }] : []),
                ]}
                band={known.length ? { label: t.monitoring.range, min: d.months.map((x) => x.min), max: d.months.map((x) => x.max), color: TEAL } : undefined}
                format={(v) => compactSum(v)}
                summary={change != null && Math.abs(change) >= 0.05 ? (change > 0 ? t.compare.summaryUp : t.compare.summaryDown)(formatPercent(Math.abs(change))) : undefined}
              />
            ) : (
              <DataTable
                head={
                  <tr>
                    <th>{t.monitoring.period}</th>
                    <th className="text-right">{t.monitoring.min}</th>
                    <th className="text-right">{t.monitoring.median}</th>
                    <th className="text-right">{t.monitoring.max}</th>
                    <th className="text-right">{t.monitoring.official}</th>
                    <th className="text-right">{t.admin.catalog.cost}</th>
                    <th className="text-right">{t.admin.catalog.margin}</th>
                    <th className="text-right">{t.admin.market.sellers}</th>
                  </tr>
                }
              >
                {d.months.map((x, i) => (
                  <tr key={x.month}>
                    <td>{labels[i]}</td>
                    <td className="text-right num">{x.min != null ? groupDigits(x.min) : '—'}</td>
                    <td className="text-right font-semibold num">{x.median != null ? groupDigits(x.median) : '—'}</td>
                    <td className="text-right num">{x.max != null ? groupDigits(x.max) : '—'}</td>
                    <td className="text-right num">{x.officialPrice != null ? groupDigits(x.officialPrice) : '—'}</td>
                    <td className="text-right font-semibold num">{x.averageCost != null ? groupDigits(x.averageCost) : '—'}</td>
                    <td className="text-right text-muted num">{x.marginPercent != null ? `${String(x.marginPercent).replace('.', ',')}%` : '—'}</td>
                    <td className="text-right num">{x.sellers}</td>
                  </tr>
                ))}
              </DataTable>
            )}
          </Panel>
        </>
      )}
    </>
  );
}
