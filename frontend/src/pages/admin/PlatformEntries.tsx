/**
 * What the platform's own sellers entered (ADMIN_API §8): each product with the seller's unit cost and
 * price beside the market median and the official price. A monopolist is named; an ordinary seller is not.
 */
import { Link } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import { adminApi } from '@/api/admin';
import { Button } from '@/components/ui/Button';
import { useLanguage } from '@/contexts/LanguageContext';
import { useQuery } from '@/hooks/useQuery';
import { cn } from '@/utils/cn';
import { groupDigits } from '@/utils/format';
import { DataTable, EmptyState, ErrorState, Panel, TableSkeleton } from './ui';

const sum = (value: number | null) => (value == null ? '—' : groupDigits(value));
const signed = (value: number) => `${value > 0 ? '+' : value < 0 ? '−' : ''}${String(Math.abs(value)).replace('.', ',')}%`;
const day = (iso: string) => iso.slice(0, 10).split('-').reverse().join('.');

export function PlatformEntries() {
  const { t } = useLanguage();
  const e = t.admin.catalog.entries;
  const q = useQuery('platform-entries', () => adminApi.entries());
  const rows = q.data;

  return (
    <Panel
      title={
        <span>
          {e.title}
          {rows && rows.length > 0 && <span className="ml-2 text-xs font-normal text-muted">{e.count(rows.length)}</span>}
        </span>
      }
      action={
        <Button variant="outline" size="sm" icon={<RefreshCw size={13} className={cn(q.loading && 'animate-spin')} />} onClick={q.reload}>
          {e.refresh}
        </Button>
      }
    >
      <p className="-mt-2 mb-4 max-w-3xl text-[13px] text-muted">{e.sub}</p>
      {q.error && !rows ? (
        <ErrorState error={q.error} onRetry={q.reload} />
      ) : !rows ? (
        <TableSkeleton rows={3} />
      ) : rows.length === 0 ? (
        <EmptyState text={e.empty} />
      ) : (
        <DataTable
          dim={q.loading}
          head={
            <tr>
              <th>{e.product}</th>
              <th>{e.seller}</th>
              <th className="text-right">{e.volume}</th>
              <th className="text-right">{e.unitCost}</th>
              <th className="text-right">{e.price}</th>
              <th className="text-right">{e.margin}</th>
              <th className="text-right">{e.market}</th>
              <th className="text-right">{e.official}</th>
              <th className="text-right">{e.vsOfficial}</th>
              <th className="text-right">{e.date}</th>
            </tr>
          }
        >
          {rows.map((row) => {
            const over = row.price != null && row.officialPrice ? Math.round((row.price / row.officialPrice - 1) * 1000) / 10 : null;
            return (
              <tr key={row.id} className="hover:bg-surface-2/60">
                <td>
                  <p className="font-medium">{row.name}</p>
                  <p className="text-xs text-muted">
                    {row.benchmark ? (
                      <Link to={`/admin/market/products/${encodeURIComponent(row.benchmark.id)}`} className="hover:text-[#1c7f86] hover:underline">
                        {row.benchmark.name} · {row.benchmark.unit}
                      </Link>
                    ) : (
                      e.noMatch
                    )}
                  </p>
                </td>
                <td>
                  <span
                    className={cn(
                      'inline-flex rounded-full px-2 py-0.5 text-[11.5px] font-semibold whitespace-nowrap',
                      row.seller.kind === 'monopolist' ? 'bg-warn-bg text-warn-ink' : 'bg-[#1c7f86]/12 text-[#1c7f86] dark:text-[#5fd3da]',
                    )}
                  >
                    {row.seller.kind === 'monopolist' ? e.monopolist : e.entrepreneur}
                  </span>
                  {row.seller.name && (
                    <p className="mt-0.5 text-xs text-muted">
                      {row.seller.name}
                      {row.seller.stir ? ` · ${row.seller.stir}` : ''}
                    </p>
                  )}
                  {row.region && <p className="mt-0.5 text-xs text-subtle">{row.region}</p>}
                </td>
                <td className="text-right num">{sum(row.monthlyVolume)}</td>
                <td className="text-right font-semibold num">{sum(row.unitCost)}</td>
                <td className="text-right font-semibold num">{sum(row.price)}</td>
                <td className={cn('text-right num', row.marginPercent != null && row.marginPercent < 0 ? 'text-danger' : 'text-muted')}>{row.marginPercent != null ? signed(row.marginPercent) : '—'}</td>
                <td className="text-right num">{sum(row.marketMedian)}</td>
                <td className="text-right num">{sum(row.officialPrice)}</td>
                <td className={cn('text-right num', over != null && over > 5 ? 'font-semibold text-danger' : 'text-muted')}>{over != null ? signed(over) : '—'}</td>
                <td className="text-right text-muted num">{day(row.createdAt)}</td>
              </tr>
            );
          })}
        </DataTable>
      )}
    </Panel>
  );
}
