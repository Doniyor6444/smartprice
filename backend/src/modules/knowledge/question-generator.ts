import { Injectable, Logger } from '@nestjs/common';
import { z } from 'zod';
import { COST_CATEGORIES, COST_TYPES } from '../../common/domain';
import type { Locale } from '../../common/i18n';
import { AiService } from '../ai/ai.service';
import { CostTemplateService } from './cost-template.service';

const MIN_QUESTIONS = 3;
const MAX_QUESTIONS = 8;

const generatedSchema = z.object({
  questions: z
    .array(
      z.object({
        name: z.string().trim().min(2).max(60).describe('Short name of the cost, 1-4 words'),
        question: z.string().trim().min(8).max(300).describe('The question to the seller, one sentence ending with a question mark'),
        hint: z.string().trim().min(3).max(300).describe('One sentence that helps a seller who does not know the figure work it out'),
        category: z.enum(COST_CATEGORIES),
        per: z.enum(['unit', 'month']).describe('unit: the cost of one unit of the product. month: a sum paid per month'),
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

/**
 * Has a model write the cost questions for one particular product: honey is asked about hives and jars,
 * not about "raw materials". The application still asks them one by one and does the recording; the
 * kind-of-business template is the model's example and the fallback when it fails.
 */
@Injectable()
export class QuestionGenerator {
  private readonly logger = new Logger(QuestionGenerator.name);

  constructor(
    private readonly ai: AiService,
    private readonly templates: CostTemplateService,
  ) {}

  async generate(productName: string, businessType: string | null | undefined, templateId: string | null, locale: Locale): Promise<StoredQuestion[] | null> {
    if (!this.ai.available) return null;
    const example = this.templates.components(templateId, locale);
    try {
      const { questions } = await this.ai.extract({
        task: 'generate_cost_questions',
        tier: 'fast',
        system:
          `You prepare the questions an assistant will ask a seller in Uzbekistan to work out what one unit of their product costs them. ` +
          `Write ${MIN_QUESTIONS + 1} to 6 questions about the costs specific to THIS product: what it is made of or bought for, its packaging, the energy and work that go into it, getting it to the seller. ` +
          `Name the actual things (for honey: bee colonies, sugar syrup, jars), not general words like "raw materials". Most important cost first. ` +
          `Each question asks for one sum of money in so'm, either per one unit of the product or per month. ` +
          `Do not ask about rent, taxes, advertising, commissions or the selling price: those are asked separately. Do not state any prices yourself. ` +
          `Write name, question and hint in ${LANGUAGE[locale]}, politely and simply.`,
        prompt:
          `Product: ${productName}\n` +
          (businessType ? `Kind of business: ${businessType}\n` : '') +
          (example.length ? `\nQuestions usually asked for this kind of business (an example of form; adapt them to the product):\n${example.map((c) => `- ${c.name} [${c.category}, per ${c.per}]: ${c.question}`).join('\n')}` : ''),
        schema: generatedSchema,
      });
      const seen = new Set<string>();
      const usable = questions.filter((item) => {
        const id = item.name.toLowerCase();
        if (!item.question.includes('?') || seen.has(id)) return false;
        seen.add(id);
        return true;
      });
      if (usable.length < MIN_QUESTIONS) {
        this.logger.warn(`the model wrote only ${usable.length} usable questions for "${productName}"; using the template`);
        return null;
      }
      return usable.slice(0, MAX_QUESTIONS).map((item, index) => ({
        key: `q${index + 1}`,
        name: item.name,
        question: item.question,
        hint: item.hint,
        category: item.category,
        per: item.per,
        type: item.per === 'month' ? 'fixed' : 'variable',
        // Always asked: a seller without this cost says so. An optional question would never be asked at all.
        required: true,
      }));
    } catch (error) {
      this.logger.warn(`could not write questions for "${productName}": ${(error as Error).message}`);
      return null;
    }
  }
}
