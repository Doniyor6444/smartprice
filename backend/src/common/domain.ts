import { z } from 'zod';

export const BUSINESS_TYPES = ['production', 'trade', 'service', 'contract'] as const;
export const COST_CATEGORIES = [
  'material',
  'packaging',
  'labor',
  'logistics',
  'rent',
  'utilities',
  'marketing',
  'equipment',
  'tax',
  'commission',
  'other',
] as const;
export const COST_TYPES = ['variable', 'fixed'] as const;
export const COST_PERS = ['unit', 'batch', 'month'] as const;
export const COST_SOURCES = ['user', 'ai', 'file'] as const;
export const COST_STATUSES = ['suggested', 'confirmed', 'rejected'] as const;
export const STAGES = ['collecting_costs', 'ready_for_market', 'analyzing_market', 'done'] as const;

export type BusinessType = (typeof BUSINESS_TYPES)[number];
export type CostCategory = (typeof COST_CATEGORIES)[number];
export type CostType = (typeof COST_TYPES)[number];
export type CostPer = (typeof COST_PERS)[number];
export type Stage = (typeof STAGES)[number];

/** Whole so'm. Upper bound keeps arithmetic far inside the safe-integer range. */
export const MAX_MONEY = 1_000_000_000_000;
export const money = z.number().int().min(0).max(MAX_MONEY);
export const percent = z.number().min(0).max(100);

/**
 * `type` and `per` must agree: fixed costs are monthly, variable costs are per unit or per batch.
 * A batch cost needs the batch size to be spread over units.
 */
export const costShape = z
  .object({
    name: z.string().trim().min(1).max(120),
    category: z.enum(COST_CATEGORIES),
    type: z.enum(COST_TYPES),
    amount: money,
    per: z.enum(COST_PERS),
    batchSize: z.number().int().min(1).max(10_000_000).nullish(),
    hint: z.string().trim().max(300).nullish(),
  })
  .superRefine((cost, ctx) => {
    if ((cost.type === 'fixed') !== (cost.per === 'month')) {
      ctx.addIssue({ code: 'custom', path: ['per'], message: 'fixed costs use per="month"; variable costs use "unit" or "batch"' });
    }
    if (cost.per === 'batch' && !cost.batchSize) {
      ctx.addIssue({ code: 'custom', path: ['batchSize'], message: 'batchSize is required when per="batch"' });
    }
  });

export type CostShape = z.infer<typeof costShape>;
