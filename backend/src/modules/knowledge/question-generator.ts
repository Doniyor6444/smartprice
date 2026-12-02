import { Inject, Injectable, Logger } from '@nestjs/common';
import { z } from 'zod';
import { APP_CONFIG, AppConfig } from '../../common/config';
import { COST_CATEGORIES, COST_TYPES } from '../../common/domain';
import type { Locale } from '../../common/i18n';
import { AiService } from '../ai/ai.service';
import { CostTemplateService } from './cost-template.service';

const MIN_QUESTIONS = 3;
const MAX_QUESTIONS = 8;

const generatedSchema = z.object({
  items: z
    .array(
      z.object({
        name: z.string().trim().max(80).describe('Short noun phrase, 1-4 words'),
        category: z.enum(COST_CATEGORIES),
        per: z.enum(['unit', 'month']).describe('unit: paid for each unit of the product. month: a monthly sum'),
      }),
    )
    .max(20),
});

/** A question as kept on the product: already in the seller's language. */
export const storedQuestionsSchema = z
  .array(
    z.object({
      key: z.string().min(1),
      name: z.string().min(1),
      question: z.string().min(1),
      hint: z.string(),
      category: z.enum(COST_CATEGORIES),
      per: z.enum(['unit', 'month']),
      type: z.enum(COST_TYPES),
      required: z.boolean(),
    }),
  )
  .min(1);
export type StoredQuestion = z.infer<typeof storedQuestionsSchema>[number];

const LANGUAGE: Record<Locale, string> = { uz: 'Uzbek in Latin script', 'uz-Cyrl': 'Uzbek in Cyrillic script', ru: 'Russian' };

/** The sentence around a name is ours: a small model names things well enough, but its Uzbek sentences are not usable. */
const WORDING: Record<Locale, Record<'unit' | 'month', { question: (name: string) => string; hint: string }>> = {
  uz: {
    unit: { question: (name) => `«${name}»: bir birlik mahsulotga necha so'm ketadi?`, hint: "Oylik xarajatni bir oyda sotiladigan miqdorga bo'lsangiz, bir birlikka to'g'ri keladigan summa chiqadi." },
    month: { question: (name) => `«${name}»: oyiga jami necha so'm sarflaysiz?`, hint: "Oxirgi oyda shu maqsadda qilgan to'lovlaringizni qo'shib chiqing." },
  },
  'uz-Cyrl': {
    unit: { question: (name) => `«${name}»: бир бирлик маҳсулотга неча сўм кетади?`, hint: 'Ойлик харажатни бир ойда сотиладиган миқдорга бўлсангиз, бир бирликка тўғри келадиган сумма чиқади.' },
    month: { question: (name) => `«${name}»: ойига жами неча сўм сарфлайсиз?`, hint: 'Охирги ойда шу мақсадда қилган тўловларингизни қўшиб чиқинг.' },
  },
  ru: {
    unit: { question: (name) => `«${name}»: сколько сумов уходит на единицу товара?`, hint: 'Разделите месячный расход на количество, проданное за месяц, — получится сумма на единицу.' },
    month: { question: (name) => `«${name}»: сколько сумов уходит в месяц?`, hint: 'Сложите все выплаты на это за прошлый месяц.' },
  },
};

const letters = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** A name in the alphabet of the seller's language: an English or Russian answer to an Uzbek seller is not shown. */
function inScript(name: string, locale: Locale): boolean {
  const all = letters(name);
  const cyrillic = all.replace(/[^Ѐ-ӿ]/g, '').length;
  const latin = all.replace(/[^a-z]/g, '').length;
  return locale === 'uz' ? cyrillic === 0 : cyrillic >= (cyrillic + latin) * 0.7;
}

/**
 * Has a model name what one particular product costs its seller (honey: bee colonies, sugar, jars) and
 * turns each name into a question. The model supplies only the names; the application writes the
 * sentences, asks them one by one and does the recording. Used for the languages listed in
 * AI_QUESTION_LOCALES; elsewhere, and whenever the model's answer is not good enough, the hand-written
 * template of the product's kind of business is asked instead.
 */
@Injectable()
export class QuestionGenerator {
  private readonly logger = new Logger(QuestionGenerator.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly ai: AiService,
    private readonly templates: CostTemplateService,
  ) {}

  async generate(productName: string, businessType: string | null | undefined, templateId: string | null, locale: Locale): Promise<StoredQuestion[] | null> {
    if (!this.ai.available || !this.config.AI_QUESTION_LOCALES.includes(locale)) return null;
    const example = this.templates.components(templateId, locale);
    try {
      const { items } = await this.ai.extract({
        task: 'generate_cost_questions',
        tier: 'fast',
        system:
          `You help a seller in Uzbekistan list what goes into the cost of one product. Name 5 to 6 concrete things this seller pays for to make or get THIS product: its ingredients or materials, packaging, energy, labour, delivery. ` +
          `Each name is a short noun phrase of 1-4 words in ${LANGUAGE[locale]}, every one different and concrete (for honey: bee colonies, sugar for feeding, glass jars), never the product's own name and never a general word like "raw materials". Most important first. ` +
          `per = unit when the cost is paid for each unit of the product, month when it is a monthly sum (wages, electricity). Do not list rent, taxes or advertising. Do not state prices.`,
        prompt: `Product: ${productName.replace(/\s+/g, ' ')}` + (businessType ? `\nKind of business: ${businessType}` : '') + (example.length ? `\nTypical costs for this kind of business: ${example.map((c) => c.name).join(', ')}` : ''),
        schema: generatedSchema,
      });
      const product = letters(productName);
      const seen = new Set<string>();
      const usable = items.filter((item) => {
        const id = letters(item.name);
        if (item.name.length < 2 || item.name.length > 60 || id.length < 2 || seen.has(id) || id === product || !inScript(item.name, locale)) return false;
        seen.add(id);
        return true;
      });
      if (usable.length < MIN_QUESTIONS) {
        this.logger.warn(`the model named only ${usable.length} usable costs for "${productName}"; using the template`);
        return null;
      }
      return usable.slice(0, MAX_QUESTIONS).map((item, index) => ({
        key: `q${index + 1}`,
        name: item.name,
        question: WORDING[locale][item.per].question(item.name),
        hint: WORDING[locale][item.per].hint,
        category: item.category,
        per: item.per,
        type: item.per === 'month' ? 'fixed' : 'variable',
        // Always asked: a seller without this cost says so. An optional question would never be asked at all.
        required: true,
      }));
    } catch (error) {
      this.logger.warn(`could not name the costs of "${productName}": ${(error as Error).message}`);
      return null;
    }
  }
}
