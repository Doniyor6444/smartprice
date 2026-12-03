/**
 * Market monitoring catalogue (FRONTEND_GUIDE §3.8, FRONTEND_API "Bozor kuzatuvi"):
 * 499 products in 25 categories, search in three languages, tariff / official-price filters.
 * No seller names anywhere — the API does not return them.
 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ChevronRight, LineChart as ChartIcon, RefreshCw, Search, X } from 'lucide-react';
import { api, ApiFailure, type MonitoredProduct } from '@/api';
import { ChangeBadge } from '@/components/charts/ChangeBadge';
import { monthLabel } from '@/components/charts/LineChart';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Controls';
import { useLanguage } from '@/contexts/LanguageContext';
import { useQuery } from '@/hooks/useQuery';
import { cn } from '@/utils/cn';
import { groupDigits } from '@/utils/format';

const PAGE_SIZE = 40;
type Basis = 'all' | 'tariff' | 'statistics';

export function MonitoringPage() {
  const { t } = useLanguage();
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [basis, setBasis] = useState<Basis>('all');
  const [extra, setExtra] = useState<MonitoredProduct[]>([]);
  const [page, setPage] = useState(1);
  const [loadingMore, setLoadingMore] = useState(false);

  // Search waits for a pause in typing.
  useEffect(() => {
    const timer = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(timer);
  }, [text]);

  const filters = { q, category: category || undefined, priceBasis: basis === 'all' ? undefined : basis } as const;
  const key = JSON.stringify(filters);
  useEffect(() => {
    setExtra([]);
    setPage(1);
  }, [key]);

  const categories = useQuery('cats', () => api().getMonitoringCategories());
  const list = useQuery(key, () => api().getMonitoringProducts({ ...filters, page: 1, pageSize: PAGE_SIZE }));

  const products = [...(list.data?.products ?? []), ...extra];
  const total = list.data?.total ?? 0;

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const next = await api().getMonitoringProducts({ ...filters, page: page + 1, pageSize: PAGE_SIZE });
      setExtra((items) => [...items, ...next.products]);
      setPage(page + 1);
    } finally {
      setLoadingMore(false);
    }
  };

  const filtered = !!(q || category || basis !== 'all');
  const reset = () => {
    setText('');
    setQ('');
    setCategory('');
    setBasis('all');
  };

  return (
    <div className="scroll-thin flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-5xl space-y-5 px-4 py-6 pb-[calc(env(safe-area-inset-bottom)+2rem)] sm:px-6 sm:py-8">
        <header>
          <p className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-brand-text uppercase">
            <ChartIcon size={14} aria-hidden /> {t.monitoring.title}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-[28px]">{t.monitoring.title}</h1>
          <p className="mt-1.5 max-w-2xl text-sm text-muted">{t.monitoring.sub}</p>
        </header>

        <div className="space-y-3">
          <div className="relative">
            <Search size={16} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-subtle" aria-hidden />
            <input
              type="search"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t.monitoring.search}
              aria-label={t.monitoring.search}
              className="h-11 w-full rounded-xl border border-line-strong bg-surface pr-10 pl-10 text-sm outline-none focus:border-[#1c7f86] [&::-webkit-search-cancel-button]:hidden"
            />
            {text && (
              <button type="button" aria-label={t.common.close} onClick={() => setText('')} className="absolute top-1/2 right-3 -translate-y-1/2 p-1 text-subtle hover:text-ink">
                <X size={15} />
              </button>
            )}
          </div>

          <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
            <Chip active={!category} onClick={() => setCategory('')}>
              {t.monitoring.allCategories}
            </Chip>
            {categories.loading && !categories.data
              ? Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-8 w-28 shrink-0 rounded-full" />)
              : categories.data?.categories.map((c) => (
                  <Chip key={c.id} active={category === c.id} onClick={() => setCategory(category === c.id ? '' : c.id)}>
                    {c.name} <span className="opacity-60 num">{c.products}</span>
                  </Chip>
                ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-1.5" role="group" aria-label={t.monitoring.official}>
              {(['all', 'tariff', 'statistics'] as const).map((b) => (
                <Chip key={b} small active={basis === b} onClick={() => setBasis(b)}>
                  {t.monitoring.basis[b]}
                </Chip>
              ))}
            </div>
            {list.data && (
              <p className="text-xs text-muted">
                {t.monitoring.total(total)} · {t.monitoring.month(monthLabel(list.data.month, true))}
              </p>
            )}
          </div>
        </div>

        {list.error && !list.data ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-line bg-surface py-12 text-center">
            <p className="text-sm text-muted">{list.error instanceof ApiFailure ? list.error.message : t.monitoring.loadError}</p>
            <Button variant="outline" icon={<RefreshCw size={15} />} onClick={list.reload}>
              {t.common.retry}
            </Button>
          </div>
        ) : !list.data ? (
          <div className="space-y-2" aria-busy>
            {Array.from({ length: 8 }, (_, i) => (
              <Skeleton key={i} className="h-16 w-full rounded-2xl" />
            ))}
          </div>
        ) : products.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-line-strong py-12 text-center">
            <p className="text-sm text-muted">{t.monitoring.empty}</p>
            {filtered && (
              <Button variant="outline" size="sm" onClick={reset}>
                {t.monitoring.clear}
              </Button>
            )}
          </div>
        ) : (
          <div className={cn('overflow-hidden rounded-2xl border border-line bg-surface transition-opacity', list.loading && 'opacity-60')}>
            <div className="hidden grid-cols-[1fr_110px_170px_100px_90px_20px] gap-3 border-b border-line bg-surface-2 px-4 py-2 text-xs font-medium text-subtle md:grid">
              <span />
              <span className="text-right">{t.monitoring.median}</span>
              <span className="text-right">{t.monitoring.range}</span>
              <span className="text-right">{t.monitoring.official}</span>
              <span className="text-right">{t.monitoring.change}</span>
              <span />
            </div>
            <ul className="divide-y divide-line">
              {products.map((p, i) => (
                <motion.li key={p.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: Math.min(i, 12) * 0.02 }}>
                  <Link
                    to={`/monitoring/${encodeURIComponent(p.id)}`}
                    className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-0.5 px-4 py-3 transition-colors hover:bg-surface-2/70 md:grid-cols-[1fr_110px_170px_100px_90px_20px]"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{p.name}</span>
                      <span className="block truncate text-xs text-muted">
                        {p.unit}
                        {p.price && <> · {t.monitoring.sellers(p.price.sellers)}</>}
                        {p.priceBasis && <> · {p.priceBasis === 'tariff' ? t.monitoring.basisTariff : t.monitoring.basisStatistics}</>}
                      </span>
                    </span>
                    <span className="text-right text-sm font-semibold num">{p.price ? groupDigits(p.price.median) : <span className="font-normal text-subtle">—</span>}</span>
                    <span className="hidden text-right text-[13px] text-muted num md:block">
                      {p.price ? `${groupDigits(p.price.min)} – ${groupDigits(p.price.max)}` : '—'}
                    </span>
                    <span className="hidden text-right text-[13px] num md:block">{p.officialPrice != null ? groupDigits(p.officialPrice) : '—'}</span>
                    <ChangeBadge value={p.changePercent} className="col-start-2 justify-self-end text-xs md:col-start-auto" />
                    <ChevronRight size={16} className="hidden text-subtle md:block" aria-hidden />
                  </Link>
                </motion.li>
              ))}
            </ul>
          </div>
        )}

        {products.length > 0 && products.length < total && (
          <div className="flex justify-center">
            <Button variant="outline" loading={loadingMore} onClick={loadMore}>
              {t.monitoring.more}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

export function Chip({ active, onClick, children, small }: { active: boolean; onClick: () => void; children: React.ReactNode; small?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'flex shrink-0 items-center gap-1.5 rounded-full border font-medium whitespace-nowrap transition-colors',
        small ? 'h-7 px-3 text-xs' : 'h-8 px-3.5 text-[13px]',
        active ? 'border-[#1c7f86] bg-[#1c7f86] text-white' : 'border-line-strong bg-surface text-muted hover:text-ink',
      )}
    >
      {children}
    </button>
  );
}
