import { Inject, Injectable } from '@nestjs/common';
import type { Product } from '@prisma/client';
import { z } from 'zod';
import { APP_CONFIG, AppConfig } from '../../common/config';
import type { CostCategory } from '../../common/domain';
import { money } from '../../common/domain';
import { AppError } from '../../common/errors';
import { Locale, MessageKey, t } from '../../common/i18n';
import { PrismaService } from '../../common/prisma.service';
import { parseUnit } from '../../common/units';
import { calculate, checkPrice } from '../calculation/calculation';
import { warning, WarningDto } from '../calculation/calculation.service';
import { costStructure, LegalCostInput } from '../legal/cost-structure';
import { assessPrice, LegalAssessment } from '../legal/price-rules';
import { computeStats } from '../market/stats';
import { MonitoringService } from '../monitoring/monitoring.service';
import { OrganizationService } from '../organization/organization.service';
import { matchBenchmark, relatedBenchmarks } from './benchmark-match';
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
/** How many of the newest products are listed one by one for the administrator. */
const ENTRY_SCAN = 500;

/** One product a seller of the platform entered, as the administrator sees it. */
export interface PlatformEntry {
  id: string;
  name: string;
  createdAt: Date;
  /**
   * The monitored product it is compared with; null when the catalogue has none like it. For a general
   * name ("non") it is the first kind in the catalogue, and `related` lists every kind the name covers.
   */
  benchmark: { id: string; name: string; unit: string; category: string } | null;
  related: string[];
  /** A monopolist is named (it is the regulator's business); an ordinary seller never is. */
  seller: { kind: 'monopolist' | 'entrepreneur'; name: string | null; stir: string | null; monopolyStatus: string | null };
  region: string | null;
  monthlyVolume: number | null;
  /** From the seller's confirmed costs; null before any is confirmed. */
  unitCost: number | null;
  /** The price the seller last tried on the comparison or report screen; null if none. */
  price: number | null;
  marginPercent: number | null;
  marketMedian: number | null;
  officialPrice: number | null;
}

