import { Injectable } from '@nestjs/common';
import type { Product } from '@prisma/client';
import { z } from 'zod';
import { BUSINESS_TYPES, percent, Stage } from '../../common/domain';
import { AppError } from '../../common/errors';
import { newId } from '../../common/ids';
import type { Locale } from '../../common/i18n';
import { PrismaService } from '../../common/prisma.service';
import { assertValidRates } from '../calculation/calculation';
import { openingQuestion } from '../chat/guided-fallback';
import { WebPriceSearch } from '../collector/web-search';
import { KnowledgeService } from '../knowledge/knowledge.service';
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
    rates: { taxPercent: product.taxPercent, commissionPercent: product.commissionPercent, defectPercent: product.defectPercent },
  };
}

@Injectable()
export class ProductService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly knowledge: KnowledgeService,
    private readonly normalizer: ProductNormalizer,
    private readonly web: WebPriceSearch,
  ) {}

  async create(sessionId: string, input: z.infer<typeof createProductSchema>, locale: Locale) {
    const normalized = await this.normalizer.normalize(input.name);
    const firstMessage = openingQuestion({ unit: input.unit ?? null, monthlyVolume: input.monthlyVolume ?? null }, this.knowledge.pending(input.businessType, [], locale)[0].question, locale);
    const id = newId('prd');
    const [product] = await this.prisma.$transaction([
      this.prisma.product.create({
        data: {
          id,
          sessionId,
          name: input.name,
          normalizedName: normalized.normalizedName,
          category: normalized.category || null,
          searchQueries: normalized.searchQueries,
          businessType: input.businessType,
          unit: input.unit,
          monthlyVolume: input.monthlyVolume,
          region: input.region,
        },
      }),
      this.prisma.message.create({ data: { id: newId('msg'), productId: id, role: 'assistant', content: firstMessage } }),
    ]);
    // Start looking the product up on the web now: by the time the user has typed a first message
    // the chat's online check, and later the market analysis, find the answer waiting.
    void this.web.search(input.name);
    return { ...toProductDto(product), firstMessage };
  }

  /** Loads a product and hides other sessions' products behind a 404. */
  async getOwned(sessionId: string, productId: string): Promise<Product> {
    const product = await this.prisma.product.findFirst({ where: { id: productId, sessionId } });
    if (!product) throw AppError.notFound('PRODUCT_NOT_FOUND');
    return product;
  }

  async update(product: Product, input: z.infer<typeof updateProductSchema>): Promise<Product> {
    const { rates, ...fields } = input;
    const nextRates = {
      taxPercent: rates?.taxPercent ?? product.taxPercent,
      commissionPercent: rates?.commissionPercent ?? product.commissionPercent,
      defectPercent: rates?.defectPercent ?? product.defectPercent,
    };
    assertValidRates(nextRates);
    await this.prisma.product.update({ where: { id: product.id }, data: { ...fields, ...nextRates } });
    // A tax given as a share of the price answers the checklist's tax question; do not ask for it again as a monthly sum.
    if (rates?.taxPercent !== undefined) await this.markAddressed(product.id, ['tax']);
    return this.refreshStage(product.id);
  }

  async markAddressed(productId: string, categories: string[]): Promise<void> {
    if (categories.length === 0) return;
    const product = await this.prisma.product.findUniqueOrThrow({ where: { id: productId }, select: { addressedCategories: true } });
    const merged = [...new Set([...product.addressedCategories, ...categories])];
    if (merged.length !== product.addressedCategories.length) {
      await this.prisma.product.update({ where: { id: productId }, data: { addressedCategories: merged } });
    }
  }

  async setStage(productId: string, stage: Stage): Promise<Product> {
    return this.prisma.product.update({ where: { id: productId }, data: { stage } });
  }

  /**
   * Moves between `collecting_costs` and `ready_for_market`. A product is ready only when the unit and
   * monthly volume are known, at least one cost is confirmed, no AI suggestion awaits a decision, and
   * every required checklist category (logistics included) has been dealt with.
   */
  async refreshStage(productId: string): Promise<Product> {
    const product = await this.prisma.product.findUniqueOrThrow({
      where: { id: productId },
      include: { costs: { select: { status: true } } },
    });
    if (product.stage === 'analyzing_market' || product.stage === 'done') return product;

    const confirmed = product.costs.filter((c) => c.status === 'confirmed').length;
    const awaiting = product.costs.filter((c) => c.status === 'suggested').length;
    const missing = this.knowledge.missingRequiredCategories(product.businessType, product.addressedCategories);
    const ready = Boolean(product.unit && product.monthlyVolume) && confirmed > 0 && awaiting === 0 && missing.length === 0;
    const stage: Stage = ready ? 'ready_for_market' : 'collecting_costs';
    return stage === product.stage ? product : this.setStage(productId, stage);
  }
}
