import { Injectable } from '@nestjs/common';
import type { Product } from '@prisma/client';
import { z } from 'zod';
import type { CostCategory } from '../../common/domain';
import { money } from '../../common/domain';
import { AppError } from '../../common/errors';
import { Locale, MessageKey, t } from '../../common/i18n';
import { PrismaService } from '../../common/prisma.service';
import { calculate, checkPrice } from '../calculation/calculation';
import { warning, WarningDto } from '../calculation/calculation.service';
import { costStructure, LegalCostInput } from '../legal/cost-structure';
import { assessPrice, LegalAssessment } from '../legal/price-rules';
import { computeStats } from '../market/stats';
import { MonitoringService } from '../monitoring/monitoring.service';
import { OrganizationService } from '../organization/organization.service';
import { matchBenchmark } from './benchmark-match';
import { buildComparison, ComparisonInput, PriceRow, PriceRowKey } from './comparison';

export const benchmarkSchema = z.object({ monitoredProductId: z.string().trim().min(1).max(80).nullable() });
export const comparisonCheckSchema = z.object({ price: money.min(1) });

const ROW_LABEL: Record<PriceRowKey, MessageKey> = {
  BREAK_EVEN: 'PRICE_BREAK_EVEN',
  OFFICIAL: 'PRICE_OFFICIAL',
  SCENARIO_CHEAP: 'SCENARIO_CHEAP',
  SCENARIO_RECOMMENDED: 'SCENARIO_RECOMMENDED',
  SCENARIO_MARKET: 'SCENARIO_MARKET',
  SCENARIO_PREMIUM: 'SCENARIO_PREMIUM',
};
/** A figure about real sellers is shown only when at least this many of them stand behind it. */
const MIN_GROUP = 3;
/** How many of the newest products the platform summary reads. */
const PLATFORM_SCAN = 5000;
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const spaced = (value: number) => String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

/**
 * The comparison screen (stage 5): a seller's product next to the monitored market and the official
 * price, month by month, with a table of prices, a profit curve and a recommendation that respects
 * the price rules of decree 722. Arithmetic only: no model is called here.
 */
