/** Small building blocks shared by the admin screens (cards, tables, paging, states, period picker). */
import { useEffect, useState, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, RefreshCw, Search, X } from 'lucide-react';
import { ApiFailure, type MonopolyStatus } from '@/api';
import { Button } from '@/components/ui/Button';
import { Segmented, Skeleton } from '@/components/ui/Controls';
import { useLanguage } from '@/contexts/LanguageContext';
import { cn } from '@/utils/cn';

export const TEAL = '#1c7f86';

export function PageHead({ title, sub, action }: { title: string; sub?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-[22px] font-bold tracking-tight sm:text-2xl">{title}</h1>
        {sub && <p className="mt-1 max-w-2xl text-[13.5px] text-muted">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

export function Panel({ title, action, children, className }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn('rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-5', className)}>
      {(title || action) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          {title && <h2 className="text-[15px] font-semibold">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function StatCard({ label, value, icon, tone = 'default', index = 0 }: { label: string; value: ReactNode; icon: ReactNode; tone?: 'default' | 'alert'; index?: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.06, duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
      className="rounded-2xl border border-line bg-surface p-4 shadow-card"
    >
      <span className={cn('flex size-9 items-center justify-center rounded-xl', tone === 'alert' ? 'bg-danger-soft text-danger' : 'bg-[#1c7f86]/10 text-[#1c7f86] dark:text-[#5fd3da]')}>
        {icon}
      </span>
      <p className="mt-3 text-[28px] leading-none font-bold tracking-tight num">{value}</p>
      <p className="mt-1.5 text-[13px] text-muted">{label}</p>
    </motion.div>
  );
}

export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  useEffect(() => {
    const timer = setTimeout(() => text !== value && onChange(text), 300);
    return () => clearTimeout(timer);
  }, [text, value, onChange]);
  return (
    <div className="relative w-full sm:w-72">
      <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-subtle" aria-hidden />
      <input
        type="search"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-9 w-full rounded-lg border border-line-strong bg-surface pr-8 pl-9 text-sm outline-none focus:border-[#1c7f86] [&::-webkit-search-cancel-button]:hidden"
      />
      {text && (
        <button type="button" aria-label="×" onClick={() => setText('')} className="absolute top-1/2 right-2 -translate-y-1/2 p-0.5 text-subtle hover:text-ink">
          <X size={14} />
        </button>
      )}
    </div>
  );
}

export function Pager({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const { t } = useLanguage();
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  return (
    <div className="flex items-center justify-end gap-2 pt-3 text-[13px]">
      <Button variant="outline" size="sm" icon={<ChevronLeft size={14} />} disabled={page <= 1} onClick={() => onPage(page - 1)}>
        {t.admin.prev}
      </Button>
      <span className="px-1 text-muted num">{t.admin.page(page, pages)}</span>
      <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>
        {t.admin.next}
        <ChevronRight size={14} />
      </Button>
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { t } = useLanguage();
  return (
    <div className="flex flex-col items-center gap-3 py-12 text-center">
      <p className="text-sm text-muted">{error instanceof ApiFailure ? error.message : t.admin.loadError}</p>
      <Button variant="outline" size="sm" icon={<RefreshCw size={14} />} onClick={onRetry}>
        {t.common.retry}
      </Button>
    </div>
  );
}

export function TableSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="space-y-2" aria-busy>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-11 w-full rounded-lg" />
      ))}
    </div>
  );
}

export function EmptyState({ text }: { text: string }) {
  return <p className="rounded-xl border border-dashed border-line-strong py-10 text-center text-sm text-muted">{text}</p>;
}

const STATUS_TONE: Record<MonopolyStatus, string> = {
  none: 'bg-surface-2 text-muted',
  pending: 'bg-warn-bg text-warn-ink',
  confirmed: 'bg-[#1c7f86]/12 text-[#1c7f86] dark:text-[#5fd3da]',
  rejected: 'bg-danger-soft text-danger',
};
export function StatusPill({ status }: { status: MonopolyStatus }) {
  const { t } = useLanguage();
  return <span className={cn('inline-flex rounded-full px-2 py-0.5 text-[11.5px] font-semibold whitespace-nowrap', STATUS_TONE[status])}>{t.admin.status[status]}</span>;
}

export const PERIODS = ['4', '6', '12'] as const;
export type Period = (typeof PERIODS)[number];
export function PeriodPicker({ value, onChange }: { value: Period; onChange: (p: Period) => void }) {
  const { t } = useLanguage();
  return <Segmented<Period> label={t.admin.regulator.period} value={value} onChange={onChange} options={PERIODS.map((p) => ({ value: p, label: t.admin.regulator.months(Number(p)) }))} />;
}

/** Table shell: horizontal scroll on narrow screens, sticky header. */
export function DataTable({ head, children, dim }: { head: ReactNode; children: ReactNode; dim?: boolean }) {
  return (
    <div className={cn('scroll-thin overflow-x-auto rounded-xl border border-line transition-opacity', dim && 'opacity-60')}>
      <table className="w-full min-w-[720px] text-[13.5px]">
        <thead className="bg-surface-2 text-left text-xs text-subtle [&_th]:px-3 [&_th]:py-2.5 [&_th]:font-medium">{head}</thead>
        <tbody className="[&_td]:px-3 [&_td]:py-2.5 [&_tr]:border-t [&_tr]:border-line">{children}</tbody>
      </table>
    </div>
  );
}

export const dateTime = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('uz-UZ', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
