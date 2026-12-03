import { Injectable } from '@nestjs/common';
import { Prisma, type Product } from '@prisma/client';
import { z } from 'zod';
import { BUSINESS_TYPES, percent, Stage } from '../../common/domain';
import { AppError } from '../../common/errors';
import { newId } from '../../common/ids';
import type { Locale } from '../../common/i18n';
import { PrismaService } from '../../common/prisma.service';
import { assertValidRates } from '../calculation/calculation';
import { openingQuestion } from '../chat/guided-fallback';
import { CostTemplateService } from '../knowledge/cost-template.service';
import { QuestionGenerator } from '../knowledge/question-generator';
import { QuestionService } from '../knowledge/question.service';
import { ProductNormalizer } from './product-normalizer';

const details = {
  businessType: z.enum(BUSINESS_TYPES).optional(),
  unit: z.string().trim().min(1).max(30).optional(),
  monthlyVolume: z.number().int().min(1).max(100_000_000).optional(),
  region: z.string().trim().min(1).max(60).optional(),
};

export const createProductSchema = z.object({ name: z.string().trim().min(2).max(120), ...details });

export const updateProductSchema = z.object({
  ...details,
  /** Id from GET /cost-templates, or null to go back to the general checklist. */
  costTemplate: z.string().trim().min(1).max(60).nullable().optional(),
  rates: z.object({ taxPercent: percent, commissionPercent: percent, defectPercent: percent }).partial().optional(),
});

export type ProductDetails = z.infer<z.ZodObject<typeof details>>;

export interface ProductDto {
  id: string;
  name: string;
  category: string | null;
  businessType: string | null;
  unit: string | null;
  monthlyVolume: number | null;
  region: string | null;
  stage: Stage;
  /** Which kind-of-business template the cost questions follow; null when none applies. */
  costTemplate: string | null;
  rates: { taxPercent: number; commissionPercent: number; defectPercent: number };
}

export function toProductDto(product: Product): ProductDto {
  return {
    id: product.id,
    name: product.name,
    category: product.category,
    businessType: product.businessType,
    unit: product.unit,
    monthlyVolume: product.monthlyVolume,
    region: product.region,
    stage: product.stage as Stage,
    costTemplate: product.costTemplate,
    rates: { taxPercent: product.taxPercent, commissionPercent: product.commissionPercent, defectPercent: product.defectPercent },
  };
}

