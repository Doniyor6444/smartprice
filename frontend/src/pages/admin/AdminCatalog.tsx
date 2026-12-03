/**
 * The monitored catalogue by category (ADMIN_API §7): category cards with their price movement,
 * then the products of one category. Only aggregated prices: no seller is named anywhere.
 */
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, Boxes, Percent } from 'lucide-react';
import { adminApi, type AdminCatalogProduct } from '@/api/admin';
import { ChangeBadge } from '@/components/charts/ChangeBadge';
import { Segmented } from '@/components/ui/Controls';
import { useLanguage } from '@/contexts/LanguageContext';
import { useQuery } from '@/hooks/useQuery';
import { cn } from '@/utils/cn';
import { groupDigits } from '@/utils/format';
import { PlatformEntries } from './PlatformEntries';
import { DataTable, EmptyState, ErrorState, PageHead, Pager, Panel, SearchBox, StatCard, TableSkeleton, TEAL } from './ui';

type Basis = 'all' | 'tariff' | 'statistics';
type Sort = 'name' | 'change' | 'count';
const PAGE_SIZE = 50;

/** A tiny line of the category price index (100 = start of the period). */
function Spark({ values }: { values: (number | null)[] }) {
  const points = values.map((v, i) => ({ v, i })).filter((p): p is { v: number; i: number } => p.v !== null);
  if (points.length < 2) return <div className="h-8" />;
  const min = Math.min(...points.map((p) => p.v));
  const max = Math.max(...points.map((p) => p.v));
  const x = (i: number) => (i / (values.length - 1)) * 100;
  const y = (v: number) => 28 - ((v - min) / (max - min || 1)) * 24;
  return (
    <svg viewBox="0 0 100 32" preserveAspectRatio="none" className="h-8 w-full" aria-hidden>
      <polyline points={points.map((p) => `${x(p.i)},${y(p.v)}`).join(' ')} fill="none" stroke={TEAL} strokeWidth="1.8" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}

const signed = (value: number) => `${value > 0 ? '+' : value < 0 ? '−' : ''}${String(Math.abs(value)).replace('.', ',')}%`;

function ProductsTable({ products, dim }: { products: AdminCatalogProduct[]; dim?: boolean }) {
  const { t } = useLanguage();
  const c = t.admin.catalog;
  return (
    <DataTable
      dim={dim}
      head={
        <tr>
          <th>{c.name}</th>
          <th>{c.unit}</th>
          <th className="text-right">{c.median}</th>
          <th className="text-right">{c.range}</th>
          <th className="text-right">{c.official}</th>
          <th className="text-right">{c.cost}</th>
          <th className="text-right" title={c.marginHint}>{c.margin}</th>
          <th className="text-right">{c.change}</th>
          <th className="text-right">{c.sellersCol}</th>
        </tr>
      }
    >
      {products.map((p) => (
        <tr key={p.id} className="hover:bg-surface-2/60">
          <td>
            <Link to={`/admin/market/products/${encodeURIComponent(p.id)}`} className="font-medium hover:text-[#1c7f86] hover:underline">
              {p.name}
            </Link>
            {p.priceBasis === 'tariff' && <span className="ml-2 rounded-full bg-[#1c7f86]/12 px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap text-[#1c7f86] dark:text-[#5fd3da]">{c.tariff}</span>}
          </td>
          <td className="text-muted">{p.unit}</td>
          <td className="text-right font-semibold num">{p.price ? groupDigits(p.price.median) : '—'}</td>
          <td className="text-right text-muted num">{p.price ? `${groupDigits(p.price.min)} – ${groupDigits(p.price.max)}` : '—'}</td>
          <td className="text-right num">{p.officialPrice ? groupDigits(p.officialPrice) : '—'}</td>
          <td className="text-right font-semibold num">{p.cost ? groupDigits(p.cost.average) : '—'}</td>
          <td className={cn('text-right num', p.cost && p.cost.marginPercent < 0 ? 'text-danger' : 'text-muted')}>{p.cost ? signed(p.cost.marginPercent) : '—'}</td>
          <td className="text-right">
            <ChangeBadge value={p.changePercent} className="text-[12.5px]" />
          </td>
          <td className="text-right text-muted num">{p.price ? p.price.sellers : '—'}</td>
        </tr>
      ))}
    </DataTable>
  );
}

function Filters({ search, onSearch, basis, onBasis }: { search: string; onSearch: (v: string) => void; basis: Basis; onBasis: (b: Basis) => void }) {
  const { t } = useLanguage();
  const c = t.admin.catalog;
  return (
    <div className="flex flex-wrap items-center gap-3">
      <SearchBox value={search} onChange={onSearch} placeholder={c.search} />
      <Segmented<Basis>
        label={c.official}
        value={basis}
        onChange={onBasis}
        options={[
          { value: 'all', label: c.all },
          { value: 'tariff', label: c.tariff },
          { value: 'statistics', label: c.statistics },
        ]}
      />
    </div>
  );
}

export function AdminCatalog() {
  const { t } = useLanguage();
  const c = t.admin.catalog;
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [basis, setBasis] = useState<Basis>('all');
  const [sort, setSort] = useState<Sort>('name');
  const [page, setPage] = useState(1);
  const categories = useQuery('catalog-categories', () => adminApi.categories());
  const overview = useQuery('catalog-overview', () => adminApi.marketOverview(4));
  // Typing in the search box, or choosing a kind of official price, lists products across all categories.
  const listing = search.trim().length > 0 || basis !== 'all';
  const params = { q: search.trim() || undefined, priceBasis: basis === 'all' ? undefined : basis, page, pageSize: PAGE_SIZE };
  const found = useQuery(JSON.stringify(params), () => adminApi.catalogProducts(params), listing);

  const cards = useMemo(() => {
    const movement = new Map((overview.data?.categories ?? []).map((row) => [row.id, row]));
    const rows = (categories.data ?? []).map((category) => ({ ...category, movement: movement.get(category.id) }));
    if (sort === 'count') return rows.sort((a, b) => b.products - a.products);
    if (sort === 'change') return rows.sort((a, b) => (b.movement?.changePercent ?? -1e9) - (a.movement?.changePercent ?? -1e9));
    return rows.sort((a, b) => a.name.localeCompare(b.name));
  }, [categories.data, overview.data, sort]);

  return (
    <>
      <PageHead title={c.title} sub={c.sub} />
      <PlatformEntries />
      {overview.data?.marginPercent != null && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard index={0} label={c.marginHint} value={signed(overview.data.marginPercent)} icon={<Percent size={18} />} />
          <StatCard index={1} label={t.admin.market.products} value={groupDigits(overview.data.products)} icon={<Boxes size={18} />} />
        </div>
      )}
      <Filters
        search={search}
        onSearch={(v) => {
          setSearch(v);
          setPage(1);
        }}
        basis={basis}
        onBasis={(b) => {
          setBasis(b);
          setPage(1);
        }}
      />

      {listing ? (
        <Panel title={found.data ? c.found(found.data.total) : c.title} action={found.data && <span className="text-xs text-muted">{c.month(found.data.month)}</span>}>
          {found.error ? (
            <ErrorState error={found.error} onRetry={found.reload} />
          ) : !found.data ? (
            <TableSkeleton />
          ) : found.data.products.length === 0 ? (
            <EmptyState text={c.empty} />
          ) : (
            <>
              <ProductsTable products={found.data.products} dim={found.loading} />
              <Pager page={page} pageSize={PAGE_SIZE} total={found.data.total} onPage={setPage} />
            </>
          )}
        </Panel>
      ) : categories.error ? (
        <ErrorState error={categories.error} onRetry={categories.reload} />
      ) : !categories.data ? (
        <TableSkeleton rows={8} />
      ) : categories.data.length === 0 ? (
        <EmptyState text={c.onlyPlatform} />
      ) : (
        <>
          <div className="flex justify-end">
            <Segmented<Sort>
              label={c.title}
              value={sort}
              onChange={setSort}
              options={[
                { value: 'name', label: c.sort.name },
                { value: 'change', label: c.sort.change },
                { value: 'count', label: c.sort.count },
              ]}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {cards.map((category, i) => (
              <motion.button
                key={category.id}
                type="button"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(i, 12) * 0.02, duration: 0.3 }}
                onClick={() => navigate(`/admin/catalog/${encodeURIComponent(category.id)}`)}
                className="rounded-2xl border border-line bg-surface p-4 text-left shadow-card transition-colors hover:border-[#1c7f86]"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-[15px] leading-snug font-semibold">{category.name}</p>
                  <ChangeBadge value={category.movement?.changePercent} className="shrink-0 text-[12.5px]" />
                </div>
                <p className="mt-1 flex items-center gap-1.5 text-[13px] text-muted">
                  <Boxes size={14} aria-hidden /> {c.products(category.products)}
                  {category.movement ? ` · ${c.sellers(category.movement.sellers)}` : ''}
                </p>
                {category.movement?.marginPercent != null && (
                  <p className="mt-1 text-[13px] text-muted">
                    {c.avgMargin}: <span className="font-semibold text-ink num">{signed(category.movement.marginPercent)}</span>
                  </p>
                )}
                <div className="mt-3">
                  <Spark values={category.movement?.index ?? []} />
                </div>
              </motion.button>
            ))}
          </div>
        </>
      )}
    </>
  );
}

