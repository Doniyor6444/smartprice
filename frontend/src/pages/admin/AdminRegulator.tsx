/**
 * Regulator view (ADMIN_API §5): overview, alerts, monopolists, one monopolist and one product.
 * Alerts are signals for a human to review, never a verdict — the copy says so.
 */
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { AlertTriangle, ArrowLeft, Banknote, ChevronRight, Factory, Gavel, Package, TrendingUp } from 'lucide-react';
import { adminApi, type AlertKind, type MonthAlert, type RegAlert } from '@/api/admin';
import { ChangeBadge, formatPercent } from '@/components/charts/ChangeBadge';
import { compactSum, LineChart, monthLabel, monthLabels } from '@/components/charts/LineChart';
import { Segmented } from '@/components/ui/Controls';
import { useLanguage } from '@/contexts/LanguageContext';
import { useQuery } from '@/hooks/useQuery';
import { cn } from '@/utils/cn';
import { groupDigits } from '@/utils/format';
import { PlatformEntries } from './PlatformEntries';
import { DataTable, EmptyState, ErrorState, PageHead, Panel, PeriodPicker, StatCard, TableSkeleton, TEAL, type Period } from './ui';

const GRAY = '#94a3b8';
const AMBER = '#d97706';
const SELLER_COLORS = [TEAL, '#7c3aed', '#d97706', '#db2777', '#2563eb', '#059669'];

function usePeriod() {
  return useState<Period>('4');
}

function KindPill({ kind }: { kind: AlertKind }) {
  const { t } = useLanguage();
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11.5px] font-semibold whitespace-nowrap', kind === 'sharp_rise' ? 'bg-danger-soft text-danger' : 'bg-warn-bg text-warn-ink')}>
      <AlertTriangle size={11} aria-hidden />
      {t.admin.regulator.kind[kind]}
    </span>
  );
}

const alertMap = (alerts: MonthAlert[], months: string[], kindText: (a: MonthAlert) => string) =>
  Object.fromEntries(alerts.map((a) => [months.indexOf(a.month), kindText(a)]).filter(([i]) => (i as number) >= 0));

function useKindText() {
  const { t } = useLanguage();
  return (a: { kind: AlertKind; percent: number }) => t.admin.regulator.kindText[a.kind](formatPercent(a.percent));
}

function AlertsTable({ alerts, dim }: { alerts: RegAlert[]; dim?: boolean }) {
  const { t } = useLanguage();
  const text = useKindText();
  const r = t.admin.regulator;
  if (!alerts.length) return <EmptyState text={t.admin.noData} />;
  return (
    <DataTable
      dim={dim}
      head={
        <tr>
          <th>{r.month}</th>
          <th>{r.seller}</th>
          <th>{r.product}</th>
          <th>{r.alerts}</th>
          <th className="text-right">{r.price}</th>
          <th className="text-right">{r.previous}</th>
          <th className="text-right">{r.officialPrice}</th>
          <th>{r.calc}</th>
        </tr>
      }
    >
      {alerts.map((a, i) => (
        <tr key={`${a.seller.id}${a.product.id}${a.month}${a.kind}${i}`}>
          <td className="whitespace-nowrap">{monthLabel(a.month, true)}</td>
          <td>
            <Link to={`/admin/regulator/monopolists/${encodeURIComponent(a.seller.id)}`} className="font-medium hover:text-[#1c7f86] hover:underline">
              {a.seller.name}
            </Link>
            <p className="text-xs text-muted">{a.seller.region}</p>
          </td>
          <td>
            <Link to={`/admin/regulator/products/${encodeURIComponent(a.product.id)}`} className="hover:text-[#1c7f86] hover:underline">
              {a.product.name}
            </Link>
            <p className="text-xs text-muted">{a.product.unit}</p>
          </td>
          <td>
            <KindPill kind={a.kind} />
            <p className="mt-0.5 text-xs text-muted">{text(a)}</p>
          </td>
          <td className="text-right font-semibold num">{groupDigits(a.price)}</td>
          <td className="text-right text-muted num">{a.previousPrice != null ? groupDigits(a.previousPrice) : '—'}</td>
          <td className="text-right num">{a.officialPrice != null ? groupDigits(a.officialPrice) : '—'}</td>
          <td className="max-w-[240px] text-xs">
            {a.kind === 'sharp_rise' && a.costChangePercent != null && (
              <p className={cn(a.costJustified === false && 'font-medium text-danger')}>
                {r.costChange(formatPercent(a.costChangePercent, true))}, {a.costJustified ? r.costExplains : r.costNotExplains}
              </p>
            )}
            {a.unjustifiedIncome != null && <p className="font-medium">{r.income(`${compactSum(a.unjustifiedIncome)} so'm`)}</p>}
            {a.possibleFine != null && <p className="text-muted">{r.fine(`${compactSum(a.possibleFine)} so'm`)}</p>}
            {a.costChangePercent == null && a.unjustifiedIncome == null && <span className="text-subtle">—</span>}
          </td>
        </tr>
      ))}
    </DataTable>
  );
}

