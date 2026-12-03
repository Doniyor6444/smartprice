import { motion } from 'framer-motion';
import type { Stage } from '@/api/types';
import { useLanguage } from '@/contexts/LanguageContext';
import { cn } from '@/utils/cn';

export const STAGES: Stage[] = ['collecting_costs', 'ready_for_market', 'analyzing_market', 'done'];

const DOT: Record<Stage, string> = {
  collecting_costs: 'bg-subtle',
  ready_for_market: 'bg-amber-500',
  analyzing_market: 'bg-sky-500',
  done: 'bg-brand',
};

export function StageDot({ stage }: { stage: Stage }) {
  return <span className={cn('size-1.5 shrink-0 rounded-full', DOT[stage])} aria-hidden />;
}

/** "Step 2 of 4" with a progress bar — the pattern from the reference design. */
export function StageProgress({ stage, className }: { stage: Stage; className?: string }) {
  const { t } = useLanguage();
  const index = STAGES.indexOf(stage);
  return (
    <div className={cn('w-full', className)}>
      <div className="mb-1.5 flex items-center justify-between gap-3 text-xs">
        <ol className="flex min-w-0 items-center gap-1 overflow-hidden" aria-label={t.stages.step(index + 1, STAGES.length)}>
          {STAGES.map((s, i) => (
            <li key={s} className={cn('flex shrink-0 items-center gap-1', i > index && 'hidden sm:flex')} aria-current={i === index ? 'step' : undefined}>
              {i > 0 && <span className="text-line-strong" aria-hidden>/</span>}
              <span className={cn(i === index ? 'font-semibold text-ink' : i < index ? 'text-muted' : 'text-subtle')}>{t.stages[s]}</span>
            </li>
          ))}
        </ol>
        <span className="shrink-0 text-muted num">{t.stages.step(index + 1, STAGES.length)}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-surface-3">
        <motion.div
          className="h-full rounded-full bg-brand"
          initial={false}
          animate={{ width: `${((index + 1) / STAGES.length) * 100}%` }}
          transition={{ type: 'spring', duration: 0.6, bounce: 0 }}
        />
      </div>
    </div>
  );
}
