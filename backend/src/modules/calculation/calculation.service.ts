import { Injectable } from '@nestjs/common';
import type { Product } from '@prisma/client';
import { CostCategory } from '../../common/domain';
import { Locale, MessageKey, t } from '../../common/i18n';
import { PrismaService } from '../../common/prisma.service';
import { calculate, Calculation } from './calculation';

export interface WarningDto {
  code: string;
  message: string;
}

export function warning(code: MessageKey, locale: Locale): WarningDto {
  return { code, message: t(code, locale) };
}

export function toCalculationDto(calc: Calculation, locale: Locale) {
  return {
    unitCost: calc.unitCost,
    variablePerUnit: calc.variablePerUnit,
    fixedPerUnit: calc.fixedPerUnit,
    fixedPerMonth: calc.fixedPerMonth,
    monthlyVolume: calc.monthlyVolume,
    breakdown: calc.breakdown.map((line) => ({ ...line, label: t(`CAT_${line.category}` as MessageKey, locale) })),
    rates: calc.rates,
    warnings: calc.warnings.map((code) => warning(code, locale)),
  };
}

@Injectable()
export class CalculationService {
  constructor(private readonly prisma: PrismaService) {}

  /** Unit cost from the product's confirmed costs only; suggestions do not count until accepted. */
  async forProduct(product: Product): Promise<Calculation> {
    const costs = await this.prisma.cost.findMany({ where: { productId: product.id, status: 'confirmed' } });
    return calculate(
      costs.map((c) => ({
        category: c.category as CostCategory,
        type: c.type as 'variable' | 'fixed',
        amount: Number(c.amount),
        per: c.per as 'unit' | 'batch' | 'month',
        batchSize: c.batchSize,
      })),
      product.monthlyVolume,
      { taxPercent: product.taxPercent, commissionPercent: product.commissionPercent, defectPercent: product.defectPercent },
    );
  }
}
