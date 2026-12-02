import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, AppConfig } from '../../common/config';
import type { Locale } from '../../common/i18n';
import { AiService } from '../ai/ai.service';
import { CostQuestion, CostTemplateService, CostTemplateSummary } from './cost-template.service';
import { KnowledgeService } from './knowledge.service';
import { storedQuestionsSchema } from './question-generator';

/** The part of a product that decides which questions remain. */
export interface QuestionState {
  businessType: string | null;
  addressedCategories: string[];
  costTemplate: string | null;
  answeredComponents: string[];
  /** Questions a model wrote for this product; when usable they are asked instead of the template's. */
  costQuestions?: unknown;
}

export interface QuestionProgress {
  template: CostTemplateSummary | null;
  /** True when the questions were written by a model for this very product, false when they come from the template or the general checklist. */
  generatedByAi: boolean;
  answered: number;
  total: number;
  current: { key: string; name: string; question: string; hint: string } | null;
}

/**
 * The questions asked about a product's costs, in order: first those of its template (flour, oven),
 * then the general checklist for what the template does not cover (rent, taxes). A template question
 * is settled by its key; a general one by its cost category, as before templates existed.
 */
@Injectable()
export class QuestionService {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly knowledge: KnowledgeService,
    private readonly templates: CostTemplateService,
    private readonly ai: AiService,
  ) {}

  /**
   * Whether the application leads the conversation question by question (a small local model reads the
   * answers) instead of letting a large model run it freely.
   */
  get guided(): boolean {
    if (this.config.CHAT_MODE !== 'auto') return this.config.CHAT_MODE === 'guided';
    return this.ai.primary === 'ollama';
  }

  /** Every question, with whether it has been dealt with. */
  private all(product: QuestionState, locale: Locale): Array<CostQuestion & { settled: boolean }> {
    const components = this.own(product) ?? this.templates.components(product.costTemplate, locale);
    // Only questions that will be asked cover a category; an optional one must not hide a required general question.
    const covered = new Set<string>(components.filter((c) => c.required).map((c) => c.category));
    const businessType = product.businessType ?? this.templates.summary(product.costTemplate, locale)?.businessType;
    const general = this.knowledge.items(businessType, locale).filter((item) => !covered.has(item.category));
    return [
      ...components.map((c) => ({ ...c, settled: product.answeredComponents.includes(c.key) })),
      ...general.map((item) => ({ ...item, component: false, settled: product.addressedCategories.includes(item.category) })),
    ];
  }

  /** The product's own questions, already in the seller's language, or null when it has none that can be used. */
  private own(product: QuestionState): CostQuestion[] | null {
    if (!product.costQuestions) return null;
    const parsed = storedQuestionsSchema.safeParse(product.costQuestions);
    return parsed.success ? parsed.data.map((item) => ({ ...item, hidden: false, component: true })) : null;
  }

  /** Questions not dealt with yet, in asking order. */
  pending(product: QuestionState, locale: Locale): CostQuestion[] {
    return this.all(product, locale)
      .filter((q) => !q.settled)
      .map(({ settled: _settled, ...question }) => question);
  }

  /** What must still be dealt with before market analysis: template question keys and general categories. */
  missingRequired(product: QuestionState): string[] {
    const open = this.all(product, 'uz').filter((q) => q.required && !q.settled);
    return [...new Set(open.map((q) => (q.component ? q.key : q.category)))];
  }

  /** Keys of the product's own or template questions in these categories: what a cost entered by hand settles. */
  componentKeys(product: QuestionState, categories: readonly string[]): string[] {
    return (this.own(product) ?? this.templates.components(product.costTemplate, 'uz')).filter((c) => categories.includes(c.category)).map((c) => c.key);
  }

  /** The cost categories those open questions belong to, for clients that show what is missing. */
  missingCategories(product: QuestionState): string[] {
    const open = this.all(product, 'uz').filter((q) => q.required && !q.settled);
    return [...new Set(open.map((q) => q.category))];
  }

  progress(product: QuestionState, locale: Locale): QuestionProgress {
    const required = this.all(product, locale).filter((q) => q.required);
    const current = required.find((q) => !q.settled);
    return {
      template: this.templates.summary(product.costTemplate, locale),
      generatedByAi: this.own(product) !== null,
      answered: required.filter((q) => q.settled).length,
      total: required.length,
      current: current ? { key: current.key, name: current.name, question: current.question, hint: current.hint } : null,
    };
  }
}
