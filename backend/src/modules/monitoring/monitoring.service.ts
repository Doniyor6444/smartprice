import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { MonitoredProduct, MonitoredSeller, Prisma } from '@prisma/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';
import { APP_CONFIG, AppConfig } from '../../common/config';
import { AppError } from '../../common/errors';
import type { Locale } from '../../common/i18n';
import { PrismaService } from '../../common/prisma.service';
import { FINE_SHARE } from '../legal/price-rules';
import { detectAlerts, PriceAlert } from './alerts';
import { buildMockMarket, loadCatalogue, MockCategory, MockMarket, monthsUntil } from './mock-market';

type Tx = Prisma.TransactionClient;

/** How many months a screen shows unless it asks for more. */
const DEFAULT_MONTHS = 4;
const MAX_MONTHS = 24;
/** Market figures are shown only when at least this many unnamed sellers stand behind them. */
const MIN_SELLERS = 3;
/** A month counts as reported once it holds at least this share of the busiest month's figures. */
const MONTH_COVERAGE = 0.5;
/** How many months of mock data are kept, and how often a running demo checks that it reaches the current month. */
const MOCK_MONTHS = 12;
const MOCK_CHECK_MS = 6 * 60 * 60 * 1000;
/** Serialises everything that rewrites the monitoring tables (pg_advisory_xact_lock key). */
const SEED_LOCK = 772_301;

