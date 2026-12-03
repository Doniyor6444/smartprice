import { Inject, Injectable, Logger } from '@nestjs/common';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';
import { APP_CONFIG, AppConfig } from '../../common/config';
import { BUSINESS_TYPES, BusinessType, COST_CATEGORIES, COST_PERS, COST_TYPES } from '../../common/domain';
import type { Locale } from '../../common/i18n';
import { latinToCyrillic } from '../../common/translit';
import { AiService } from '../ai/ai.service';
import type { LocalizedChecklistItem } from './knowledge.service';

const localized = z.object({ uz: z.string().min(1), 'uz-Cyrl': z.string().min(1), ru: z.string().min(1) });

const componentSchema = z.object({
  key: z.string().regex(/^[a-z][a-z0-9_]*$/),
  category: z.enum(COST_CATEGORIES),
  type: z.enum(COST_TYPES),
  per: z.enum(COST_PERS),
  required: z.boolean(),
  name: localized,
  question: localized,
  hint: localized,
  /** What to look up in the official reference prices when the seller does not know the cost. */
  referenceQuery: z.string().min(2).optional(),
});

const templateSchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9_]*$/),
  name: localized,
  businessType: z.enum(BUSINESS_TYPES),
  /** Lower-case words or phrases (Uzbek Latin and Russian) that give this kind of business away in a product name. */
  keywords: z.array(z.string().min(2)).min(1),
  components: z.array(componentSchema).min(1),
});

const fileSchema = z.object({ version: z.number(), templates: z.array(templateSchema).min(1) });

type Template = z.infer<typeof templateSchema>;

export interface CostTemplateSummary {
  id: string;
  name: string;
  businessType: BusinessType;
}

/** A question about one cost. `component` tells a template question from a general checklist one. */
export interface CostQuestion extends LocalizedChecklistItem {
  component: boolean;
  referenceQuery?: string;
}

const pickSchema = z.object({ id: z.string() });

/**
 * What each kind of business spends money on: a baker on flour and the oven, a cement plant on clinker
 * and energy. One entry in data/cost-templates.json per kind; adding a kind needs no code.
 */
@Injectable()
export class CostTemplateService {
  private readonly logger = new Logger(CostTemplateService.name);
  private readonly templates: Template[];
  private readonly keywords: Map<string, string[]>;

  constructor(
    @Inject(APP_CONFIG) config: AppConfig,
    private readonly ai: AiService,
  ) {
    const file = resolve(process.cwd(), config.DATA_DIR, 'cost-templates.json');
    this.templates = fileSchema.parse(JSON.parse(readFileSync(file, 'utf8'))).templates;
    const seen = new Set<string>();
    for (const template of this.templates) {
      if (seen.has(template.id)) throw new Error(`cost-templates.json: template "${template.id}" is listed twice`);
      seen.add(template.id);
      const keys = template.components.map((c) => c.key);
      if (new Set(keys).size !== keys.length) throw new Error(`cost-templates.json: template "${template.id}" repeats a component key`);
    }
    // A seller may type the Uzbek word in Cyrillic; the file lists it once, in Latin.
    this.keywords = new Map(
      this.templates.map((template) => {
        const words = template.keywords.map(normalize);
        return [template.id, [...new Set([...words, ...words.filter((w) => /[a-z]/.test(w)).map(latinToCyrillic)])]];
      }),
    );
  }

  has(id: string | null | undefined): boolean {
    return this.templates.some((t) => t.id === id);
  }

  list(locale: Locale): CostTemplateSummary[] {
    return this.templates.map((t) => ({ id: t.id, name: t.name[locale], businessType: t.businessType }));
  }

  summary(id: string | null | undefined, locale: Locale): CostTemplateSummary | null {
    return this.list(locale).find((t) => t.id === id) ?? null;
  }

  components(id: string | null | undefined, locale: Locale): CostQuestion[] {
    const template = this.templates.find((t) => t.id === id);
    if (!template) return [];
    return template.components.map((c) => ({
      key: c.key,
      category: c.category,
      type: c.type,
      per: c.per,
      required: c.required,
      hidden: false,
      name: c.name[locale],
      question: c.question[locale],
      hint: c.hint[locale],
      component: true,
      ...(c.referenceQuery ? { referenceQuery: c.referenceQuery } : {}),
    }));
  }

  /**
   * The kind of business a product name points to, by keywords alone. `ambiguous` means the name fits
   * several kinds equally well (cement is both made and resold) and nothing else told them apart.
   */
  match(name: string, businessType?: string | null): { id: string | null; ambiguous: boolean; candidates: string[] } {
    const text = normalize(name);
    const tokens = text.split(' ');
    let found = this.templates
      .map((template) => ({ template, weight: Math.max(0, ...this.keywords.get(template.id)!.filter((kw) => hits(kw, text, tokens)).map((kw) => kw.length)) }))
      .filter((m) => m.weight > 0);
    const sameKind = found.filter((m) => m.template.businessType === businessType);
    if (sameKind.length > 0) found = sameKind;
    if (found.length === 0) return { id: null, ambiguous: false, candidates: [] };
    const top = Math.max(...found.map((m) => m.weight));
    const best = found.filter((m) => m.weight === top).map((m) => m.template.id);
    return { id: best[0], ambiguous: best.length > 1, candidates: best };
  }

  /** Keywords first; a model is asked only when they do not decide. Null when the product fits no template. */
  async detect(name: string, businessType?: string | null): Promise<string | null> {
    const byRules = this.match(name, businessType);
    if ((byRules.id && !byRules.ambiguous) || !this.ai.available) return byRules.id;

    const offered = this.templates.filter((t) => byRules.candidates.length === 0 || byRules.candidates.includes(t.id));
    try {
      const { id } = await this.ai.extract({
        task: 'pick_cost_template',
        tier: 'fast',
        system:
          'You classify a product or service sold by a small business in Uzbekistan. Choose the one kind of business from the list that best describes how this seller earns money on it. ' +
          'Answer with the id exactly as listed. Answer "none" when no kind fits.',
        prompt: `Product: ${name}\n${businessType ? `The seller says the business is: ${businessType}\n` : ''}\nKinds:\n${offered.map((t) => `${t.id} — ${t.name.ru} / ${t.name.uz} (${t.businessType})`).join('\n')}\nnone — nothing fits`,
        schema: pickSchema,
      });
      if (offered.some((t) => t.id === id)) return id;
      if (id === 'none' && !byRules.id) return null;
    } catch (error) {
      this.logger.warn(`could not pick a cost template for "${name}": ${(error as Error).message}`);
    }
    return byRules.id;
  }
}

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[ʻʼ’‘`]/g, "'")
    .replace(/ё/g, 'е')
    .split(/[^\p{L}\p{N}'-]+/u)
    .filter(Boolean)
    .join(' ');
}

/** Short words must match exactly ("non" is not "nonushta"); longer ones may carry an ending ("ko'ylagi", "телефоны"). */
function hits(keyword: string, text: string, tokens: string[]): boolean {
  if (keyword.includes(' ')) return ` ${text}`.includes(` ${keyword}`);
  if (keyword.length <= 3) return tokens.includes(keyword);
  const stem = keyword.length <= 5 ? keyword : keyword.slice(0, -1);
  return tokens.some((token) => token.startsWith(stem));
}
