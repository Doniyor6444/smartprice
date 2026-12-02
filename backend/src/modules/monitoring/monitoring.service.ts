import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { MonitoredProduct, MonitoredSeller, Prisma } from '@prisma/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';
import { APP_CONFIG, AppConfig } from '../../common/config';
import { AppError } from '../../common/errors';
import type { Locale } from '../../common/i18n';
import { PrismaService } from '../../common/prisma.service';
import { detectAlerts, PriceAlert } from './alerts';
import { buildMockMarket, loadCatalogue, MockCategory, MockMarket, monthsUntil } from './mock-market';

/** How many months a screen shows unless it asks for more. */
const DEFAULT_MONTHS = 4;
const MAX_MONTHS = 24;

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
  alerts: PriceAlert[];
  changePercent: number | null;
}

const toDate = (month: string) => new Date(`${month}-01T00:00:00Z`);
const toMonth = (date: Date) => date.toISOString().slice(0, 7);
const change = (from: number | null | undefined, to: number | null | undefined) => (from && to ? Math.round((to / from - 1) * 1000) / 10 : null);
const nameOf = (product: MonitoredProduct, locale: Locale) => (locale === 'ru' ? product.nameRu : locale === 'uz-Cyrl' ? product.nameCyrl : product.nameUz);
const unitOf = (product: MonitoredProduct, locale: Locale) => (locale === 'ru' ? product.unitRu : locale === 'uz-Cyrl' ? product.unitCyrl : product.unitUz);
const productDto = (product: MonitoredProduct, locale: Locale) => ({ id: product.id, name: nameOf(product, locale), unit: unitOf(product, locale), category: product.category, priceBasis: product.priceBasis });
const sellerDto = (seller: MonitoredSeller) => ({ id: seller.id, name: seller.name, stir: seller.stir, market: seller.market, region: seller.region });

/**
 * Market monitoring: prices of common goods and services month by month, for sellers (as anonymous
 * market figures) and for the regulator (monopolists by name, with alerts). The data is mock for now:
 * `seed` fills the tables from data/mock-market.json. Reading code does not know the data is mock, so
 * real collected prices can take its place later without changing the API.
 */
