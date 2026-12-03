/**
 * Pieces of the comparison screen (FRONTEND_GUIDE §3.8a, FRONTEND_DESIGN §6 "Solishtirish"):
 * profit curve, cost ring, "my price" slider. Dependency-free SVG, theme tokens only.
 */
import { useId, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { compactSum } from '@/components/charts/LineChart';
import { cn } from '@/utils/cn';
import { groupDigits } from '@/utils/format';

/** Ring colours: brand first, then the admin palette from FRONTEND_DESIGN §2 (at most 6 slices). */
export const SLICE_COLORS = ['var(--color-brand-text)', '#3b6fd4', '#c98a12', '#8a5cd1', '#d4573b', '#4b9bb0'];

// ---------------------------------------------------------------- profit curve
interface CurvePoint {
  price: number;
  profit: number;
  isLoss: boolean;
}

/** Profit against price: the loss side is shaded red, zero is a clear line, the recommended price is marked. */
export function ProfitCurve({ points, marker, ariaLabel, summary }: { points: CurvePoint[]; marker?: { price: number; label: string }; ariaLabel: string; summary?: string }) {
  const reduce = useReducedMotion();
  const clip = useId().replace(/:/g, '');
  const [hover, setHover] = useState<number | null>(null);
  const W = 640;
  const H = 220;
  const P = { t: 16, r: 16, b: 28, l: 64 };

  const geo = useMemo(() => {
    const xs = points.map((p) => p.price);
    const ys = points.map((p) => p.profit);
    const x0 = Math.min(...xs);
    const x1 = Math.max(...xs);
    const y0 = Math.min(0, ...ys);
    const y1 = Math.max(0, ...ys);
    const pad = (y1 - y0) * 0.1 || 1;
    const x = (v: number) => P.l + ((v - x0) / (x1 - x0 || 1)) * (W - P.l - P.r);
    const y = (v: number) => P.t + (1 - (v - (y0 - pad)) / (y1 - y0 + 2 * pad)) * (H - P.t - P.b);
    return { x, y, x0, x1, y0: y0 - pad, y1: y1 + pad };
  }, [points]);

  if (points.length < 2) return null;
  const { x, y } = geo;
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.price).toFixed(1)} ${y(p.profit).toFixed(1)}`).join('');
  const area = `${line}L${x(points[points.length - 1].price)} ${y(0)}L${x(points[0].price)} ${y(0)}Z`;
  const zero = y(0);
  const tick = (v: number) => compactSum(v);
  const hp = hover != null ? points[hover] : null;

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full touch-pan-y overflow-visible"
        role="img"
        aria-label={ariaLabel}
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          const sx = ((e.clientX - box.left) / box.width) * W;
          let best = 0;
          points.forEach((p, i) => Math.abs(x(p.price) - sx) < Math.abs(x(points[best].price) - sx) && (best = i));
          setHover(best);
        }}
      >
        <defs>
          <clipPath id={`${clip}l`}>
            <rect x={0} y={zero} width={W} height={H} />
          </clipPath>
          <clipPath id={`${clip}p`}>
            <rect x={0} y={0} width={W} height={zero} />
          </clipPath>
        </defs>
        {[geo.y1, (geo.y1 + geo.y0) / 2, geo.y0].map((v) => (
          <text key={v} x={P.l - 8} y={y(v)} dy="0.32em" textAnchor="end" className="fill-subtle text-[11px] num">
            {tick(v)}
          </text>
        ))}
        <path d={area} className="fill-danger-soft" clipPath={`url(#${clip}l)`} />
        <path d={area} fill="var(--color-brand-soft)" clipPath={`url(#${clip}p)`} />
        <line x1={P.l} x2={W - P.r} y1={zero} y2={zero} className="stroke-ink" strokeWidth={1.2} />
        <motion.path
          d={line}
          fill="none"
          stroke="var(--color-brand-text)"
          strokeWidth={2.5}
          strokeLinejoin="round"
          initial={reduce ? false : { pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.4, ease: 'easeOut' }}
        />
        {points.map((p, i) => (
          <circle key={i} cx={x(p.price)} cy={y(p.profit)} r={hover === i ? 4.5 : 3} fill="var(--surface)" stroke={p.isLoss ? 'var(--danger)' : 'var(--color-brand-text)'} strokeWidth={2} />
        ))}
        {marker && marker.price >= geo.x0 && marker.price <= geo.x1 && (
          <g>
            <line x1={x(marker.price)} x2={x(marker.price)} y1={P.t} y2={H - P.b} className="stroke-ink" strokeDasharray="4 4" strokeWidth={1} />
            <text x={x(marker.price) + 6} y={P.t + 10} className="fill-ink text-[11px] font-semibold">
              {marker.label} · {groupDigits(marker.price)}
            </text>
          </g>
        )}
        {[points[0], points[points.length - 1]].map((p) => (
          <text key={p.price} x={x(p.price)} y={H - 8} textAnchor={p === points[0] ? 'start' : 'end'} className="fill-muted text-[11.5px] num">
            {groupDigits(p.price)}
          </text>
        ))}
      </svg>
      {hp && (
        <div className="pointer-events-none absolute top-0 right-0 rounded-xl border border-line bg-surface px-3 py-2 text-xs shadow-pop" role="status">
          <p className="font-semibold num">{groupDigits(hp.price)} so'm</p>
          <p className={cn('num', hp.isLoss ? 'text-danger' : 'text-brand-text')}>
            {hp.isLoss ? '▼' : '▲'} {groupDigits(hp.profit)}
          </p>
        </div>
      )}
      {summary && <p className="mt-2 text-xs text-muted">{summary}</p>}
    </div>
  );
}