@Injectable()
export class ProductService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly questions: QuestionService,
    private readonly templates: CostTemplateService,
    private readonly generator: QuestionGenerator,
    private readonly normalizer: ProductNormalizer,
  ) {}

  async create(userId: string, input: z.infer<typeof createProductSchema>, locale: Locale) {
    // Templates steer the guided conversation only; a free conversation keeps the general checklist.
    const [normalized, costTemplate] = await Promise.all([this.normalizer.normalize(input.name), this.questions.guided ? this.templates.detect(input.name, input.businessType) : null]);
    // The model writes the questions for this very product; the template is its example and the fallback.
    const costQuestions = this.questions.guided ? await this.generator.generate(input.name, input.businessType, costTemplate, locale) : null;
    // Open with the question the first answer will be recorded under: the conversation walks the required ones.
    const open = this.questions.pending({ businessType: input.businessType ?? null, addressedCategories: [], costTemplate, answeredComponents: [], costQuestions }, locale);
    const first = open.find((item) => item.required) ?? open[0];
    const firstMessage = openingQuestion({ unit: input.unit ?? null, monthlyVolume: input.monthlyVolume ?? null }, first.question, locale);
    const id = newId('prd');
    const [product] = await this.prisma.$transaction([
      this.prisma.product.create({
        data: {
          id,
          userId,
          name: input.name,
          normalizedName: normalized.normalizedName,
          brand: normalized.brand,
          category: normalized.category || null,
          searchQueries: normalized.searchQueries,
          businessType: input.businessType,
          unit: input.unit,
          monthlyVolume: input.monthlyVolume,
          region: input.region,
          costTemplate,
          ...(costQuestions ? { costQuestions } : {}),
        },
      }),
      this.prisma.message.create({ data: { id: newId('msg'), productId: id, role: 'assistant', content: firstMessage } }),
    ]);
    return { ...toProductDto(product), firstMessage };
  }

  async listOwned(userId: string): Promise<Product[]> {
    return this.prisma.product.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: 200 });
  }

  /** Loads a product and hides other users' products behind a 404. */
  async getOwned(userId: string, productId: string): Promise<Product> {
    const product = await this.prisma.product.findFirst({ where: { id: productId, userId } });
    if (!product) throw AppError.notFound('PRODUCT_NOT_FOUND');
    return product;
  }

  async update(product: Product, input: z.infer<typeof updateProductSchema>): Promise<Product> {
    const { rates, ...fields } = input;
    if (fields.costTemplate && !this.templates.has(fields.costTemplate)) throw new AppError('VALIDATION_ERROR', 400, [{ path: 'costTemplate', message: 'unknown template' }]);
    const nextRates = {
      taxPercent: rates?.taxPercent ?? product.taxPercent,
      commissionPercent: rates?.commissionPercent ?? product.commissionPercent,
      defectPercent: rates?.defectPercent ?? product.defectPercent,
    };
    assertValidRates(nextRates);
    // Picking a template by hand replaces the questions written for the product, and starts them afresh.
    const templateChange = fields.costTemplate !== undefined && fields.costTemplate !== product.costTemplate ? { costQuestions: Prisma.DbNull, answeredComponents: [] } : {};
    await this.prisma.product.update({ where: { id: product.id }, data: { ...fields, ...nextRates, ...templateChange } });
    // A tax given as a share of the price answers the checklist's tax question; do not ask for it again as a monthly sum.
    if (rates?.taxPercent !== undefined) await this.markAddressed(product.id, ['tax']);
    return this.refreshStage(product.id);
  }

  /**
   * Records that whole cost categories are dealt with (a cost entered by hand, a category declined).
   * That also settles the template's or the model's questions in those categories, which nothing else
   * outside the guided conversation could do.
   */
  async markAddressed(productId: string, categories: string[]): Promise<void> {
    if (categories.length === 0) return;
    const product = await this.prisma.product.findUniqueOrThrow({ where: { id: productId } });
    const merged = [...new Set([...product.addressedCategories, ...categories])];
    const answered = [...new Set([...product.answeredComponents, ...this.questions.componentKeys(product, categories)])];
    if (merged.length !== product.addressedCategories.length || answered.length !== product.answeredComponents.length) {
      await this.prisma.product.update({ where: { id: productId }, data: { addressedCategories: merged, answeredComponents: answered } });
    }
  }

  /** Settles template questions (answered or declined) so they are not asked again. */
  async markAnswered(productId: string, keys: string[]): Promise<Product> {
    const product = await this.prisma.product.findUniqueOrThrow({ where: { id: productId }, select: { answeredComponents: true } });
    const merged = [...new Set([...product.answeredComponents, ...keys])];
    if (merged.length !== product.answeredComponents.length) {
      await this.prisma.product.update({ where: { id: productId }, data: { answeredComponents: merged } });
    }
    return this.refreshStage(productId);
  }

  async setStage(productId: string, stage: Stage): Promise<Product> {
    return this.prisma.product.update({ where: { id: productId }, data: { stage } });
  }

  /**
   * Moves between `collecting_costs` and `ready_for_market`. A product is ready only when the unit and
   * monthly volume are known, at least one cost is confirmed, no AI suggestion awaits a decision, and
   * every required question (the template's and the general checklist's, logistics included) has been dealt with.
   */
  async refreshStage(productId: string): Promise<Product> {
    const product = await this.prisma.product.findUniqueOrThrow({
      where: { id: productId },
      include: { costs: { select: { status: true } } },
    });
    if (product.stage === 'analyzing_market' || product.stage === 'done') return product;

    const confirmed = product.costs.filter((c) => c.status === 'confirmed').length;
    const awaiting = product.costs.filter((c) => c.status === 'suggested').length;
    const missing = this.questions.missingRequired(product);
    const ready = Boolean(product.unit && product.monthlyVolume) && confirmed > 0 && awaiting === 0 && missing.length === 0;
    const stage: Stage = ready ? 'ready_for_market' : 'collecting_costs';
    return stage === product.stage ? product : this.setStage(productId, stage);
  }
}