@Injectable()
export class MonitoringService implements OnModuleInit {
  private readonly logger = new Logger(MonitoringService.name);
  private categoryList: MockCategory[] | null = null;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly prisma: PrismaService,
  ) {}

  async onModuleInit(): Promise<void> {
    if (!this.config.MONITORING_SEED_MOCK) return;
    try {
      if ((await this.prisma.monitoredProduct.count()) > 0) return;
      const market = await this.seed({ until: toMonth(new Date()), months: 12 });
      this.logger.log(`Monitoring tables were empty: filled with mock data (${market.products.length} products, ${market.prices.length} prices, ${market.months[0]}..${market.months.at(-1)})`);
    } catch (error) {
      this.logger.error(`Mock monitoring data was not loaded: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /** Replaces everything in the monitoring tables with the mock market for the given months. */
  async seed(options: { until: string; months: number }): Promise<MockMarket> {
    const registry = z.array(z.object({ stir: z.string(), name: z.string(), market: z.string().optional(), region: z.string().nullish() })).parse(JSON.parse(readFileSync(resolve(process.cwd(), this.config.DATA_DIR, 'dominant-entities.json'), 'utf8')));
    const market = buildMockMarket(loadCatalogue(this.config.DATA_DIR), registry, options);
    const chunks = <T>(rows: T[], size = 5000) => Array.from({ length: Math.ceil(rows.length / size) }, (_, i) => rows.slice(i * size, (i + 1) * size));
    await this.prisma.$transaction(
      async (tx) => {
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
      },
      { timeout: 120_000, maxWait: 10_000 },
    );
    return market;
  }

  // ---- for every signed-in seller: the market without names ----

  async categories(locale: Locale) {
    const counts = await this.prisma.monitoredProduct.groupBy({ by: ['category'], _count: true });
    const byId = new Map(counts.map((c) => [c.category, c._count]));
    return { categories: this.catalogueCategories().map((c) => ({ id: c.id, name: c.name[locale], products: byId.get(c.id) ?? 0 })) };
  }

  async products(query: z.infer<typeof productQuerySchema>, locale: Locale) {
    const where: Prisma.MonitoredProductWhereInput = {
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
    const [stats, official] = month && ids.length ? await Promise.all([this.stats(window[0], ids, false), this.officialPrices(ids, [month])]) : [[], new Map<string, Array<number | null>>()];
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
    const [stats, official] = window.length ? await Promise.all([this.stats(window[0], [id], false), this.officialPrices([id], window)]) : [[], new Map<string, Array<number | null>>()];
    return {
      product: productDto(product, locale),
      months: window.map((month, i) => {
        const s = stats.find((row) => toMonth(row.month) === month);
        return { month, min: s?.min ?? null, median: s ? Math.round(s.median) : null, max: s?.max ?? null, average: s ? Math.round(s.average) : null, sellers: s?.sellers ?? 0, officialPrice: official.get(id)?.[i] ?? null };
      }),
    };
  }

  // ---- for the regulator: monopolists by name ----

  async summary(months: number) {
    const { window, rows } = await this.regulatorRows(months, {});
    const alerts = rows.flatMap((r) => r.alerts);
    return {
      months: window,
      monopolists: new Set(rows.map((r) => r.seller.id)).size,
      products: new Set(rows.map((r) => r.product.id)).size,
      alerts: alerts.length,
      alertsByMonth: window.map((month) => ({ month, sharp_rise: alerts.filter((a) => a.month === month && a.kind === 'sharp_rise').length, above_official: alerts.filter((a) => a.month === month && a.kind === 'above_official').length })),
    };
  }

  async alerts(query: z.infer<typeof alertQuerySchema>, locale: Locale) {
    const { window, rows } = await this.regulatorRows(query.months, {});
    const alerts = rows.flatMap((row) =>
      row.alerts
        .filter((alert) => !query.kind || alert.kind === query.kind)
        .map((alert) => {
          const i = window.indexOf(alert.month);
          return { ...alert, product: productDto(row.product, locale), seller: sellerDto(row.seller), price: row.prices[i], previousPrice: i > 0 ? row.prices[i - 1] : row.before, officialPrice: row.official[i] };
        }),
    );
    alerts.sort((a, b) => b.month.localeCompare(a.month) || b.percent - a.percent || a.product.id.localeCompare(b.product.id));
    return { months: window, alerts };
  }

  async monopolists(months: number) {
    const { window, rows } = await this.regulatorRows(months, {});
    const sellers = await this.prisma.monitoredSeller.findMany({ where: { kind: 'monopolist' } });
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
      products: rows.map((row) => ({ ...productDto(row.product, locale), prices: row.prices, official: row.official, market: row.market, changePercent: row.changePercent, alerts: row.alerts })),
    };
  }

  /** One product across the monopolists that sell it; everyone else appears only as a price band. */
  async regulatedProduct(id: string, months: number, locale: Locale) {
    const { window, rows } = await this.regulatorRows(months, { productId: id });
    if (rows.length === 0) throw AppError.notFound('MONITORED_PRODUCT_NOT_FOUND');
    const band = window.length ? await this.stats(window[0], [id], true) : [];
    return {
      product: productDto(rows[0].product, locale),
      months: window,
      sellers: rows.map((row) => ({ ...sellerDto(row.seller), prices: row.prices, changePercent: row.changePercent, alerts: row.alerts })),
      official: rows[0].official,
      market: window.map((month) => {
        const s = band.find((row) => toMonth(row.month) === month);
        return s ? { min: s.min, median: Math.round(s.median), max: s.max, sellers: s.sellers } : null;
      }),
    };
  }

  // ---- shared ----

  private catalogueCategories(): MockCategory[] {
    return (this.categoryList ??= loadCatalogue(this.config.DATA_DIR).categories);
  }

  /** The last `months` months that have data, oldest first. */
  private async window(months: number): Promise<string[]> {
    const edge = await this.prisma.monitoredPrice.aggregate({ _max: { month: true }, _min: { month: true } });
    if (!edge._max.month || !edge._min.month) return [];
    const first = toMonth(edge._min.month);
    return monthsUntil(toMonth(edge._max.month), months).filter((month) => month >= first);
  }

  /** Price statistics by product and month, from the given month (YYYY-MM) on. */
  private stats(from: string, productIds: string[], entrepreneursOnly: boolean): Promise<MonthStats[]> {
    // The month goes in as text and the database casts it: a JS Date would be compared in the session's
    // time zone and, east of Greenwich, lose the first month.
    return this.prisma.$queryRaw<MonthStats[]>(Prisma.sql`
      SELECT p.product_id AS "productId", p.month,
             min(p.price)::float8 AS min, max(p.price)::float8 AS max, avg(p.price)::float8 AS average,
             (percentile_cont(0.5) WITHIN GROUP (ORDER BY p.price))::float8 AS median, count(*)::int AS sellers
      FROM monitored_prices p JOIN monitored_sellers s ON s.id = p.seller_id
      WHERE p.month >= ${`${from}-01`}::date AND p.product_id = ANY(${productIds}::text[]) ${entrepreneursOnly ? Prisma.sql`AND s.kind = 'entrepreneur'` : Prisma.empty}
      GROUP BY p.product_id, p.month`);
  }

  /** Official prices by product, aligned with the given months. */
  private async officialPrices(productIds: string[], months: string[]): Promise<Map<string, Array<number | null>>> {
    const rows = await this.prisma.monitoredOfficialPrice.findMany({ where: { productId: { in: productIds }, month: { in: months.map(toDate) } } });
    const result = new Map<string, Array<number | null>>(productIds.map((id) => [id, months.map(() => null)]));
    for (const row of rows) result.get(row.productId)![months.indexOf(toMonth(row.month))] = Number(row.price);
    return result;
  }

  private async regulatorRows(months: number, filter: { sellerId?: string; productId?: string }): Promise<{ window: string[]; rows: RegulatorRow[] }> {
    const window = await this.window(months);
    if (window.length === 0) return { window, rows: [] };
    // One month more than shown: a rise in the first month is measured against the month before it.
    const [before] = monthsUntil(window[0], 2);
    const prices = await this.prisma.monitoredPrice.findMany({
      where: { month: { gte: toDate(before) }, seller: { kind: 'monopolist' }, ...(filter.sellerId ? { sellerId: filter.sellerId } : {}), ...(filter.productId ? { productId: filter.productId } : {}) },
      include: { product: true, seller: true },
    });
    const productIds = [...new Set(prices.map((p) => p.productId))];
    const extended = [before, ...window];
    const [official, market] = productIds.length ? await Promise.all([this.officialPrices(productIds, extended), this.stats(window[0], productIds, true)]) : [new Map<string, Array<number | null>>(), []];

    const groups = new Map<string, typeof prices>();
    for (const price of prices) groups.set(`${price.productId}|${price.sellerId}`, [...(groups.get(`${price.productId}|${price.sellerId}`) ?? []), price]);
    const rows = [...groups.values()].map((group): RegulatorRow => {
      const { product, seller } = group[0];
      const series = extended.map((month) => {
        const row = group.find((p) => toMonth(p.month) === month);
        return row ? Number(row.price) : null;
      });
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
        alerts: detectAlerts(extended, series, officialSeries).filter((alert) => alert.month !== before),
        changePercent: change(shown.find((v) => v !== null), shown.at(-1)),
      };
    });
    rows.sort((a, b) => a.product.position - b.product.position || a.seller.id.localeCompare(b.seller.id));
    return { window, rows };
  }
}
