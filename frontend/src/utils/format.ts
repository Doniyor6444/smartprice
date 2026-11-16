import type { Cost } from '@/api/types';
import type { Dictionary } from '@/i18n';

/** 125000 → "125 000" (thin grouping, no decimals: money is always whole so'm). */
export function groupDigits(value: number): string {
  const sign = value < 0 ? '−' : '';
  return sign + Math.round(Math.abs(value)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

/** 125000 → "125 000 so'm" */
export const money = (value: number, t: Dictionary) => `${groupDigits(value)} ${t.meta.currency}`;

export const percent = (value: number) => `${value}%`;

/** "2026-11-11" → "11.11.2026", the way dates are written locally. */
export const shortDate = (iso: string) => iso.slice(0, 10).split('-').reverse().join('.');

export const orDash = <T,>(value: T | null | undefined, render: (v: T) => string) =>
  value === null || value === undefined ? '—' : render(value);

/** "45 000 so'm / dona", "600 000 so'm / 200 dona", "2 000 000 so'm / oy" (FRONTEND_GUIDE §6.3). */
export function costRate(cost: Pick<Cost, 'amount' | 'per' | 'batchSize'>, unit: string, t: Dictionary): string {
  const amount = money(cost.amount, t);
  if (cost.per === 'unit') return `${amount} / ${unit}`;
  if (cost.per === 'batch') return `${amount} / ${groupDigits(cost.batchSize ?? 0)} ${unit}`;
  return `${amount} / ${t.common.month}`;
}

export function relativeDay(iso: string, now = new Date()): 'today' | 'yesterday' | 'earlier' {
  const date = new Date(iso);
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (date.getTime() >= start) return 'today';
  if (date.getTime() >= start - 86_400_000) return 'yesterday';
  return 'earlier';
}