export const monthsQuerySchema = z.object({ months: z.coerce.number().int().min(1).max(MAX_MONTHS).default(DEFAULT_MONTHS) });
export const productQuerySchema = z.object({
  q: z.string().trim().max(80).optional(),
  category: z.string().max(40).optional(),
  priceBasis: z.enum(['tariff', 'statistics']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});
export const alertQuerySchema = monthsQuerySchema.extend({ kind: z.enum(['sharp_rise', 'above_official']).optional() });

interface MonthStats {
  productId: string;
  month: Date;
  min: number;
  median: number;
  max: number;
  average: number;
  sellers: number;
}

/** One monopolist's prices for one product over the months shown. */
interface RegulatorRow {
  product: MonitoredProduct;
  seller: MonitoredSeller;
  /** Aligned with the months shown; null where there is no figure. */
  prices: Array<number | null>;
  official: Array<number | null>;
  /** Median price of the other, unnamed sellers. */
  market: Array<number | null>;
  /** The price in the month before the first one shown, which a rise in the first month is measured against. */
  before: number | null;
  /** Unit cost and units sold, aligned with the extended months (the month before, then the months shown). */
  costs: Array<number | null>;
  volumes: Array<number | null>;
  /** Decree 722, clause 3: net profit over costs, in percent, for the months shown. */
  profitability: Array<number | null>;
  alerts: PriceAlert[];
  changePercent: number | null;
}

const toDate = (month: string) => new Date(`${month}-01T00:00:00Z`);
const toMonth = (date: Date) => date.toISOString().slice(0, 7);
/** Ids of the monitored products a view is restricted to; null for all of them. */
export type Scope = string[] | null;

interface CostStats {
  productId: string;
  month: Date;
  cost: number;
  price: number;
  sellers: number;
}
/** Average unit cost, how many sellers it is taken over, and the markup of their average price over it. */
const costDto = (row: CostStats | undefined) =>
  row && row.cost > 0 ? { average: Math.round(row.cost), sellers: row.sellers, marginPercent: Math.round((row.price / row.cost - 1) * 1000) / 10 } : null;

const change = (from: number | null | undefined, to: number | null | undefined) => (from && to ? Math.round((to / from - 1) * 1000) / 10 : null);
const nameOf = (product: MonitoredProduct, locale: Locale) => (locale === 'ru' ? product.nameRu : locale === 'uz-Cyrl' ? product.nameCyrl : product.nameUz);
const unitOf = (product: MonitoredProduct, locale: Locale) => (locale === 'ru' ? product.unitRu : locale === 'uz-Cyrl' ? product.unitCyrl : product.unitUz);
const productDto = (product: MonitoredProduct, locale: Locale) => ({ id: product.id, name: nameOf(product, locale), unit: unitOf(product, locale), category: product.category, priceBasis: product.priceBasis });
const sellerDto = (seller: MonitoredSeller) => ({ id: seller.id, name: seller.name, stir: seller.stir, market: seller.market, region: seller.region });

/**
 * Market monitoring: prices of common goods and services month by month, for sellers (as anonymous
 * market figures) and for the regulator (monopolists by name, with alerts). The data is mock for now:
 * `seed` and `refreshMock` fill the tables from data/mock-market.json. Reading code does not know the data is mock, so
 * real collected prices can take its place later without changing the API.
 */
@Injectable()
export class MonitoringService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MonitoringService.name);
  private categoryList: MockCategory[] | null = null;
  private mockTimer: NodeJS.Timeout | null = null;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly prisma: PrismaService,
  ) {}

  async onModuleInit(): Promise<void> {
    if (!this.config.MONITORING_SEED_MOCK) return;
    const check = async () => {
      try {
        if (await this.refreshMock(toMonth(new Date()))) this.logger.log('Monitoring tables were empty or behind the current month: refilled with mock data');
      } catch (error) {
        this.logger.error(`Mock monitoring data was not loaded: ${error instanceof Error ? error.message : String(error)}`);
      }
    };
    await check();
    // A demo that stays up over the turn of a month moves its data forward by itself.
    this.mockTimer = setInterval(() => void check(), MOCK_CHECK_MS);
    this.mockTimer.unref();
  }

  onModuleDestroy(): void {
    if (this.mockTimer) clearInterval(this.mockTimer);
  }

  /** Replaces everything in the monitoring tables with the mock market for the given months. */
  async seed(options: { until: string; months: number }): Promise<MockMarket> {
    const market = this.mockMarket(options);
    await this.rewrite(async (tx) => {
      await this.fill(tx, market);
    });
    return market;
  }

  /**
   * Refills the tables with mock data ending in `currentMonth` when they are empty or end earlier.
   * Answers whether it did. Several instances may call it at once: one refills, the others find it done.
   */
  async refreshMock(currentMonth: string): Promise<boolean> {
    return this.rewrite(async (tx) => {
      const { last } = await this.reported(tx);
      if (last !== null && last >= currentMonth) return false;
      await this.fill(tx, this.mockMarket({ until: currentMonth, months: MOCK_MONTHS }));
      return true;
    });
  }

  private mockMarket(options: { until: string; months: number }): MockMarket {
    const registry = z.array(z.object({ stir: z.string(), name: z.string(), market: z.string().optional(), region: z.string().nullish() })).parse(JSON.parse(readFileSync(resolve(process.cwd(), this.config.DATA_DIR, 'dominant-entities.json'), 'utf8')));
    return buildMockMarket(loadCatalogue(this.config.DATA_DIR), registry, options);
  }

  /** One writer at a time: a second one waits here and then sees what the first one committed. */
  private rewrite<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(${SEED_LOCK})`;
        return work(tx);
      },
      { timeout: 120_000, maxWait: 10_000 },
    );
  }

  private async fill(tx: Tx, market: MockMarket): Promise<void> {
    const chunks = <T>(rows: T[], size = 5000) => Array.from({ length: Math.ceil(rows.length / size) }, (_, i) => rows.slice(i * size, (i + 1) * size));
    await tx.monitoredPrice.deleteMany();
    await tx.monitoredOfficialPrice.deleteMany();
    await tx.monitoredSeller.deleteMany();
    await tx.monitoredProduct.deleteMany();
    await tx.monitoredProduct.createMany({
      data: market.products.map((p, position) => ({ id: p.id, category: p.category, nameUz: p.name.uz, nameCyrl: p.name['uz-Cyrl'], nameRu: p.name.ru, unitUz: p.unit.uz, unitCyrl: p.unit['uz-Cyrl'], unitRu: p.unit.ru, costTemplate: p.template, priceBasis: p.priceBasis, basePrice: BigInt(p.basePrice), position })),
    });
    await tx.monitoredSeller.createMany({ data: market.sellers });
    for (const rows of chunks(market.prices)) await tx.monitoredPrice.createMany({ data: rows.map((r) => ({ productId: r.productId, sellerId: r.sellerId, month: toDate(r.month), price: BigInt(r.price), unitCost: BigInt(r.unitCost), volume: r.volume })) });
    await tx.monitoredOfficialPrice.createMany({ data: market.official.map((r) => ({ productId: r.productId, month: toDate(r.month), price: BigInt(r.price), basis: r.basis })) });
  }

  // ---- for every signed-in seller: the market without names ----

  /** `only`, here and below: when given, nothing but these products is looked at (the administrator's restricted view). */
  async categories(locale: Locale, only: Scope = null) {
    const counts = await this.prisma.monitoredProduct.groupBy({ by: ['category'], _count: true, where: only ? { id: { in: only } } : {} });
    const byId = new Map(counts.map((c) => [c.category, c._count]));
    const categories = this.catalogueCategories().map((c) => ({ id: c.id, name: c.name[locale], products: byId.get(c.id) ?? 0 }));
    return { categories: only ? categories.filter((c) => c.products > 0) : categories };
  }

  async products(query: z.infer<typeof productQuerySchema>, locale: Locale, only: Scope = null) {
    const where: Prisma.MonitoredProductWhereInput = {
      ...(only ? { id: { in: only } } : {}),
      ...(query.category ? { category: query.category } : {}),
      ...(query.priceBasis ? { priceBasis: query.priceBasis } : {}),
      ...(query.q ? { OR: (['nameUz', 'nameCyrl', 'nameRu'] as const).map((field) => ({ [field]: { contains: query.q, mode: 'insensitive' as const } })) } : {}),
    };
    const [total, rows, window] = await Promise.all([
      this.prisma.monitoredProduct.count({ where }),
      this.prisma.monitoredProduct.findMany({ where, orderBy: { position: 'asc' }, skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
      this.window(2),
    ]);
    const month = window.at(-1) ?? null;
    const ids = rows.map((r) => r.id);
    const [stats, official] = month && ids.length ? await Promise.all([this.stats(window[0], ids), this.officialPrices(ids, [month])]) : [[], new Map<string, Array<number | null>>()];
    const at = (productId: string, m: string) => stats.find((s) => s.productId === productId && toMonth(s.month) === m);
    return {
      total,
      page: query.page,
      pageSize: query.pageSize,
      month,
      products: rows.map((product) => {
        const now = month ? at(product.id, month) : undefined;
        return {
          ...productDto(product, locale),
          price: now ? { min: now.min, median: Math.round(now.median), max: now.max, sellers: now.sellers } : null,
          officialPrice: official.get(product.id)?.[0] ?? null,
          /** Median against the month before. */
          changePercent: window.length > 1 ? change(at(product.id, window[0])?.median, now?.median) : null,
        };
      }),
    };
  }

  async product(id: string, months: number, locale: Locale) {
    const product = await this.prisma.monitoredProduct.findUnique({ where: { id } });
    if (!product) throw AppError.notFound('MONITORED_PRODUCT_NOT_FOUND');
    const window = await this.window(months);
    const [stats, official] = window.length ? await Promise.all([this.stats(window[0], [id]), this.officialPrices([id], window)]) : [[], new Map<string, Array<number | null>>()];
    return {
      product: productDto(product, locale),
      months: window.map((month, i) => {
        const s = stats.find((row) => toMonth(row.month) === month);
        return { month, min: s?.min ?? null, median: s ? Math.round(s.median) : null, max: s?.max ?? null, average: s ? Math.round(s.average) : null, sellers: s?.sellers ?? 0, officialPrice: official.get(id)?.[i] ?? null };
      }),
    };
  }

  // ---- for the comparison screen: one monitored product as a seller's benchmark ----

  /** Every monitored product's names, for matching a seller's product to one of them. */
  async benchmarkNames(): Promise<Array<{ id: string; names: string[] }>> {
    const rows = await this.prisma.monitoredProduct.findMany({ select: { id: true, nameUz: true, nameCyrl: true, nameRu: true }, orderBy: { position: 'asc' } });
    return rows.map((row) => ({ id: row.id, names: [row.nameUz, row.nameCyrl, row.nameRu] }));
  }

  /**
   * A monitored product as a benchmark: its monthly market figures and official prices, plus the unnamed
   * sellers' prices of the latest month for ranking a price among them (never sent to a client as a list).
   */
  async benchmark(id: string, months: number, locale: Locale) {
    const product = await this.prisma.monitoredProduct.findUnique({ where: { id } });
    if (!product) return null;
    const view = await this.product(id, months, locale);
    const last = view.months.at(-1);
    const prices =
      last && last.sellers >= MIN_SELLERS
        ? await this.prisma.monitoredPrice.findMany({ where: { productId: id, month: toDate(last.month), seller: { kind: 'entrepreneur' } }, select: { price: true }, orderBy: { price: 'asc' } })
        : [];
    return { ...view, basis: product.priceBasis as 'tariff' | 'statistics' | null, units: [product.unitUz, product.unitCyrl, product.unitRu], latestPrices: prices.map((row) => Number(row.price)) };
  }

  // ---- for the administrator: the ordinary sellers, without names ----

  /** The catalogue as every seller sees it, plus the average unit cost of each product and the markup over it. */
  async adminProducts(query: z.infer<typeof productQuerySchema>, locale: Locale, only: Scope = null) {
    const page = await this.products(query, locale, only);
    const costs = page.month && page.products.length ? await this.costStats(page.month, page.products.map((p) => p.id)) : [];
    const byId = new Map(costs.map((row) => [row.productId, row]));
    return { ...page, products: page.products.map((product) => ({ ...product, cost: costDto(byId.get(product.id)) })) };
  }

  /** One product month by month, with the average unit cost and markup of each month. */
  async adminProduct(id: string, months: number, locale: Locale) {
    const view = await this.product(id, months, locale);
    const costs = view.months.length ? await this.costStats(view.months[0].month, [id]) : [];
    return {
      ...view,
      months: view.months.map((month) => {
        const cost = costDto(costs.find((row) => toMonth(row.month) === month.month));
        return { ...month, averageCost: cost?.average ?? null, marginPercent: cost?.marginPercent ?? null };
      }),
    };
  }

  /** How the unnamed sellers' prices moved: an index by category, the biggest movers, and sellers by region. */
  async overview(months: number, locale: Locale, only: Scope = null) {
    const window = await this.window(months);
    const [products, sellers] = await Promise.all([
      this.prisma.monitoredProduct.findMany({ where: only ? { id: { in: only } } : {}, orderBy: { position: 'asc' } }),
      this.prisma.monitoredSeller.findMany({ where: { kind: 'entrepreneur', ...(only ? { prices: { some: { productId: { in: only } } } } : {}) }, select: { id: true, region: true } }),
    ]);
    const stats = window.length ? await this.stats(window[0], products.map((p) => p.id)) : [];
    const median = new Map(stats.map((row) => [`${row.productId}|${toMonth(row.month)}`, row.median]));
    const last = window.at(-1);
    const active = last
      ? await this.prisma.$queryRaw<Array<{ category: string; sellers: number }>>(Prisma.sql`
          SELECT m.category, count(DISTINCT p.seller_id)::int AS sellers
          FROM monitored_prices p JOIN monitored_sellers s ON s.id = p.seller_id JOIN monitored_products m ON m.id = p.product_id
          WHERE p.month = ${`${last}-01`}::date AND s.kind = 'entrepreneur' AND p.product_id = ANY(${products.map((p) => p.id)}::text[]) GROUP BY m.category`)
      : [];
    const activeIn = new Map(active.map((row) => [row.category, row.sellers]));

    // A product moves the index only where it has a figure in the first month shown and in the month in question.
    const moves = products.map((product) => {
      const base = median.get(`${product.id}|${window[0]}`);
      return { product, base, ratios: window.map((month) => (base && median.get(`${product.id}|${month}`) ? median.get(`${product.id}|${month}`)! / base : null)) };
    });
    const round1 = (value: number) => Math.round(value * 10) / 10;
    // The markup over cost, product by product (a so'm average over bread and cars would mean nothing).
    const costs = last ? await this.costStats(last, products.map((p) => p.id)) : [];
    const margin = new Map(costs.filter((row) => toMonth(row.month) === last && row.cost > 0).map((row) => [row.productId, (row.price / row.cost - 1) * 100]));
    const averageMargin = (ids: string[]) => {
      const values = ids.map((id) => margin.get(id)).filter((value): value is number => value !== undefined);
      return values.length ? round1(values.reduce((a, b) => a + b, 0) / values.length) : null;
    };
    const categories = this.catalogueCategories().filter((category) => !only || products.some((p) => p.category === category.id)).map((category) => {
      const own = moves.filter((move) => move.product.category === category.id && move.base);
      const index = window.map((_, i) => {
        const ratios = own.map((move) => move.ratios[i]).filter((ratio): ratio is number => ratio !== null);
        return ratios.length ? round1((ratios.reduce((a, b) => a + b, 0) / ratios.length) * 100) : null;
      });
      const end = index.at(-1) ?? null;
      return { id: category.id, name: category.name[locale], products: last ? own.filter((move) => move.ratios.at(-1) !== null).length : 0, sellers: activeIn.get(category.id) ?? 0, index, changePercent: end === null ? null : round1(end - 100), marginPercent: averageMargin(products.filter((p) => p.category === category.id).map((p) => p.id)) };
    });

    const moved = moves
      .filter((move) => move.base && move.ratios.at(-1) !== null && window.length > 1)
      .map((move) => ({ ...productDto(move.product, locale), from: Math.round(move.base!), to: Math.round(median.get(`${move.product.id}|${last}`)!), changePercent: round1((move.ratios.at(-1)! - 1) * 100) }));
    const byChange = [...moved].sort((a, b) => b.changePercent - a.changePercent || a.id.localeCompare(b.id));
    const regions = new Map<string, number>();
    for (const seller of sellers) regions.set(seller.region, (regions.get(seller.region) ?? 0) + 1);

    return {
      months: window,
      /** Unnamed sellers reporting prices, and products with enough of them to show a figure in the last month. */
      sellers: sellers.length,
      products: last ? moves.filter((move) => median.has(`${move.product.id}|${last}`)).length : 0,
      /** Average markup of the price over the unit cost across all products in the last month, percent. */
      marginPercent: averageMargin(products.map((p) => p.id)),
      categories,
      rising: byChange.filter((row) => row.changePercent > 0).slice(0, 5),
      falling: byChange.filter((row) => row.changePercent < 0).slice(-5).reverse(),
      regions: [...regions.entries()].map(([region, count]) => ({ region, sellers: count })).sort((a, b) => b.sellers - a.sellers || a.region.localeCompare(b.region)),
    };
  }

  // ---- for the regulator: monopolists by name ----

  async summary(months: number, only: Scope = null) {
    const { window, rows } = await this.regulatorRows(months, { only });
    const alerts = rows.flatMap((r) => r.alerts);
    const weighed = rows.flatMap((row) => row.alerts.map((alert) => this.weigh(row, alert, window.indexOf(alert.month))));
    return {
      months: window,
      monopolists: new Set(rows.map((r) => r.seller.id)).size,
      products: new Set(rows.map((r) => r.product.id)).size,
      alerts: alerts.length,
      /** Decree 722, clauses 48 and 59, summed over the alerts above a tariff. */
      unjustifiedIncome: weighed.reduce((total, w) => total + (w.unjustifiedIncome ?? 0), 0),
      possibleFines: weighed.reduce((total, w) => total + (w.possibleFine ?? 0), 0),
      alertsByMonth: window.map((month) => ({ month, sharp_rise: alerts.filter((a) => a.month === month && a.kind === 'sharp_rise').length, above_official: alerts.filter((a) => a.month === month && a.kind === 'above_official').length })),
    };
  }

  async alerts(query: z.infer<typeof alertQuerySchema>, locale: Locale, only: Scope = null) {
    const { window, rows } = await this.regulatorRows(query.months, { only });
    const alerts = rows.flatMap((row) =>
      row.alerts
        .filter((alert) => !query.kind || alert.kind === query.kind)
        .map((alert) => {
          const i = window.indexOf(alert.month);
          return { ...alert, product: productDto(row.product, locale), seller: sellerDto(row.seller), ...this.weigh(row, alert, i) };
        }),
    );
    alerts.sort((a, b) => b.month.localeCompare(a.month) || b.percent - a.percent || a.product.id.localeCompare(b.product.id));
    return { months: window, alerts };
  }

  async monopolists(months: number, only: Scope = null) {
    const { window, rows } = await this.regulatorRows(months, { only });
    const sellers = await this.prisma.monitoredSeller.findMany({ where: { kind: 'monopolist', ...(only ? { prices: { some: { productId: { in: only } } } } : {}) } });
    const list = sellers.map((seller) => {
      const own = rows.filter((r) => r.seller.id === seller.id);
      const changes = own.map((r) => r.changePercent).filter((c): c is number => c !== null);
      return {
        ...sellerDto(seller),
        products: own.length,
        alerts: own.reduce((sum, r) => sum + r.alerts.length, 0),
        /** Average change of its prices over the months shown. */
        changePercent: changes.length ? Math.round((changes.reduce((a, b) => a + b, 0) / changes.length) * 10) / 10 : null,
      };
    });
    list.sort((a, b) => b.alerts - a.alerts || a.name.localeCompare(b.name));
    return { months: window, monopolists: list };
  }

  async monopolist(id: string, months: number, locale: Locale) {
    const seller = await this.prisma.monitoredSeller.findFirst({ where: { id, kind: 'monopolist' } });
    if (!seller) throw AppError.notFound('MONOPOLIST_NOT_FOUND');
    const { window, rows } = await this.regulatorRows(months, { sellerId: id });
    rows.sort((a, b) => b.alerts.length - a.alerts.length || a.product.position - b.product.position);
    return {
      monopolist: sellerDto(seller),
      months: window,
      products: rows.map((row) => ({ ...productDto(row.product, locale), prices: row.prices, official: row.official, market: row.market, profitability: row.profitability, changePercent: row.changePercent, alerts: row.alerts })),
    };
  }

  /** One product across the monopolists that sell it; everyone else appears only as a price band. */
  async regulatedProduct(id: string, months: number, locale: Locale) {
    const { window, rows } = await this.regulatorRows(months, { productId: id });
    if (rows.length === 0) throw AppError.notFound('MONITORED_PRODUCT_NOT_FOUND');
    const band = window.length ? await this.stats(window[0], [id]) : [];
    return {
      product: productDto(rows[0].product, locale),
      months: window,
      sellers: rows.map((row) => ({ ...sellerDto(row.seller), prices: row.prices, profitability: row.profitability, changePercent: row.changePercent, alerts: row.alerts })),
      official: rows[0].official,
      market: window.map((month) => {
        const s = band.find((row) => toMonth(row.month) === month);
        return s ? { min: s.min, median: Math.round(s.median), max: s.max, sellers: s.sellers } : null;
      }),
    };
  }

  // ---- shared ----

  /**
   * What decree 722 makes of one alert (`i` is its month's place among the months shown).
   * A rise: did the unit cost rise with it (clause 28 names a price raised while costs stand still)?
   * A price above a tariff: the unjustified income (clause 48) and the fine of 5% of revenue (clause 59).
   */
  private weigh(row: RegulatorRow, alert: PriceAlert, i: number) {
    const at = i + 1; // the series start one month before the months shown
    const price = row.prices[i];
    const official = row.official[i];
    const previous = (values: Array<number | null>) => values.slice(0, at).filter((v): v is number => v !== null).at(-1) ?? null;
    const base = { price, previousPrice: previous([row.before, ...row.prices]), officialPrice: official };
    if (alert.kind === 'sharp_rise') {
      const costChangePercent = change(previous(row.costs), row.costs[at]);
      // "Explained" is our reading, not the decree's: the cost rose at least half as fast as the price.
      return { ...base, costChangePercent, costJustified: costChangePercent === null ? null : costChangePercent >= alert.percent / 2, unjustifiedIncome: null, possibleFine: null };
    }
    const volume = row.volumes[at];
    const tariff = row.product.priceBasis === 'tariff' && price !== null && official !== null && volume !== null;
    return { ...base, costChangePercent: null, costJustified: null, unjustifiedIncome: tariff ? (price - official) * volume : null, possibleFine: tariff ? Math.round(price * volume * FINE_SHARE) : null };
  }

  private catalogueCategories(): MockCategory[] {
    return (this.categoryList ??= loadCatalogue(this.config.DATA_DIR).categories);
  }

  /** The first and the last month that count as reported, as YYYY-MM. */
  private async reported(db: Tx | PrismaService = this.prisma): Promise<{ first: string | null; last: string | null }> {
    const rows = await db.$queryRaw<Array<{ month: string; rows: number }>>`SELECT to_char(month, 'YYYY-MM') AS month, count(*)::int AS rows FROM monitored_prices GROUP BY month ORDER BY month`;
    if (rows.length === 0) return { first: null, last: null };
    // The newest month fills up as sellers report: until enough of them have, the screens stay on the month before.
    const enough = Math.max(...rows.map((r) => r.rows)) * MONTH_COVERAGE;
    return { first: rows[0].month, last: rows.filter((r) => r.rows >= enough).at(-1)!.month };
  }

  /** The last `months` reported months, oldest first. */
  private async window(months: number): Promise<string[]> {
    const { first, last } = await this.reported();
    if (!first || !last) return [];
    return monthsUntil(last, months).filter((month) => month >= first);
  }

  /**
   * Price statistics of the unnamed sellers by product and month, from the given month (YYYY-MM) on.
   * A monopolist's price never enters them, and a group smaller than MIN_SELLERS is not reported at all:
   * otherwise the figures would be somebody's own price.
   */
  private stats(from: string, productIds: string[]): Promise<MonthStats[]> {
    // The month goes in as text and the database casts it: a JS Date would be compared in the session's
    // time zone and, east of Greenwich, lose the first month.
    return this.prisma.$queryRaw<MonthStats[]>(Prisma.sql`
      SELECT p.product_id AS "productId", p.month,
             min(p.price)::float8 AS min, max(p.price)::float8 AS max, avg(p.price)::float8 AS average,
             (percentile_cont(0.5) WITHIN GROUP (ORDER BY p.price))::float8 AS median, count(*)::int AS sellers
      FROM monitored_prices p JOIN monitored_sellers s ON s.id = p.seller_id
      WHERE p.month >= ${`${from}-01`}::date AND p.product_id = ANY(${productIds}::text[]) AND s.kind = 'entrepreneur'
      GROUP BY p.product_id, p.month
      HAVING count(*) >= ${MIN_SELLERS}`);
  }

  /**
   * Average unit cost and price by product and month, from the given month on, for the administrator.
   * Monopolists always count (the regulator sees them by name anyway); the unnamed sellers count only
   * as a group of MIN_SELLERS or more, as everywhere else.
   */
  private costStats(from: string, productIds: string[]): Promise<CostStats[]> {
    return this.prisma.$queryRaw<CostStats[]>(Prisma.sql`
      SELECT "productId", month, avg(unit_cost)::float8 AS cost, avg(price)::float8 AS price, count(*)::int AS sellers
      FROM (
        SELECT p.product_id AS "productId", p.month, p.unit_cost, p.price, s.kind,
               count(*) FILTER (WHERE s.kind = 'entrepreneur') OVER (PARTITION BY p.product_id, p.month) AS unnamed
        FROM monitored_prices p JOIN monitored_sellers s ON s.id = p.seller_id
        WHERE p.month >= ${`${from}-01`}::date AND p.product_id = ANY(${productIds}::text[])
      ) reported
      WHERE kind = 'monopolist' OR unnamed >= ${MIN_SELLERS}
      GROUP BY "productId", month`);
  }

  /** Official prices by product, aligned with the given months. */
  private async officialPrices(productIds: string[], months: string[]): Promise<Map<string, Array<number | null>>> {
    const rows = await this.prisma.monitoredOfficialPrice.findMany({ where: { productId: { in: productIds }, month: { in: months.map(toDate) } } });
    const result = new Map<string, Array<number | null>>(productIds.map((id) => [id, months.map(() => null)]));
    for (const row of rows) result.get(row.productId)![months.indexOf(toMonth(row.month))] = Number(row.price);
    return result;
  }

  private async regulatorRows(months: number, filter: { sellerId?: string; productId?: string; only?: Scope }): Promise<{ window: string[]; rows: RegulatorRow[] }> {
    const window = await this.window(months);
    if (window.length === 0) return { window, rows: [] };
    // One month more than shown: a rise in the first month is measured against the month before it.
    const [before] = monthsUntil(window[0], 2);
    const prices = await this.prisma.monitoredPrice.findMany({
      where: { month: { gte: toDate(before) }, seller: { kind: 'monopolist' }, ...(filter.sellerId ? { sellerId: filter.sellerId } : {}), ...(filter.productId ? { productId: filter.productId } : filter.only ? { productId: { in: filter.only } } : {}) },
      include: { product: true, seller: true },
    });
    const productIds = [...new Set(prices.map((p) => p.productId))];
    const extended = [before, ...window];
    const [official, market] = productIds.length ? await Promise.all([this.officialPrices(productIds, extended), this.stats(window[0], productIds)]) : [new Map<string, Array<number | null>>(), []];

    const groups = new Map<string, typeof prices>();
    for (const price of prices) groups.set(`${price.productId}|${price.sellerId}`, [...(groups.get(`${price.productId}|${price.sellerId}`) ?? []), price]);
    const rows = [...groups.values()].map((group): RegulatorRow => {
      const { product, seller } = group[0];
      const byMonth = extended.map((month) => group.find((p) => toMonth(p.month) === month) ?? null);
      const series = byMonth.map((row) => (row ? Number(row.price) : null));
      const costs = byMonth.map((row) => (row ? Number(row.unitCost) : null));
      const officialSeries = official.get(product.id) ?? extended.map(() => null);
      const shown = series.slice(1);
      return {
        product,
        seller,
        prices: shown,
        official: officialSeries.slice(1),
        market: window.map((month) => {
          const s = market.find((row) => row.productId === product.id && toMonth(row.month) === month);
          return s ? Math.round(s.median) : null;
        }),
        before: series[0],
        costs,
        volumes: byMonth.map((row) => row?.volume ?? null),
        profitability: series.slice(1).map((price, i) => (price !== null && costs[i + 1] ? Math.round((price / costs[i + 1]! - 1) * 1000) / 10 : null)),
        alerts: detectAlerts(extended, series, officialSeries).filter((alert) => alert.month !== before),
        changePercent: change(shown.find((v) => v !== null), shown.at(-1)),
      };
    });
    // The extra month is fetched only to measure a rise: a seller with nothing in the months shown is not listed.
    const shown = rows.filter((row) => row.prices.some((price) => price !== null));
    shown.sort((a, b) => a.product.position - b.product.position || a.seller.id.localeCompare(b.seller.id));
    return { window, rows: shown };
  }
}