export function AdminCatalogCategory() {
  const { t } = useLanguage();
  const c = t.admin.catalog;
  const { categoryId = '' } = useParams();
  const [search, setSearch] = useState('');
  const [basis, setBasis] = useState<Basis>('all');
  const [page, setPage] = useState(1);
  const categories = useQuery('catalog-categories', () => adminApi.categories());
  const params = { category: categoryId, q: search.trim() || undefined, priceBasis: basis === 'all' ? undefined : basis, page, pageSize: PAGE_SIZE };
  const list = useQuery(JSON.stringify(params), () => adminApi.catalogProducts(params));
  const category = categories.data?.find((row) => row.id === categoryId);

  return (
    <>
      <Link to="/admin/catalog" className="inline-flex items-center gap-1.5 text-[13px] text-muted hover:text-ink">
        <ArrowLeft size={14} aria-hidden /> {c.back}
      </Link>
      <PageHead title={category?.name ?? '…'} sub={list.data ? `${c.products(list.data.total)} · ${c.month(list.data.month)}` : undefined} />
      <Filters
        search={search}
        onSearch={(v) => {
          setSearch(v);
          setPage(1);
        }}
        basis={basis}
        onBasis={(b) => {
          setBasis(b);
          setPage(1);
        }}
      />
      <Panel className={cn(list.loading && list.data && 'opacity-90')}>
        {list.error ? (
          <ErrorState error={list.error} onRetry={list.reload} />
        ) : !list.data ? (
          <TableSkeleton />
        ) : list.data.products.length === 0 ? (
          <EmptyState text={c.empty} />
        ) : (
          <>
            <ProductsTable products={list.data.products} dim={list.loading} />
            <Pager page={page} pageSize={PAGE_SIZE} total={list.data.total} onPage={setPage} />
          </>
        )}
      </Panel>
    </>
  );
}
