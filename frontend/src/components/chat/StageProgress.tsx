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

/** Four segments, one per stage: the filled ones are done, the label names the current one. */
export function StageProgress({ stage, className }: { stage: Stage; className?: string }) {
  const { t } = useLanguage();
  const index = STAGES.indexOf(stage);
  return (
    <ol className={cn('flex w-full gap-1.5', className)} aria-label={t.stages.step(index + 1, STAGES.length)}>
      {STAGES.map((s, i) => (
        <li key={s} className="min-w-0 flex-1" aria-current={i === index ? 'step' : undefined}>
          <span className={cn('block h-1 rounded-full transition-colors duration-300', i <= index ? 'bg-brand' : 'bg-surface-3')} />
          <span className={cn('mt-1.5 block truncate text-xs', i === index ? 'font-semibold text-ink' : 'text-subtle')}>{t.stages[s]}</span>
        </li>
      ))}
    </ol>
  );
}
