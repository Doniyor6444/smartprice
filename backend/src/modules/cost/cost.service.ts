import { Injectable } from '@nestjs/common';
import type { Cost } from '@prisma/client';
import { z } from 'zod';
import { CostCategory, costShape, CostShape, money } from '../../common/domain';
import { AppError } from '../../common/errors';
import { newId } from '../../common/ids';
import { PrismaService } from '../../common/prisma.service';
import { QuestionService } from '../knowledge/question.service';
import { ProductService } from '../product/product.service';

export const createCostSchema = costShape;

export const updateCostSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    category: costShape.shape.category,
    type: costShape.shape.type,
    amount: money,
    per: costShape.shape.per,
    batchSize: costShape.shape.batchSize,
  })
  .partial();

export const confirmCostsSchema = z.object({
  items: z.array(z.object({ id: z.string().min(1), accepted: z.boolean(), amount: money.optional() })).min(1).max(100),
});

export const skipCategorySchema = z.object({ category: costShape.shape.category });

export interface CostDto {
  id: string;
  name: string;
  category: CostCategory;
  type: 'variable' | 'fixed';
  amount: number;
  per: 'unit' | 'batch' | 'month';
  batchSize: number | null;
  source: 'user' | 'ai' | 'file';
  status: 'suggested' | 'confirmed' | 'rejected';
  hint: string | null;
}

export function toCostDto(cost: Cost): CostDto {
  return {
    id: cost.id,
    name: cost.name,
    category: cost.category as CostDto['category'],
    type: cost.type as CostDto['type'],
    amount: Number(cost.amount),
    per: cost.per as CostDto['per'],
    batchSize: cost.batchSize,
    source: cost.source as CostDto['source'],
    status: cost.status as CostDto['status'],
    hint: cost.hint,
  };
}

@Injectable()
export class CostService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly products: ProductService,
    private readonly questions: QuestionService,
  ) {}

  async list(productId: string) {
    const [product, costs] = await Promise.all([
      this.prisma.product.findUniqueOrThrow({ where: { id: productId } }),
      this.prisma.cost.findMany({ where: { productId, status: { not: 'rejected' } }, orderBy: { createdAt: 'asc' } }),
    ]);
    const dtos = costs.map(toCostDto);
    return {
      confirmed: dtos.filter((c) => c.status === 'confirmed'),
      suggested: dtos.filter((c) => c.status === 'suggested'),
      missingCategories: this.questions.missingCategories(product),
    };
  }

  /** A cost stated by the user (or read from their words by the assistant): counted immediately. */
  async addConfirmed(productId: string, input: CostShape, source: 'user' | 'ai' = 'user', settlesCategory = true): Promise<CostDto> {
    const cost = await this.prisma.cost.create({ data: { ...toRow(input), id: newId('cst'), productId, source, status: 'confirmed' } });
    // The answer to one template question (flour) leaves the others of its category (yeast) open.
    await this.afterChange(productId, settlesCategory ? [input.category] : []);
    return toCostDto(cost);
  }

  /** Costs proposed by the assistant or read from a file: not counted until the user ticks them. */
  async addSuggested(productId: string, inputs: CostShape[], source: 'ai' | 'file'): Promise<CostDto[]> {
    // A model asked twice "what did I forget?" proposes the same things again; keep one checkbox per cost.
    const existing = await this.prisma.cost.findMany({ where: { productId, status: { not: 'rejected' } }, select: { name: true, category: true } });
    const seen = new Set(existing.map((cost) => costKey(cost)));
    const fresh = inputs.filter((input) => {
      const key = costKey(input);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    if (fresh.length === 0) return [];

    // Rows inserted together would share one timestamp; space them a millisecond apart so every listing keeps their order.
    const now = Date.now();
    const rows = fresh.map((input, index) => ({
      ...toRow(input),
      id: newId('cst'),
      productId,
      source,
      status: 'suggested',
      createdAt: new Date(now + index),
    }));
    await this.prisma.cost.createMany({ data: rows });
    await this.products.refreshStage(productId);
    // One insert gives every row the same timestamp, so keep the order the suggestions were given in.
    const created = await this.prisma.cost.findMany({ where: { id: { in: rows.map((r) => r.id) } } });
    const byId = new Map(created.map((cost) => [cost.id, cost]));
    return rows.flatMap((row) => byId.get(row.id) ?? []).map(toCostDto);
  }

  async confirm(productId: string, input: z.infer<typeof confirmCostsSchema>) {
    const ids = input.items.map((item) => item.id);
    const costs = await this.prisma.cost.findMany({ where: { id: { in: ids }, productId } });
    if (costs.length !== new Set(ids).size) throw AppError.notFound('COST_NOT_FOUND');

    await this.prisma.$transaction(
      input.items.map((item) =>
        this.prisma.cost.update({
          where: { id: item.id },
          data: { status: item.accepted ? 'confirmed' : 'rejected', ...(item.amount !== undefined ? { amount: BigInt(item.amount) } : {}) },
        }),
      ),
    );
    await this.afterChange(productId, costs.map((c) => c.category));
    return this.list(productId);
  }

  /** The user has no such cost: stop asking about the category. */
  async skipCategory(productId: string, category: CostCategory) {
    await this.afterChange(productId, [category]);
    return this.list(productId);
  }

  async update(userId: string, costId: string, input: z.infer<typeof updateCostSchema>): Promise<CostDto> {
    const cost = await this.getOwned(userId, costId);
    const merged = costShape.safeParse({ ...toCostDto(cost), ...input });
    if (!merged.success) {
      const details = merged.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
      throw new AppError('VALIDATION_ERROR', 400, details);
    }
    const updated = await this.prisma.cost.update({ where: { id: costId }, data: toRow(merged.data) });
    await this.afterChange(cost.productId, [merged.data.category]);
    return toCostDto(updated);
  }

  async remove(userId: string, costId: string): Promise<void> {
    const cost = await this.getOwned(userId, costId);
    await this.prisma.cost.delete({ where: { id: costId } });
    await this.products.refreshStage(cost.productId);
  }

  private async getOwned(userId: string, costId: string): Promise<Cost> {
    const cost = await this.prisma.cost.findFirst({ where: { id: costId, product: { userId } } });
    if (!cost) throw AppError.notFound('COST_NOT_FOUND');
    return cost;
  }

  private async afterChange(productId: string, categories: string[]): Promise<void> {
    await this.products.markAddressed(productId, categories);
    await this.products.refreshStage(productId);
  }
}

function toRow(input: CostShape) {
  return {
    name: input.name,
    category: input.category,
    type: input.type,
    amount: BigInt(input.amount),
    per: input.per,
    batchSize: input.per === 'batch' ? (input.batchSize ?? null) : null,
    hint: input.hint ?? null,
  };
}

/** Two costs are the same entry when they share a category and a name, ignoring case and spacing. */
function costKey(cost: { name: string; category: string }): string {
  return `${cost.category}:${cost.name.trim().toLowerCase().replace(/\s+/g, ' ')}`;
}
