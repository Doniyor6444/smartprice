import { Inject, Injectable } from '@nestjs/common';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';
import { APP_CONFIG, AppConfig } from '../../common/config';
import { BUSINESS_TYPES, BusinessType, COST_CATEGORIES, COST_PERS, COST_TYPES, CostCategory } from '../../common/domain';
import type { Locale } from '../../common/i18n';

const localized = z.object({ uz: z.string().min(1), 'uz-Cyrl': z.string().min(1), ru: z.string().min(1) });

const itemSchema = z.object({
  key: z.string().min(1),
  category: z.enum(COST_CATEGORIES),
  type: z.enum(COST_TYPES),
  per: z.enum(COST_PERS),
  required: z.boolean(),
  hidden: z.boolean().default(false),
  name: localized,
  question: localized,
  hint: localized,
});

const checklistSchema = z.object({
  version: z.number(),
  businessTypes: z.object(Object.fromEntries(BUSINESS_TYPES.map((type) => [type, z.array(itemSchema).min(1)])) as Record<BusinessType, z.ZodArray<typeof itemSchema>>),
});

export type ChecklistItem = z.infer<typeof itemSchema>;

export interface LocalizedChecklistItem {
  key: string;
  category: CostCategory;
  type: ChecklistItem['type'];
  per: ChecklistItem['per'];
  required: boolean;
  hidden: boolean;
  name: string;
  question: string;
  hint: string;
}

export const DEFAULT_BUSINESS_TYPE: BusinessType = 'production';

/** The curated list of costs each kind of business has. The AI asks from this list; it does not invent one. */
@Injectable()
export class KnowledgeService {
  private readonly checklist: z.infer<typeof checklistSchema>;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    const file = resolve(process.cwd(), config.DATA_DIR, 'checklist.json');
    this.checklist = checklistSchema.parse(JSON.parse(readFileSync(file, 'utf8')));
    for (const type of BUSINESS_TYPES) {
      if (!this.checklist.businessTypes[type].some((item) => item.category === 'logistics' && item.required)) {
        throw new Error(`checklist.json: business type "${type}" must have a required logistics item`);
      }
    }
  }

  items(businessType: string | null | undefined, locale: Locale): LocalizedChecklistItem[] {
    const type = BUSINESS_TYPES.includes(businessType as BusinessType) ? (businessType as BusinessType) : DEFAULT_BUSINESS_TYPE;
    return this.checklist.businessTypes[type].map((item) => ({
      ...item,
      name: item.name[locale],
      question: item.question[locale],
      hint: item.hint[locale],
    }));
  }

  /** Checklist items whose category the conversation has not dealt with yet, in asking order. */
  pending(businessType: string | null | undefined, addressed: readonly string[], locale: Locale): LocalizedChecklistItem[] {
    return this.items(businessType, locale).filter((item) => !addressed.includes(item.category));
  }

  /** Categories that must be dealt with before market analysis may start. */
  missingRequiredCategories(businessType: string | null | undefined, addressed: readonly string[]): CostCategory[] {
    const missing = this.pending(businessType, addressed, 'uz')
      .filter((item) => item.required)
      .map((item) => item.category);
    return [...new Set(missing)];
  }
}
