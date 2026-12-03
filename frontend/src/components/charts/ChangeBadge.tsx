import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { cn } from '@/utils/cn';

/** "+2,1%" with an arrow; a rise is red, a fall teal, so it never relies on colour alone. */
export function ChangeBadge({ value, className }: { value: number | null | undefined; className?: string }) {
  if (value == null) return <span className={cn('text-subtle', className)}>—</span>;
  const Icon = value > 0 ? ArrowUpRight : value < 0 ? ArrowDownRight : Minus;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-0.5 font-semibold num',
        value > 0 ? 'text-danger' : value < 0 ? 'text-[#1c7f86] dark:text-[#5fd3da]' : 'text-muted',
        className,
      )}
    >
      <Icon size={14} aria-hidden />
      {formatPercent(value, true)}
    </span>
  );
}

/** One decimal, comma as the decimal mark: "17,8%" (FRONTEND_GUIDE §2 "Raqamlar"). */
export function formatPercent(value: number, signed = false) {
  const text = Math.abs(value).toFixed(1).replace('.', ',').replace(/,0$/, '');
  return `${signed ? (value > 0 ? '+' : value < 0 ? '−' : '') : value < 0 ? '−' : ''}${text}%`;
}