// ---------------------------------------------------------------- cost ring
export function CostRing({ slices, total, totalLabel }: { slices: { label: string; value: number; percent: number }[]; total: number; totalLabel: string }) {
  const reduce = useReducedMotion();
  const R = 52;
  const C = 2 * Math.PI * R;
  // More than 6 slices go into "boshqalar" (FRONTEND_DESIGN §13).
  const top = slices.slice(0, 5);
  const rest = slices.slice(5);
  const shown = rest.length ? [...top, { label: 'Boshqalar', value: rest.reduce((n, s) => n + s.value, 0), percent: rest.reduce((n, s) => n + s.percent, 0) }] : top;
  let offset = 0;

  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center">
      <div className="relative size-40 shrink-0">
        <svg viewBox="0 0 140 140" className="size-full -rotate-90" role="img" aria-label={`${totalLabel}: ${groupDigits(total)}`}>
          <circle cx="70" cy="70" r={R} fill="none" className="stroke-surface-2" strokeWidth="16" />
          {shown.map((s, i) => {
            const len = (s.percent / 100) * C;
            const el = (
              <motion.circle
                key={s.label}
                cx="70"
                cy="70"
                r={R}
                fill="none"
                stroke={SLICE_COLORS[i]}
                strokeWidth="16"
                strokeDasharray={`${Math.max(0, len - 1.5)} ${C}`}
                strokeDashoffset={-offset}
                initial={reduce ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: i * 0.05, duration: 0.25 }}
              />
            );
            offset += len;
            return el;
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-[11px] text-muted">{totalLabel}</span>
          <span className="text-lg font-bold num">{groupDigits(total)}</span>
        </div>
      </div>
      <ul className="w-full space-y-1.5 text-[13.5px]">
        {shown.map((s, i) => (
          <li key={s.label} className="flex items-center gap-2">
            <span className="size-2.5 shrink-0 rounded-sm" style={{ background: SLICE_COLORS[i] }} aria-hidden />
            <span className="min-w-0 flex-1 truncate">{s.label}</span>
            <span className="font-semibold num">{groupDigits(s.value)}</span>
            <span className="w-12 text-right text-muted num">{s.percent.toFixed(0)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------- my price slider
export function PriceSlider({
  value,
  min,
  max,
  onChange,
  marks,
  breakEven,
  label,
}: {
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
  marks: { value: number; label: string }[];
  breakEven: number | null;
  label: string;
}) {
  const pct = (v: number) => ((v - min) / (max - min || 1)) * 100;
  const step = Math.max(1, 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, max - min))) - 2));
  const loss = breakEven != null ? Math.min(100, Math.max(0, pct(breakEven))) : 0;
  return (
    <div className="pt-7 pb-6">
      <div className="relative h-7">
        {/* track: reddish left of break-even */}
        <div className="absolute inset-x-0 top-1/2 h-2 -translate-y-1/2 overflow-hidden rounded-full bg-surface-2">
          <div className="h-full bg-danger-soft" style={{ width: `${loss}%` }} />
        </div>
        <div className="absolute top-1/2 h-2 -translate-y-1/2 rounded-full bg-brand/60" style={{ left: `${loss}%`, width: `${Math.max(0, pct(value) - loss)}%` }} />
        {marks.map((m) => (
          <div key={m.label} className="absolute top-1/2 -translate-x-1/2" style={{ left: `${pct(m.value)}%` }}>
            <span className="block h-4 w-0.5 -translate-y-1/2 rounded bg-ink/40" aria-hidden />
            <span className="absolute top-3 left-1/2 -translate-x-1/2 text-[10.5px] whitespace-nowrap text-subtle">{m.label}</span>
          </div>
        ))}
        <div className="pointer-events-none absolute -top-7 -translate-x-1/2 rounded-md bg-ink px-2 py-0.5 text-xs font-semibold text-bg num" style={{ left: `${pct(value)}%` }}>
          {groupDigits(value)}
        </div>
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          aria-label={label}
          aria-valuetext={`${groupDigits(value)} so'm`}
          className="absolute inset-0 w-full cursor-pointer appearance-none bg-transparent [&::-moz-range-thumb]:size-7 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-4 [&::-moz-range-thumb]:border-surface [&::-moz-range-thumb]:bg-brand-text [&::-webkit-slider-thumb]:size-7 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-4 [&::-webkit-slider-thumb]:border-surface [&::-webkit-slider-thumb]:bg-brand-text [&::-webkit-slider-thumb]:shadow-pop"
        />
      </div>
    </div>
  );
}
