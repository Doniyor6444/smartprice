/**
 * Small dependency-free month chart (FRONTEND_API "Bozor kuzatuvi", ADMIN_API §5 "Diagrammalar"):
 * lines (solid or dashed), an optional min–max band, values on the points when there are few
 * months, highlighted alert points, and a tooltip on hover / tap / keyboard focus.
 * Lines draw in on mount; prefers-reduced-motion turns that off.
 */
import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { groupDigits } from '@/utils/format';

export interface ChartSeries {
  key: string;
  label: string;
  values: (number | null)[];
  color: string;
  dashed?: boolean;
  width?: number;
}

interface LineChartProps {
  labels: string[];
  series: ChartSeries[];
  band?: { label: string; min: (number | null)[]; max: (number | null)[]; color: string };
  /** Index → short reason; the point of the first series is ringed in red. */
  alerts?: Record<number, string>;
  height?: number;
  ariaLabel: string;
  /** Extra tooltip line for an index (e.g. the difference in percent). */
  footer?: (index: number) => string | null;
  /** Horizontal reference lines across the whole period (your cost, the recommended price). */
  refs?: { key: string; label: string; value: number; color: string; dashed?: boolean }[];
  /** Formats axis ticks and point values (default: compact money). */
  format?: (v: number, step?: number) => string;
  /** Short text summary under the chart, for screen readers and people in a hurry. */
  summary?: string;
}

const PAD = { top: 22, right: 16, bottom: 28, left: 56 };
const W = 640;

function niceTicks(min: number, max: number, count = 4) {
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const span = max - min;
  const step = 10 ** Math.floor(Math.log10(span / count));
  const nice = [1, 2, 2.5, 5, 10].map((m) => m * step).find((s) => span / s <= count) ?? step * 10;
  const start = Math.floor(min / nice) * nice;
  const ticks: number[] = [];
  for (let v = start; v <= max + nice * 0.001; v += nice) ticks.push(v);
  if (ticks[ticks.length - 1] < max) ticks.push(ticks[ticks.length - 1] + nice);
  return ticks;
}

/** Compact number with as many decimals as `step` needs, comma decimal mark: 1,18M · 996k · 4 500. */
const short = (v: number, step = Math.abs(v) / 100) => {
  const [div, suffix] = Math.abs(v) >= 1e6 ? [1e6, 'M'] : Math.abs(v) >= 1e4 ? [1e3, 'k'] : [1, ''];
  if (div === 1) return groupDigits(v);
  const decimals = Math.min(3, Math.max(0, Math.ceil(-Math.log10(step / div) - 1e-9)));
  return `${(v / div).toFixed(decimals).replace('.', ',').replace(/,?0+$/, (m) => (m.startsWith(',') ? '' : m))}${suffix}`;
};