@Injectable()
export class ComparisonService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly monitoring: MonitoringService,
    private readonly organizations: OrganizationService,
  ) {}

  async build(product: Product, userId: string, months: number, locale: Locale) {
    const context = await this.context(product, userId, months, locale);
    const { benchmark, structure, calc, input } = context;
    const comparison = buildComparison(input);

    const warnings: WarningDto[] = [];
    if (!benchmark) warnings.push(warning('BENCHMARK_NOT_FOUND', locale));
    else {
      if (product.unit && !same(product.unit, benchmark.view.product.unit)) warnings.push(warning('BENCHMARK_UNIT_DIFFERS', locale));
      if (!input.market && benchmark.view.basis !== 'tariff') warnings.push(warning('BENCHMARK_MARKET_THIN', locale));
    }
    if (comparison?.costAboveMarket) warnings.push(warning('COST_ABOVE_MARKET', locale));
    if (comparison?.costAboveTariff) warnings.push(warning('COST_ABOVE_TARIFF', locale));

    return {
      product: { id: product.id, name: product.name, unit: product.unit, monthlyVolume: product.monthlyVolume },
      benchmark: benchmark ? { ...benchmark.view.product, source: benchmark.source } : null,
      months: benchmark?.view.months.map((m) => m.month) ?? [],
      /** Unnamed sellers' prices by month; null where fewer than three reported. */
      market: benchmark?.view.months.map((m) => (m.median === null ? null : { min: m.min, median: m.median, max: m.max, sellers: m.sellers })) ?? [],
      official: benchmark?.view.months.map((m) => m.officialPrice) ?? [],
      /** Decree 54: what the unit cost is made of. */
      cost: {
        unitCost: calc.unitCost,
        productionCost: structure.productionCost,
        periodExpenses: structure.periodExpenses,
        financialExpenses: structure.financialExpenses,
        fullCost: structure.fullCost,
        excludedPerUnit: structure.excludedPerUnit,
        groups: structure.groups.map((g) => ({ group: g.group, label: t(`COST_GROUP_${g.group}` as MessageKey, locale), amountPerUnit: g.amountPerUnit, percent: g.percent })),
        excluded: structure.excluded,
      },
      breakEvenPrice: comparison?.breakEvenPrice ?? null,
      rows: comparison?.rows.map((row) => this.rowDto(row, locale)) ?? [],
      curve: comparison?.curve ?? [],
      recommendation: comparison ? { ...this.rowDto(comparison.recommendation, locale), basis: comparison.recommendation.basis, summary: t(`REC_${comparison.recommendation.basis}` as MessageKey, locale) } : null,
      legal: comparison ? this.legalDto(comparison.legal, locale) : null,
      warnings,
    };
  }

  /** One price the seller is thinking of: the same figures as a table row, plus what decree 722 says about it. */
  async check(product: Product, userId: string, price: number, locale: Locale) {
    const { input } = await this.context(product, userId, 1, locale);
    if (input.calc.unitCost === 0) throw new AppError('NO_COSTS', 400);
    const legal = assessPrice({ structure: input.structure, rates: input.calc.rates, monthlyVolume: input.calc.monthlyVolume, price, official: input.official, monopolist: input.monopolist });
    const against = (reference: number | null | undefined) => (reference ? Math.round((price / reference - 1) * 1000) / 10 : null);
    return {
      label: t('PRICE_CUSTOM', locale),
      ...checkPrice(input.calc, price),
      vsMarketPercent: against(input.market?.stats.median),
      vsOfficialPercent: against(input.official?.price),
      profitabilityPercent: legal.profitabilityPercent,
      legal: this.legalDto(legal, locale),
    };
  }

  /**
   * What real sellers entered on the platform, for the administrator: per monitored product, how many
   * sellers price it and their typical unit cost. A product priced by fewer than MIN_GROUP sellers is
   * left out, since the figure would be one seller's own.
   */
  async platform(locale: Locale) {
    const products = await this.prisma.product.findMany({ where: { userId: { not: null } }, include: { costs: { where: { status: 'confirmed' } } }, orderBy: { createdAt: 'desc' }, take: PLATFORM_SCAN });
    const names = await this.monitoring.benchmarkNames();
    const groups = new Map<string, { sellers: Set<string>; unitCosts: number[] }>();
    for (const product of products) {
      const id = product.benchmarkChosen ? product.benchmarkId : (matchBenchmark(product.name, names)?.id ?? null);
      if (!id || product.costs.length === 0) continue;
      const rates = { taxPercent: product.taxPercent, commissionPercent: product.commissionPercent, defectPercent: product.defectPercent };
      const unitCost = calculate(product.costs.map((c) => ({ category: c.category as CostCategory, type: c.type as 'variable' | 'fixed', amount: Number(c.amount), per: c.per as 'unit' | 'batch' | 'month', batchSize: c.batchSize })), product.monthlyVolume, rates).unitCost;
      if (unitCost === 0) continue;
      const group = groups.get(id) ?? { sellers: new Set<string>(), unitCosts: [] };
      group.sellers.add(product.userId!);
      group.unitCosts.push(unitCost);
      groups.set(id, group);
    }
    const benchmarks = [];
    for (const [id, group] of groups) {
      if (group.sellers.size < MIN_GROUP) continue;
      const view = await this.monitoring.benchmark(id, 1, locale);
      if (!view) continue;
      benchmarks.push({ id, name: view.product.name, sellers: group.sellers.size, medianUnitCost: Math.round(computeStats(group.unitCosts)!.median), marketMedian: view.months.at(-1)?.median ?? null });
    }
    benchmarks.sort((a, b) => b.sellers - a.sellers || a.id.localeCompare(b.id));
    return { sellers: new Set(products.map((p) => p.userId)).size, products: products.length, benchmarks };
  }

  /** Sets the benchmark the seller chose; null means "compare with nothing". */
  async choose(product: Product, monitoredProductId: string | null): Promise<Product> {
    if (monitoredProductId !== null && !(await this.monitoring.benchmarkNames()).some((entry) => entry.id === monitoredProductId)) throw AppError.notFound('MONITORED_PRODUCT_NOT_FOUND');
    return this.prisma.product.update({ where: { id: product.id }, data: { benchmarkId: monitoredProductId, benchmarkChosen: true } });
  }

  /** Back to matching by name. */
  reset(product: Product): Promise<Product> {
    return this.prisma.product.update({ where: { id: product.id }, data: { benchmarkId: null, benchmarkChosen: false } });
  }

  private async context(product: Product, userId: string, months: number, locale: Locale) {
    const [rows, monopolist, benchmark] = await Promise.all([
      this.prisma.cost.findMany({ where: { productId: product.id, status: 'confirmed' } }),
      this.organizations.isMonopolist(userId),
      this.resolveBenchmark(product, months, locale),
    ]);
    const costs: LegalCostInput[] = rows.map((c) => ({ name: c.name, category: c.category as CostCategory, type: c.type as 'variable' | 'fixed', amount: Number(c.amount), per: c.per as 'unit' | 'batch' | 'month', batchSize: c.batchSize }));
    const rates = { taxPercent: product.taxPercent, commissionPercent: product.commissionPercent, defectPercent: product.defectPercent };
    const calc = calculate(costs, product.monthlyVolume, rates);
    const structure = costStructure(costs, calc.monthlyVolume, rates);

    const stats = benchmark ? computeStats(benchmark.view.latestPrices) : null;
    const officialPrice = benchmark?.view.months.at(-1)?.officialPrice ?? null;
    const input: ComparisonInput = {
      calc,
      structure,
      market: benchmark && stats ? { stats, prices: benchmark.view.latestPrices } : null,
      official: benchmark?.view.basis && officialPrice ? { price: officialPrice, basis: benchmark.view.basis } : null,
      monopolist,
    };
    return { benchmark, calc, structure, input };
  }

  private async resolveBenchmark(product: Product, months: number, locale: Locale) {
    const id = product.benchmarkChosen ? product.benchmarkId : (matchBenchmark(product.name, await this.monitoring.benchmarkNames())?.id ?? null);
    if (!id) return null;
    const view = await this.monitoring.benchmark(id, months, locale);
    // A chosen benchmark that has since left the catalogue is treated as no benchmark.
    return view ? { view, source: product.benchmarkChosen ? ('manual' as const) : ('auto' as const) } : null;
  }

  private rowDto(row: PriceRow, locale: Locale) {
    return { ...row, label: t(ROW_LABEL[row.key], locale) };
  }

  private legalDto(legal: LegalAssessment, locale: Locale) {
    return {
      ...legal,
      signals: legal.signals.map((signal) => ({
        ...signal,
        message: t(signal.code, locale)
          .replace('{amount}', spaced(signal.amountPerUnit ?? 0))
          .replace('{percent}', String(signal.percent ?? 0)),
      })),
    };
  }
}