/** Whether the seller's unit is the benchmark's, in whatever language or form it was written ("kg", "1 кг"). */
function sameUnit(unit: string, names: string[]): boolean {
  const own = parseUnit(unit);
  return names.some((name) => {
    if (name.trim().toLowerCase() === unit.trim().toLowerCase()) return true;
    const other = parseUnit(name);
    return own !== null && other !== null && own.name === other.name && own.quantity === other.quantity;
  });
}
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
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async build(product: Product, userId: string, months: number, locale: Locale) {
    const context = await this.context(product, userId, months, locale);
    const { benchmark, structure, calc, input } = context;
    const warnings: WarningDto[] = [];
    let comparison: ReturnType<typeof buildComparison> = null;
    try {
      comparison = buildComparison(input);
    } catch (error) {
      // Tax and commission that no price can cover: there is nothing to recommend, but the market is still worth showing.
      if (!(error instanceof AppError) || error.code !== 'RATES_TOO_HIGH') throw error;
      warnings.push(warning('RATES_TOO_HIGH', locale));
    }

    if (!benchmark) warnings.push(warning('BENCHMARK_NOT_FOUND', locale));
    else {
      if (product.unit && !sameUnit(product.unit, benchmark.view.units)) warnings.push(warning('BENCHMARK_UNIT_DIFFERS', locale));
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
    // The last price a seller tried is the price they are thinking of: the administrator sees it beside their cost.
    await this.prisma.product.update({ where: { id: product.id }, data: { checkedPrice: BigInt(Math.round(price)) } });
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
    const matched = new Map<string, string | null>();
    const match = (name: string) => {
      const key = name.trim().toLowerCase();
      if (!matched.has(key)) matched.set(key, matchBenchmark(name, names)?.id ?? null);
      return matched.get(key)!;
    };
    // Per benchmark, per seller: that seller's unit costs.
    const groups = new Map<string, Map<string, number[]>>();
    for (const product of products) {
      const id = product.benchmarkChosen ? product.benchmarkId : match(product.name);
      if (!id || product.costs.length === 0) continue;
      const rates = { taxPercent: product.taxPercent, commissionPercent: product.commissionPercent, defectPercent: product.defectPercent };
      const unitCost = calculate(product.costs.map((c) => ({ category: c.category as CostCategory, type: c.type as 'variable' | 'fixed', amount: Number(c.amount), per: c.per as 'unit' | 'batch' | 'month', batchSize: c.batchSize })), product.monthlyVolume, rates).unitCost;
      if (unitCost === 0) continue;
      const group = groups.get(id) ?? new Map<string, number[]>();
      group.set(product.userId!, [...(group.get(product.userId!) ?? []), unitCost]);
      groups.set(id, group);
    }
    const shown = [...groups].filter(([, group]) => group.size >= MIN_GROUP);
    const benchmarks = (
      await Promise.all(
        shown.map(async ([id, group]) => {
          const view = await this.monitoring.benchmark(id, 1, locale);
          if (!view) return null;
          // One figure per seller, so that a seller with many such products cannot make the middle one their own.
          const perSeller = [...group.values()].map((costs) => computeStats(costs)!.median);
          return { id, name: view.product.name, sellers: group.size, medianUnitCost: Math.round(computeStats(perSeller)!.median), marketMedian: view.months.at(-1)?.median ?? null };
        }),
      )
    ).filter((row) => row !== null);
    benchmarks.sort((a, b) => b.sellers - a.sellers || a.id.localeCompare(b.id));
    return { sellers: new Set(products.map((p) => p.userId)).size, products: products.length, benchmarks };
  }

  /**
   * Every product the platform's sellers entered, newest first, with their own cost and price beside the
   * market's. For the administrator alone: a monopolist is named, an ordinary seller is not.
   */
  async entries(locale: Locale): Promise<PlatformEntry[]> {
    const products = await this.prisma.product.findMany({
      where: { userId: { not: null } },
      include: { costs: { where: { status: 'confirmed' } }, user: { include: { organization: true } } },
      orderBy: { createdAt: 'desc' },
      take: ENTRY_SCAN,
    });
    const names = await this.monitoring.benchmarkNames();
    const matched = new Map<string, string | null>();
    const match = (name: string) => {
      const key = name.trim().toLowerCase();
      if (!matched.has(key)) matched.set(key, matchBenchmark(name, names)?.id ?? null);
      return matched.get(key)!;
    };
    const views = new Map<string, Awaited<ReturnType<MonitoringService['benchmark']>>>();
    const entries: PlatformEntry[] = [];
    for (const product of products) {
      const exact = product.benchmarkChosen ? product.benchmarkId : match(product.name);
      // A general name the strict matching will not pin to one kind still tells the administrator what it is about.
      const related = exact || product.benchmarkChosen ? [] : relatedBenchmarks(product.name, names);
      const benchmarkId = exact ?? related[0] ?? null;
      if (benchmarkId && !views.has(benchmarkId)) views.set(benchmarkId, await this.monitoring.benchmark(benchmarkId, 1, locale));
      const view = benchmarkId ? views.get(benchmarkId) ?? null : null;
      const last = view?.months.at(-1);
      const rates = { taxPercent: product.taxPercent, commissionPercent: product.commissionPercent, defectPercent: product.defectPercent };
      const cost = product.costs.length
        ? calculate(product.costs.map((c) => ({ category: c.category as CostCategory, type: c.type as 'variable' | 'fixed', amount: Number(c.amount), per: c.per as 'unit' | 'batch' | 'month', batchSize: c.batchSize })), product.monthlyVolume, rates).unitCost
        : 0;
      const unitCost = cost > 0 ? Math.round(cost) : null;
      const price = product.checkedPrice === null ? null : Number(product.checkedPrice);
      const organization = product.user?.organization ?? null;
      const monopolist = organization !== null && ['pending', 'confirmed'].includes(organization.monopolyStatus);
      entries.push({
        id: product.id,
        name: product.name,
        createdAt: product.createdAt,
        benchmark: view ? { id: view.product.id, name: view.product.name, unit: view.product.unit, category: view.product.category } : null,
        related,
        seller: { kind: monopolist ? 'monopolist' : 'entrepreneur', name: monopolist ? organization.name : null, stir: monopolist ? organization.stir : null, monopolyStatus: monopolist ? organization.monopolyStatus : null },
        region: product.region,
        monthlyVolume: product.monthlyVolume,
        unitCost,
        price,
        marginPercent: unitCost && price ? Math.round((price / unitCost - 1) * 1000) / 10 : null,
        marketMedian: last?.median ?? null,
        officialPrice: last?.officialPrice ?? null,
      });
    }
    return entries;
  }

  /**
   * The monitored products the administrator's screens are restricted to: those the platform's sellers
   * entered. Null when the restriction is off (ADMIN_PLATFORM_ONLY) and the whole reference market shows.
   */
  async scope(entries?: PlatformEntry[]): Promise<string[] | null> {
    if (!this.config.ADMIN_PLATFORM_ONLY) return null;
    const list = entries ?? (await this.entries('uz'));
    return [...new Set(list.flatMap((entry) => [entry.benchmark?.id, ...entry.related]).filter((id): id is string => Boolean(id)))];
  }

  /** Per monitored product: how many of the platform's sellers entered it, and the middle of their costs and prices. */
  byBenchmark(entries: PlatformEntry[]): Map<string, { sellers: number; unitCost: number | null; price: number | null }> {
    const middle = (values: Array<number | null>) => {
      const known = values.filter((value): value is number => value !== null);
      return known.length ? Math.round(computeStats(known)!.median) : null;
    };
    const groups = new Map<string, PlatformEntry[]>();
    for (const entry of entries) if (entry.benchmark) groups.set(entry.benchmark.id, [...(groups.get(entry.benchmark.id) ?? []), entry]);
    return new Map([...groups].map(([id, group]) => [id, { sellers: group.length, unitCost: middle(group.map((e) => e.unitCost)), price: middle(group.map((e) => e.price)) }]));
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
    // The latest official price known: a month without one must not lift a monopolist's tariff.
    const officialPrice = benchmark?.view.months.map((m) => m.officialPrice).filter((price) => price !== null).at(-1) ?? null;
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