// ---------------------------------------------------------------- overview
export function AdminOverview() {
  const { t } = useLanguage();
  const r = t.admin.regulator;
  const [months, setMonths] = usePeriod();
  const summary = useQuery(`sum${months}`, () => adminApi.summary(Number(months)));
  const alerts = useQuery(`al${months}`, () => adminApi.alerts(Number(months)));
  const s = summary.data;
  const maxBar = Math.max(1, ...(s?.alertsByMonth.map((m) => m.sharp_rise + m.above_official) ?? []));
  const sharp = s?.alertsByMonth.reduce((n, m) => n + m.sharp_rise, 0) ?? 0;

  return (
    <>
      <PageHead title={r.overviewTitle} sub={r.overviewSub} action={<PeriodPicker value={months} onChange={setMonths} />} />
      <PlatformEntries />
      {summary.error && !s ? (
        <Panel>
          <ErrorState error={summary.error} onRetry={summary.reload} />
        </Panel>
      ) : (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard index={0} label={r.monopolists} value={s ? s.monopolists : '…'} icon={<Factory size={18} />} />
          <StatCard index={1} label={r.products} value={s ? s.products : '…'} icon={<Package size={18} />} />
          <StatCard index={2} tone="alert" label={r.alerts} value={s ? s.alerts : '…'} icon={<AlertTriangle size={18} />} />
          <StatCard index={3} tone="alert" label={r.sharpRises} value={s ? sharp : '…'} icon={<TrendingUp size={18} />} />
        </div>
      )}
      {s && (s.unjustifiedIncome != null || s.possibleFines != null) && (
        <div className="grid gap-3 sm:grid-cols-2">
          <StatCard index={4} tone="alert" label={r.unjustifiedIncome} value={`${compactSum(s.unjustifiedIncome ?? 0)} so'm`} icon={<Banknote size={18} />} />
          <StatCard index={5} tone="alert" label={r.possibleFines} value={`${compactSum(s.possibleFines ?? 0)} so'm`} icon={<Gavel size={18} />} />
          <p className="text-xs text-muted sm:col-span-2">{r.sumNote}</p>
        </div>
      )}

      {s && (
        <Panel title={r.alertsByMonth} action={<p className="text-xs text-muted">{r.signalNote}</p>}>
          <div className="flex h-48 items-end gap-3 sm:gap-6" role="img" aria-label={r.alertsByMonth}>
            {s.alertsByMonth.map((m, i) => {
              const total = m.sharp_rise + m.above_official;
              return (
                <div key={m.month} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
                  <span className="text-xs font-semibold num">{total}</span>
                  <motion.div
                    className="flex w-full max-w-14 flex-col overflow-hidden rounded-t-lg"
                    initial={{ height: 0 }}
                    animate={{ height: `${(total / maxBar) * 78}%` }}
                    transition={{ delay: i * 0.06, duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
                    title={`${r.kind.sharp_rise}: ${m.sharp_rise} · ${r.kind.above_official}: ${m.above_official}`}
                  >
                    <div className="bg-danger" style={{ flex: m.sharp_rise }} />
                    <div style={{ flex: m.above_official, background: AMBER }} />
                  </motion.div>
                  <span className="text-xs text-muted">{monthLabels(s.alertsByMonth.map((x) => x.month))[i]}</span>
                </div>
              );
            })}
          </div>
          <ul className="mt-3 flex gap-4 text-xs text-muted">
            <li className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm bg-danger" /> {r.kind.sharp_rise}
            </li>
            <li className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm" style={{ background: AMBER }} /> {r.kind.above_official}
            </li>
          </ul>
        </Panel>
      )}

      <Panel title={r.latestAlerts} action={<Link to="/admin/regulator/alerts" className="flex items-center text-[13px] font-medium text-[#1c7f86] hover:underline dark:text-[#5fd3da]">{t.admin.nav.alerts}<ChevronRight size={14} /></Link>}>
        {alerts.error && !alerts.data ? <ErrorState error={alerts.error} onRetry={alerts.reload} /> : !alerts.data ? <TableSkeleton rows={4} /> : <AlertsTable alerts={alerts.data.alerts.slice(0, 8)} dim={alerts.loading} />}
      </Panel>
    </>
  );
}

// ---------------------------------------------------------------- alerts
export function AdminAlerts() {
  const { t } = useLanguage();
  const r = t.admin.regulator;
  const [months, setMonths] = usePeriod();
  const [kind, setKind] = useState<'all' | AlertKind>('all');
  const list = useQuery(`alerts${months}${kind}`, () => adminApi.alerts(Number(months), kind === 'all' ? undefined : kind));
  return (
    <>
      <PageHead title={r.alerts} sub={r.signalNote} action={<PeriodPicker value={months} onChange={setMonths} />} />
      <Panel
        title={list.data ? `${list.data.alerts.length}` : undefined}
        action={
          <Segmented<'all' | AlertKind>
            label={r.alerts}
            value={kind}
            onChange={setKind}
            options={[
              { value: 'all', label: r.allKinds },
              { value: 'sharp_rise', label: r.kind.sharp_rise },
              { value: 'above_official', label: r.kind.above_official },
            ]}
          />
        }
      >
        {list.error && !list.data ? <ErrorState error={list.error} onRetry={list.reload} /> : !list.data ? <TableSkeleton /> : <AlertsTable alerts={list.data.alerts} dim={list.loading} />}
      </Panel>
    </>
  );
}

// ---------------------------------------------------------------- monopolists
export function AdminMonopolists() {
  const { t } = useLanguage();
  const r = t.admin.regulator;
  const [months, setMonths] = usePeriod();
  const list = useQuery(`mono${months}`, () => adminApi.monopolists(Number(months)));
  return (
    <>
      <PageHead title={r.monopolists} sub={r.overviewSub} action={<PeriodPicker value={months} onChange={setMonths} />} />
      <Panel>
        {list.error && !list.data ? (
          <ErrorState error={list.error} onRetry={list.reload} />
        ) : !list.data ? (
          <TableSkeleton />
        ) : list.data.monopolists.length === 0 ? (
          <EmptyState text={t.admin.noData} />
        ) : (
          <DataTable
            dim={list.loading}
            head={
              <tr>
                <th>{r.name}</th>
                <th>{r.stir}</th>
                <th>{r.market}</th>
                <th>{r.region}</th>
                <th className="text-right">{r.productsCount}</th>
                <th className="text-right">{r.alertsCount}</th>
                <th className="text-right">{r.change}</th>
                <th />
              </tr>
            }
          >
            {list.data.monopolists.map((m) => (
              <tr key={m.id} className="group">
                <td>
                  <Link to={`/admin/regulator/monopolists/${encodeURIComponent(m.id)}`} className="font-medium group-hover:text-[#1c7f86]">
                    {m.name}
                  </Link>
                </td>
                <td className="num">{m.stir}</td>
                <td>{m.market}</td>
                <td>{m.region}</td>
                <td className="text-right num">{m.products}</td>
                <td className="text-right">
                  {m.alerts ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-danger-soft px-2 py-0.5 text-xs font-semibold text-danger num">
                      <AlertTriangle size={11} aria-hidden />
                      {m.alerts}
                    </span>
                  ) : (
                    <span className="text-subtle">0</span>
                  )}
                </td>
                <td className="text-right">
                  <ChangeBadge value={m.changePercent} className="text-[13px]" />
                </td>
                <td className="w-6">
                  <ChevronRight size={15} className="text-subtle" aria-hidden />
                </td>
              </tr>
            ))}
          </DataTable>
        )}
      </Panel>
    </>
  );
}

function BackLink({ to }: { to: string }) {
  const { t } = useLanguage();
  return (
    <Link to={to} className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
      <ArrowLeft size={15} aria-hidden /> {t.admin.regulator.back}
    </Link>
  );
}

// ---------------------------------------------------------------- one monopolist
export function AdminMonopolist() {
  const { id = '' } = useParams();
  const { t } = useLanguage();
  const r = t.admin.regulator;
  const text = useKindText();
  const [months, setMonths] = usePeriod();
  const [view, setView] = useState<'chart' | 'table'>('chart');
  const q = useQuery(`m${id}${months}`, () => adminApi.monopolist(id, Number(months)));
  const d = q.data;
  const labels = d ? monthLabels(d.months) : [];

  return (
    <>
      <BackLink to="/admin/regulator/alerts" />
      {q.error && !d ? (
        <Panel>
          <ErrorState error={q.error} onRetry={q.reload} />
        </Panel>
      ) : !d ? (
        <TableSkeleton rows={5} />
      ) : (
        <>
          <PageHead
            title={d.monopolist.name}
            sub={`${r.stir} ${d.monopolist.stir} · ${d.monopolist.market} · ${d.monopolist.region}`}
            action={
              <div className="flex flex-wrap gap-2">
                <Segmented<'chart' | 'table'> label={r.chart} value={view} onChange={setView} options={[{ value: 'chart', label: r.chart }, { value: 'table', label: r.table }]} />
                <PeriodPicker value={months} onChange={setMonths} />
              </div>
            }
          />
          {d.products.length === 0 && <EmptyState text={t.admin.noData} />}
          <div className={cn('grid gap-4 xl:grid-cols-2', q.loading && 'opacity-60')}>
            {d.products.map((p) => {
              const last = [...p.prices].reverse().find((v) => v != null);
              return (
                <Panel
                  key={p.id}
                  title={
                    <Link to={`/admin/regulator/products/${encodeURIComponent(p.id)}`} className="hover:text-[#1c7f86] hover:underline">
                      {p.name} <span className="font-normal text-muted">· {p.unit}</span>
                    </Link>
                  }
                  action={
                    <div className="flex items-center gap-3 text-[13px]">
                      {last != null && (
                        <span className="text-muted">
                          {r.last}: <b className="text-ink num">{groupDigits(last)}</b>
                        </span>
                      )}
                      <ChangeBadge value={p.changePercent} />
                    </div>
                  }
                >
                  {p.alerts.length > 0 && (
                    <div className="mb-3 flex flex-wrap gap-1.5">
                      {p.alerts.map((a) => (
                        <span key={a.month + a.kind} title={text(a)}>
                          <KindPill kind={a.kind} /> <span className="text-xs text-muted">{monthLabel(a.month)}</span>
                        </span>
                      ))}
                    </div>
                  )}
                  {view === 'chart' ? (
                    <LineChart
                      height={220}
                      ariaLabel={`${d.monopolist.name}: ${p.name}`}
                      labels={labels}
                      alerts={alertMap(p.alerts, d.months, text)}
                      series={[
                        { key: 'price', label: r.monopolistPrice, values: p.prices, color: TEAL, width: 3 },
                        ...(p.official.some((v) => v != null) ? [{ key: 'official', label: r.officialPrice, values: p.official, color: GRAY, dashed: true }] : []),
                        ...(p.market.some((v) => v != null) ? [{ key: 'market', label: r.marketMedian, values: p.market, color: AMBER, width: 1.5 }] : []),
                      ]}
                      footer={(i) => (p.prices[i] != null && p.official[i] ? r.diff(formatPercent(((p.prices[i]! - p.official[i]!) / p.official[i]!) * 100, true)) : null)}
                    />
                  ) : (
                    <MonthTable labels={labels} rows={[[r.monopolistPrice, p.prices], [r.officialPrice, p.official], [r.marketMedian, p.market], [r.profitability, p.profitability ?? []]]} />
                  )}
                  {view === 'chart' && p.profitability?.some((v) => v != null) && (
                    <ProfitabilityChart labels={labels} series={[{ key: 'pr', label: r.profitability, values: p.profitability, color: TEAL }]} />
                  )}
                </Panel>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}

function MonthTable({ labels, rows }: { labels: string[]; rows: [string, (number | null)[]][] }) {
  return (
    <div className="scroll-thin overflow-x-auto">
      <table className="w-full text-[13px]">
        <thead className="text-xs text-subtle">
          <tr>
            <th />
            {labels.map((l) => (
              <th key={l} className="px-2 py-1.5 text-right font-medium">
                {l}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows
            .filter(([, values]) => values.some((v) => v != null))
            .map(([label, values]) => (
              <tr key={label} className="border-t border-line">
                <td className="py-1.5 pr-2 whitespace-nowrap text-muted">{label}</td>
                {values.map((v, i) => (
                  <td key={i} className="px-2 py-1.5 text-right num">
                    {v != null ? groupDigits(v) : '—'}
                  </td>
                ))}
              </tr>
            ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------------------------------------------------------------- one product across monopolists
export function AdminProduct() {
  const { id = '' } = useParams();
  const { t } = useLanguage();
  const r = t.admin.regulator;
  const text = useKindText();
  const [months, setMonths] = usePeriod();
  const q = useQuery(`p${id}${months}`, () => adminApi.product(id, Number(months)));
  const d = q.data;
  const labels = d ? monthLabels(d.months) : [];

  return (
    <>
      <BackLink to="/admin/regulator/alerts" />
      {q.error && !d ? (
        <Panel>
          <ErrorState error={q.error} onRetry={q.reload} />
        </Panel>
      ) : !d ? (
        <TableSkeleton rows={5} />
      ) : (
        <>
          <PageHead title={d.product.name} sub={`${d.product.unit} · ${r.compare}`} action={<PeriodPicker value={months} onChange={setMonths} />} />
          <Panel className={cn(q.loading && 'opacity-60')}>
            <LineChart
              height={300}
              ariaLabel={d.product.name}
              labels={labels}
              series={[
                ...d.sellers.map((s, i) => ({ key: s.id, label: s.name, values: s.prices, color: SELLER_COLORS[i % SELLER_COLORS.length], width: 2.5 })),
                ...(d.official.some((v) => v != null) ? [{ key: 'official', label: r.officialPrice, values: d.official, color: GRAY, dashed: true }] : []),
              ]}
              band={d.market.some(Boolean) ? { label: r.marketRange, min: d.market.map((m) => m?.min ?? null), max: d.market.map((m) => m?.max ?? null), color: AMBER } : undefined}
            />
            {d.sellers.some((s) => s.profitability?.some((v) => v != null)) && (
              <ProfitabilityChart
                labels={labels}
                series={d.sellers.map((s, i) => ({ key: s.id, label: s.name, values: s.profitability ?? [], color: SELLER_COLORS[i % SELLER_COLORS.length] }))}
              />
            )}
          </Panel>
          <Panel>
            <DataTable
              head={
                <tr>
                  <th>{r.seller}</th>
                  <th>{r.region}</th>
                  {labels.map((l) => (
                    <th key={l} className="text-right">
                      {l}
                    </th>
                  ))}
                  <th className="text-right">{r.change}</th>
                </tr>
              }
            >
              {d.sellers.map((s, k) => (
                <tr key={s.id}>
                  <td>
                    <span className="mr-2 inline-block size-2.5 rounded-full" style={{ background: SELLER_COLORS[k % SELLER_COLORS.length] }} aria-hidden />
                    <Link to={`/admin/regulator/monopolists/${encodeURIComponent(s.id)}`} className="font-medium hover:text-[#1c7f86] hover:underline">
                      {s.name}
                    </Link>
                  </td>
                  <td>{s.region}</td>
                  {s.prices.map((v, i) => {
                    const alert = s.alerts.find((a) => a.month === d.months[i]);
                    return (
                      <td key={i} className={cn('text-right num', alert && 'font-semibold text-danger')} title={alert ? text(alert) : undefined}>
                        {v != null ? groupDigits(v) : '—'}
                        {alert && ' !'}
                      </td>
                    );
                  })}
                  <td className="text-right">
                    <ChangeBadge value={s.changePercent} className="text-[13px]" />
                  </td>
                </tr>
              ))}
              {d.official.some((v) => v != null) && (
                <tr className="text-muted">
                  <td colSpan={2}>{r.officialPrice}</td>
                  {d.official.map((v, i) => (
                    <td key={i} className="text-right num">
                      {v != null ? groupDigits(v) : '—'}
                    </td>
                  ))}
                  <td />
                </tr>
              )}
              <tr className="text-muted">
                <td colSpan={2}>{r.marketMedian}</td>
                {d.market.map((m, i) => (
                  <td key={i} className="text-right num">
                    {m ? groupDigits(m.median) : '—'}
                  </td>
                ))}
                <td />
              </tr>
            </DataTable>
          </Panel>
        </>
      )}
    </>
  );
}

/** Second, smaller chart under a price chart: profitability in percent on its own axis (ADMIN_API §5, VM 722). */
function ProfitabilityChart({ labels, series }: { labels: string[]; series: { key: string; label: string; values: (number | null)[]; color: string }[] }) {
  const { t } = useLanguage();
  return (
    <div className="mt-4 border-t border-line pt-3">
      <p className="mb-1 text-xs font-medium text-muted">{t.admin.regulator.profitability}</p>
      <LineChart height={150} ariaLabel={t.admin.regulator.profitability} labels={labels} series={series.map((s) => ({ ...s, width: 1.75 }))} format={(v) => `${Math.round(v)}%`} />
    </div>
  );
}
