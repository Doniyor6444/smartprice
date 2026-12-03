import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';
import { detectAlerts, PriceAlert } from './alerts';

/**
 * MOCK DATA. Builds the market the monitoring screens show until real data replaces it: who sells each
 * product of data/mock-market.json and at what price, month by month. Everything is computed from the
 * product and seller ids, so every run gives the same market and tests can rely on its figures.
 */

const names = z.object({ uz: z.string().min(1), 'uz-Cyrl': z.string().min(1), ru: z.string().min(1) });
const catalogueSchema = z.object({
  categories: z.array(z.object({ id: z.string(), name: names, template: z.string(), seasonality: z.number().min(0).max(0.5), peakMonth: z.number().int().min(1).max(12) })),
  products: z.array(
    z.object({
      id: z.string(),
      category: z.string(),
      name: names,
      unit: names,
      basePrice: z.number().int().positive(),
      template: z.string(),
      /** tariff: the state sets the price. statistics: the state publishes an average. null: no official price. */
      priceBasis: z.enum(['tariff', 'statistics']).nullable(),
      /** STIRs of the dominant entities that produce it. */
      producers: z.array(z.string()),
    }),
  ),
});

export type MockCatalogue = z.infer<typeof catalogueSchema>;
export type MockCategory = MockCatalogue['categories'][number];
export type MockProduct = MockCatalogue['products'][number];

export interface MockSeller {
  id: string;
  kind: 'monopolist' | 'entrepreneur';
  name: string;
  stir: string | null;
  region: string;
  /** What a monopolist dominates, from the registry. */
  market: string | null;
}

export interface MockPrice {
  productId: string;
  sellerId: string;
  /** YYYY-MM */
  month: string;
  price: number;
  unitCost: number;
  volume: number;
}

export interface MockOfficialPrice {
  productId: string;
  month: string;
  price: number;
  basis: 'tariff' | 'statistics';
}

export interface MockAnomaly extends PriceAlert {
  productId: string;
  sellerId: string;
}

export interface MockMarket {
  months: string[];
  categories: MockCategory[];
  products: MockProduct[];
  sellers: MockSeller[];
  prices: MockPrice[];
  official: MockOfficialPrice[];
  /** Every alert the monopolists' prices raise; all of them are planted below. */
  anomalies: MockAnomaly[];
}

export function loadCatalogue(dataDir: string): MockCatalogue {
  return catalogueSchema.parse(JSON.parse(readFileSync(resolve(process.cwd(), dataDir, 'mock-market.json'), 'utf8')));
}

const ENTREPRENEURS = 72;
const REGIONS = ['Toshkent shahri', 'Toshkent viloyati', 'Samarqand viloyati', "Farg'ona viloyati", 'Andijon viloyati', 'Namangan viloyati', 'Buxoro viloyati', 'Qashqadaryo viloyati', 'Surxondaryo viloyati', 'Xorazm viloyati', 'Navoiy viloyati', 'Jizzax viloyati', 'Sirdaryo viloyati', "Qoraqalpog'iston Respublikasi"];

/**
 * Violations for the regulator's screen to find, all inside the last four months.
 * rise: the price is multiplied from that month on. over: the price is set that far above the official one.
 * `ago` counts months back from the last one (0 = the last month).
 */
const PLANTED: Array<{ productId: string; stir: string; rise?: number; over?: number; ago: number[] }> = [
  { productId: 'sement-m400-50-kg', stir: '200000015', rise: 1.22, ago: [2] },
  { productId: 'shakar-1-kg', stir: '200000017', rise: 1.2, ago: [1] },
  { productId: 'un-birinchi-nav-50-kg', stir: '200000023', rise: 1.2, ago: [3] },
  { productId: 'tabiiy-gaz-aholi-1-m3', stir: '200000003', over: 1.09, ago: [3, 2] },
  { productId: 'benzin-ai-92-1-litr', stir: '200000012', over: 1.12, ago: [1, 0] },
  { productId: 'issiq-suv-1-m3', stir: '200000007', over: 1.07, ago: [0] },
];

/** The shortest period that still shows every planted violation. */
export const MIN_MONTHS = 4;