export function LineChart({ labels, series, band, alerts = {}, height = 260, ariaLabel, footer, refs = [], format, summary }: LineChartProps) {
  const fmt = format ?? short;
  const reduce = useReducedMotion();
  const [hover, setHover] = useState<number | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const n = labels.length;

  const { ticks, x, y } = useMemo(() => {
    const all = [...series.flatMap((s) => s.values), ...(band ? [...band.min, ...band.max] : []), ...refs.map((r) => r.value)].filter((v): v is number => v != null);
    const lo = all.length ? Math.min(...all) : 0;
    const hi = all.length ? Math.max(...all) : 1;
    const pad = (hi - lo) * 0.12 || hi * 0.05 || 1;
    const t = niceTicks(Math.max(0, lo - pad), hi + pad);
    const yMin = t[0];
    const yMax = t[t.length - 1];
    const innerW = W - PAD.left - PAD.right;
    const innerH = height - PAD.top - PAD.bottom;
    return {
      ticks: t,
      x: (i: number) => PAD.left + (n <= 1 ? innerW / 2 : (i / (n - 1)) * innerW),
      y: (v: number) => PAD.top + innerH - ((v - yMin) / (yMax - yMin || 1)) * innerH,
    };
  }, [series, band, height, n, refs]);

  const path = (values: (number | null)[]) => {
    let d = '';
    let pen = false;
    values.forEach((v, i) => {
      if (v == null) return void (pen = false);
      d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`;
      pen = true;
    });
    return d;
  };

  const bandPath = useMemo(() => {
    if (!band) return '';
    const idx = labels.map((_, i) => i).filter((i) => band.min[i] != null && band.max[i] != null);
    if (!idx.length) return '';
    const top = idx.map((i, k) => `${k ? 'L' : 'M'}${x(i)} ${y(band.max[i]!)}`).join('');
    const bottom = [...idx].reverse().map((i) => `L${x(i)} ${y(band.min[i]!)}`).join('');
    return `${top}${bottom}Z`;
  }, [band, labels, x, y]);

  const showValues = n <= 6;
  const main = series[0];

  const pick = (clientX: number) => {
    const box = svg.current?.getBoundingClientRect();
    if (!box || !n) return;
    const sx = ((clientX - box.left) / box.width) * W;
    let best = 0;
    for (let i = 1; i < n; i++) if (Math.abs(x(i) - sx) < Math.abs(x(best) - sx)) best = i;
    setHover(best);
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight') setHover((h) => Math.min(n - 1, (h ?? -1) + 1));
    else if (e.key === 'ArrowLeft') setHover((h) => Math.max(0, (h ?? n) - 1));
    else return;
    e.preventDefault();
  };

  const tipLeft = hover != null ? (x(hover) / W) * 100 : 0;

  return (
    <div className="relative">
      <svg
        ref={svg}
        viewBox={`0 0 ${W} ${height}`}
        className="w-full touch-pan-y overflow-visible outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
        role="img"
        aria-label={ariaLabel}
        tabIndex={0}
        onMouseMove={(e) => pick(e.clientX)}
        onMouseLeave={() => setHover(null)}
        onTouchStart={(e) => pick(e.touches[0].clientX)}
        onTouchMove={(e) => pick(e.touches[0].clientX)}
        onKeyDown={onKey}
        onBlur={() => setHover(null)}
      >
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(tick)} y2={y(tick)} className="stroke-line" strokeWidth={1} />
            <text x={PAD.left - 8} y={y(tick)} dy="0.32em" textAnchor="end" className="fill-subtle text-[11px] num">
              {fmt(tick, ticks[1] - ticks[0] || tick)}
            </text>
          </g>
        ))}
        {labels.map((label, i) => (
          <text key={label + i} x={x(i)} y={height - 8} textAnchor="middle" className="fill-muted text-[11.5px]">
            {label}
          </text>
        ))}

        {bandPath && <path d={bandPath} fill={band!.color} opacity={0.16} />}

        {refs.map((r) => (
          <g key={r.key}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(r.value)} y2={y(r.value)} stroke={r.color} strokeWidth={1.5} strokeDasharray={r.dashed ? '2 4' : undefined} strokeLinecap="round" />
            <text x={W - PAD.right} y={y(r.value) - 5} textAnchor="end" fill={r.color} className="text-[11px] font-semibold">
              {r.label} · {fmt(r.value)}
            </text>
          </g>
        ))}

        {hover != null && <line x1={x(hover)} x2={x(hover)} y1={PAD.top - 6} y2={height - PAD.bottom} className="stroke-line-strong" strokeDasharray="3 3" />}

        {series.map((s, k) => (
          <motion.path
            key={s.key}
            d={path(s.values)}
            fill="none"
            stroke={s.color}
            strokeWidth={s.width ?? 2}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={s.dashed ? '6 5' : undefined}
            initial={reduce || s.dashed ? false : { pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.9, delay: k * 0.12, ease: [0.22, 1, 0.36, 1] }}
          />
        ))}

        {series.map((s) =>
          s.values.map((v, i) =>
            v == null ? null : (
              <circle key={`${s.key}${i}`} cx={x(i)} cy={y(v)} r={hover === i ? 4.5 : s === main ? 3.5 : 2.5} fill="var(--surface)" stroke={s.color} strokeWidth={2} />
            ),
          ),
        )}

        {/* alert rings with a "!" mark (not colour only) */}
        {main &&
          Object.keys(alerts).map((key) => {
            const i = Number(key);
            const v = main.values[i];
            if (v == null) return null;
            return (
              <g key={`alert${i}`} aria-hidden>
                <circle cx={x(i)} cy={y(v)} r={9} fill="none" stroke="var(--danger)" strokeWidth={2} />
                <text x={x(i) + 10} y={y(v) - 10} className="fill-danger text-[12px] font-bold">
                  !
                </text>
              </g>
            );
          })}

        {showValues &&
          main?.values.map((v, i) =>
            v == null ? null : (
              <text key={`v${i}`} x={x(i)} y={y(v) - 11} textAnchor="middle" className="pointer-events-none fill-ink text-[11px] font-semibold num">
                {fmt(v)}
              </text>
            ),
          )}
      </svg>

      {hover != null && (
        <div
          className="pointer-events-none absolute top-0 z-10 w-max max-w-[240px] -translate-x-1/2 rounded-xl border border-line bg-surface px-3 py-2 text-xs shadow-pop"
          style={{ left: `clamp(70px, ${tipLeft}%, calc(100% - 70px))` }}
          role="status"
        >
          <p className="mb-1 font-semibold">{labels[hover]}</p>
          {series.map((s) =>
            s.values[hover] == null ? null : (
              <p key={s.key} className="flex items-center justify-between gap-4">
                <span className="flex items-center gap-1.5 text-muted">
                  <span className="inline-block h-0.5 w-3 rounded" style={{ background: s.color }} />
                  {s.label}
                </span>
                <span className="font-semibold num">{groupDigits(s.values[hover]!)}</span>
              </p>
            ),
          )}
          {band && band.min[hover] != null && (
            <p className="flex items-center justify-between gap-4 text-muted">
              {band.label}
              <span className="num">
                {groupDigits(band.min[hover]!)} – {groupDigits(band.max[hover]!)}
              </span>
            </p>
          )}
          {alerts[hover] && <p className="mt-1 font-semibold text-danger">! {alerts[hover]}</p>}
          {footer?.(hover) && <p className="mt-1 text-muted">{footer(hover)}</p>}
        </div>
      )}

      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        {series.map((s) => (
          <li key={s.key} className="flex items-center gap-1.5">
            <svg width="18" height="6" aria-hidden>
              <line x1="0" x2="18" y1="3" y2="3" stroke={s.color} strokeWidth={s.width ?? 2} strokeDasharray={s.dashed ? '4 3' : undefined} />
            </svg>
            {s.label}
          </li>
        ))}
        {refs.map((r) => (
          <li key={r.key} className="flex items-center gap-1.5">
            <svg width="18" height="6" aria-hidden>
              <line x1="0" x2="18" y1="3" y2="3" stroke={r.color} strokeWidth={1.5} strokeDasharray={r.dashed ? '2 3' : undefined} />
            </svg>
            {r.label}
          </li>
        ))}
        {band && (
          <li className="flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-4 rounded-sm" style={{ background: band.color, opacity: 0.25 }} aria-hidden />
            {band.label}
          </li>
        )}
      </ul>
      {summary && <p className="mt-2 text-xs text-muted">{summary}</p>}
    </div>
  );
}

/** Big sums in words: 2,6 mlrd · 1,2 mln · 4,2 ming (FRONTEND_DESIGN §3). */
export function compactSum(v: number) {
  const a = Math.abs(v);
  const [div, word] = a >= 1e9 ? [1e9, 'mlrd'] : a >= 1e6 ? [1e6, 'mln'] : a >= 1e4 ? [1e3, 'ming'] : [1, ''];
  if (div === 1) return groupDigits(v);
  const n = v / div;
  return `${(Math.abs(n) >= 100 ? n.toFixed(0) : n.toFixed(1)).replace('.', ',').replace(/,0$/, '')} ${word}`;
}

const MONTHS = ['Yan', 'Fev', 'Mar', 'Apr', 'May', 'Iyn', 'Iyl', 'Avg', 'Sen', 'Okt', 'Noy', 'Dek'];
/** "2026-09" → "Sen" (adds the year when the range crosses a year). */
export function monthLabel(month: string, withYear = false) {
  const [y, m] = month.split('-').map(Number);
  const name = MONTHS[(m || 1) - 1];
  return withYear ? `${name} ${String(y).slice(2)}` : name;
}
export const monthLabels = (months: string[]) => {
  const crosses = new Set(months.map((m) => m.slice(0, 4))).size > 1;
  return months.map((m) => monthLabel(m, crosses));
};
