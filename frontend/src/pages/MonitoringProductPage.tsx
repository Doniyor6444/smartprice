/**
 * One monitored product (FRONTEND_API "GET /monitoring/products/:id"): month-by-month chart —
 * median line, min–max band, official price dashed — with 4 / 6 / 12 month periods and a table view.
 */
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, RefreshCw } from 'lucide-react';
import { api, ApiFailure } from '@/api';
import { formatPercent } from '@/components/charts/ChangeBadge';
import { LineChart, monthLabels } from '@/components/charts/LineChart';
import { Card } from '@/components/report/ReportParts';
import { Button } from '@/components/ui/Button';
import { Segmented, Skeleton } from '@/components/ui/Controls';
import { useLanguage } from '@/contexts/LanguageContext';
import { useQuery } from '@/hooks/useQuery';
import { cn } from '@/utils/cn';
import { groupDigits } from '@/utils/format';

export const PERIODS = ['4', '6', '12'] as const;
export type Period = (typeof PERIODS)[number];
export const TEAL = '#1c7f86';
const cell = (v: number | null) => (v != null ? groupDigits(v) : '—');
export const GRAY = '#94a3b8';

export function MonitoringProductPage() {
  const { id = '' } = useParams();
  const { t } = useLanguage();
  const [months, setMonths] = useState<Period>('4');
  const [view, setView] = useState<'chart' | 'table'>('chart');
  const query = useQuery(`${id}:${months}`, () => api().getMonitoringProduct(id, Number(months)));
  const data = query.data;

  const labels = data ? monthLabels(data.months.map((m) => m.month)) : [];
  const official = data?.months.map((m) => m.officialPrice) ?? [];

  return (
    <div className="scroll-thin flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-4xl space-y-4 px-4 py-6 pb-[calc(env(safe-area-inset-bottom)+2rem)] sm:px-6 sm:py-8">
        <Link to="/monitoring" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
          <ArrowLeft size={15} aria-hidden /> {t.monitoring.back}
        </Link>

        {query.error && !data ? (
          <div className="flex flex-col items-center gap-3 py-16 text-center">
            <p className="text-sm text-muted">{query.error instanceof ApiFailure ? query.error.message : t.monitoring.loadError}</p>
            <Button variant="outline" icon={<RefreshCw size={15} />} onClick={query.reload}>
              {t.common.retry}
            </Button>
          </div>
        ) : !data ? (
          <div className="space-y-4" aria-busy>
            <Skeleton className="h-8 w-64" />
            <Skeleton className="h-72 w-full rounded-2xl" />
          </div>
        ) : (
          <>
            <header>
              <h1 className="text-2xl font-bold tracking-tight sm:text-[28px]">{data.product.name}</h1>
              <p className="mt-1 text-sm text-muted">
                {data.product.unit}
                {data.product.priceBasis && <> · {data.product.priceBasis === 'tariff' ? t.monitoring.basisTariff : t.monitoring.basisStatistics}</>}
              </p>
            </header>

            <Card
              action={
                <div className="flex flex-wrap gap-2">
                  <Segmented<'chart' | 'table'>
                    label={t.monitoring.chart}
                    value={view}
                    onChange={setView}
                    options={[
                      { value: 'chart', label: t.monitoring.chart },
                      { value: 'table', label: t.monitoring.table },
                    ]}
                  />
                  <Segmented<Period> label={t.monitoring.period} value={months} onChange={setMonths} options={PERIODS.map((p) => ({ value: p, label: t.monitoring.months(Number(p)) }))} />
                </div>
              }
            >
              <div className={cn('transition-opacity', query.loading && 'opacity-60')}>
                {data.months.length === 0 ? (
                  <p className="py-12 text-center text-sm text-muted">{t.monitoring.noData}</p>
                ) : view === 'chart' ? (
                  <LineChart
                    ariaLabel={`${data.product.name}: ${t.monitoring.median}`}
                    labels={labels}
                    series={[
                      // Tariff products have no market figures: only the tariff line is drawn.
                      ...(data.months.some((m) => m.median != null) ? [{ key: 'median', label: t.monitoring.median, values: data.months.map((m) => m.median), color: TEAL, width: 3 }] : []),
                      ...(official.some((v) => v != null) ? [{ key: 'official', label: t.monitoring.official, values: official, color: GRAY, dashed: true }] : []),
                    ]}
                    band={data.months.some((m) => m.min != null) ? { label: t.monitoring.range, min: data.months.map((m) => m.min), max: data.months.map((m) => m.max), color: TEAL } : undefined}
                    footer={(i) => {
                      const m = data.months[i];
                      return m.officialPrice && m.median != null ? `${t.monitoring.official}: ${formatPercent(((m.median - m.officialPrice) / m.officialPrice) * 100, true)}` : null;
                    }}
                  />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="text-left text-xs text-subtle">
                        <tr className="border-b border-line">
                          <th className="py-2 pr-3 font-medium">{t.monitoring.period}</th>
                          <th className="py-2 pr-3 text-right font-medium">{t.monitoring.min}</th>
                          <th className="py-2 pr-3 text-right font-medium">{t.monitoring.median}</th>
                          <th className="py-2 pr-3 text-right font-medium">{t.monitoring.average}</th>
                          <th className="py-2 pr-3 text-right font-medium">{t.monitoring.max}</th>
                          <th className="py-2 text-right font-medium">{t.monitoring.official}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.months.map((m, i) => (
                          <tr key={m.month} className="border-b border-line last:border-0">
                            <td className="py-2 pr-3 font-medium">{labels[i]}</td>
                            <td className="py-2 pr-3 text-right num">{cell(m.min)}</td>
                            <td className="py-2 pr-3 text-right font-semibold num">{cell(m.median)}</td>
                            <td className="py-2 pr-3 text-right num">{cell(m.average)}</td>
                            <td className="py-2 pr-3 text-right num">{cell(m.max)}</td>
                            <td className="py-2 text-right num">{cell(m.officialPrice)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </Card>
          </>
        )}
      </div>
    </div>
  );
}