/** A repeatable stream of numbers in [0, 1) for one key. */
function stream(key: string): () => number {
  let h = 1779033703 ^ key.length;
  for (let i = 0; i < key.length; i++) {
    h = Math.imul(h ^ key.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const between = (random: () => number, low: number, high: number) => low + random() * (high - low);

/** Three significant digits, the way prices are quoted. */
function roundPrice(value: number): number {
  if (value < 100) return Math.max(1, Math.round(value));
  const step = 10 ** (Math.floor(Math.log10(value)) - 2);
  return Math.round(value / step) * step;
}

export function monthsUntil(until: string, count: number): string[] {
  const [year, month] = until.split('-').map(Number);
  return Array.from({ length: count }, (_, i) => {
    const date = new Date(Date.UTC(year, month - 1 - (count - 1 - i), 1));
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
  });
}

export function buildMockMarket(catalogue: MockCatalogue, registry: Array<{ stir: string; name: string; market?: string; region?: string | null }>, options: { until: string; months: number }): MockMarket {
  if (options.months < MIN_MONTHS) throw new Error(`the mock market needs at least ${MIN_MONTHS} months: the planted violations sit in the last four`);
  const months = monthsUntil(options.until, options.months);
  const last = months.length - 1;
  const categoryOf = new Map(catalogue.categories.map((c) => [c.id, c]));

  const monopolists: MockSeller[] = registry.map((e) => ({ id: `mon-${e.stir}`, kind: 'monopolist', name: e.name, stir: e.stir, region: e.region ?? 'Respublika', market: e.market ?? null }));
  const entrepreneurs: Array<MockSeller & { categories: string[] }> = Array.from({ length: ENTREPRENEURS }, (_, k) => {
    const count = catalogue.categories.length;
    const first = k % count;
    const second = (k * 7 + 3) % count === first ? (first + 1) % count : (k * 7 + 3) % count;
    const number = String(k + 1).padStart(3, '0');
    return { id: `ent-${number}`, kind: 'entrepreneur', name: `Tadbirkor ${number}`, stir: null, region: REGIONS[k % REGIONS.length], market: null, categories: [catalogue.categories[first].id, catalogue.categories[second].id] };
  });

  const prices: MockPrice[] = [];
  const official: MockOfficialPrice[] = [];
  const anomalies: MockAnomaly[] = [];

  for (const product of catalogue.products) {
    const category = categoryOf.get(product.category);
    if (!category) throw new Error(`mock product ${product.id} names an unknown category ${product.category}`);
    const random = stream(product.id);
    const yearly = between(random, 0.06, 0.14);
    const amplitude = category.seasonality * between(random, 0.6, 1.4);

    // What the product costs on the market each month: it reaches the catalogue price in the last month.
    const level = months.map((month, i) => {
      const season = 1 + amplitude * Math.cos((2 * Math.PI * (Number(month.slice(5)) - category.peakMonth)) / 12);
      return product.basePrice * (1 + yearly) ** ((i - last) / 12) * season;
    });

    let officialByMonth: Array<number | null> = months.map(() => null);
    if (product.priceBasis === 'tariff') {
      // A tariff changes at most once a year, by a step.
      const step = between(random, 0.06, 0.12);
      const from = 1 + Math.floor(random() * Math.max(1, last));
      officialByMonth = months.map((_, i) => roundPrice(i >= from ? product.basePrice : product.basePrice / (1 + step)));
    } else if (product.priceBasis === 'statistics') {
      officialByMonth = level.map((value) => roundPrice(value * 0.98));
    }
    months.forEach((month, i) => {
      const price = officialByMonth[i];
      if (price !== null && product.priceBasis) official.push({ productId: product.id, month, price, basis: product.priceBasis });
    });

    const sellers: MockSeller[] = product.producers.map((stir) => {
      const seller = monopolists.find((m) => m.stir === stir);
      if (!seller) throw new Error(`mock product ${product.id} names a producer ${stir} missing from the registry`);
      return seller;
    });
    if (product.priceBasis !== 'tariff') {
      const inCategory = entrepreneurs.filter((e) => e.categories.includes(product.category));
      const chosen = inCategory.filter((e) => stream(`${product.id}|${e.id}|sells`)() < 0.7);
      for (const extra of inCategory) if (chosen.length < 3 && !chosen.includes(extra)) chosen.push(extra);
      sellers.push(...chosen);
    }

    for (const seller of sellers) {
      const own = stream(`${product.id}|${seller.id}`);
      const monopolist = seller.kind === 'monopolist';
      // A producer sells below retail; a trader sits a little under or over the market.
      const offset = monopolist ? between(own, 0.86, 0.9) : between(own, 0.93, 1.08);
      const margin = monopolist ? between(own, 0.05, 0.18) : between(own, 0.08, 0.35);
      const scale = between(own, 0.6, 1.4) * (monopolist ? 5000 : 1);
      const planted = PLANTED.find((p) => p.productId === product.id && `mon-${p.stir}` === seller.id);

      // What the seller would charge without a planted violation; its costs follow this, not the violation.
      const honest: number[] = [];
      const series = months.map((_, i) => {
        const tariff = product.priceBasis === 'tariff' ? officialByMonth[i] : null;
        let price = tariff ?? roundPrice(level[i] * offset * (1 + between(own, -1, 1) * (monopolist ? 0.003 : 0.015)));
        honest.push(price);
        if (planted?.rise && i >= last - planted.ago[0]) price = roundPrice(price * planted.rise);
        if (planted?.over && planted.ago.includes(last - i)) price = roundPrice((officialByMonth[i] ?? price) * planted.over);
        return price;
      });
      series.forEach((price, i) => {
        const volume = Math.round((3e8 / price) ** 0.55 * scale * between(own, 0.9, 1.1));
        prices.push({ productId: product.id, sellerId: seller.id, month: months[i], price, unitCost: Math.max(1, Math.min(price - 1, Math.round(honest[i] / (1 + margin)))), volume: Math.min(1_900_000_000, Math.max(1, volume)) });
      });
      if (monopolist) for (const alert of detectAlerts(months, series, officialByMonth)) anomalies.push({ productId: product.id, sellerId: seller.id, ...alert });
    }
  }

  for (const planted of PLANTED) if (!anomalies.some((a) => a.productId === planted.productId)) throw new Error(`planted anomaly for ${planted.productId} did not show: check the product id`);
  return { months, categories: catalogue.categories, products: catalogue.products, sellers: [...monopolists, ...entrepreneurs.map(({ categories: _categories, ...seller }) => seller)], prices, official, anomalies };
}
