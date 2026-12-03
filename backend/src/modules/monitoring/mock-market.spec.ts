import { readFileSync } from 'node:fs';
import { buildMockMarket, loadCatalogue, MockMarket } from './mock-market';

const read = (name: string) => JSON.parse(readFileSync(`data/${name}`, 'utf8'));
const registry: Array<{ stir: string; name: string }> = read('dominant-entities.json');
const templateIds = new Set<string>(read('cost-templates.json').templates.map((t: { id: string }) => t.id));

describe('mock market for monitoring', () => {
  const catalogue = loadCatalogue('data');
  let market: MockMarket;
  const series = (productId: string, sellerId: string) => market.prices.filter((p) => p.productId === productId && p.sellerId === sellerId);
  const official = (productId: string, month: string) => market.official.find((o) => o.productId === productId && o.month === month)?.price;

  beforeAll(() => {
    market = buildMockMarket(catalogue, registry, { until: '2026-12', months: 12 });
  });

  it('holds about five hundred goods and services named in three languages', () => {
    expect(market.products.length).toBeGreaterThanOrEqual(495);
    expect(new Set(market.products.map((p) => p.id)).size).toBe(market.products.length);
    const categories = new Set(market.categories.map((c) => c.id));
    for (const product of market.products) {
      expect(product.id).toMatch(/^[a-z0-9-]{2,60}$/);
      expect(product.name.uz.trim()).not.toBe('');
      expect(product.name['uz-Cyrl']).toMatch(/[Ѐ-ӿ]/);
      expect(product.name.ru).toMatch(/[Ѐ-ӿ]/);
      expect(categories.has(product.category)).toBe(true);
      expect(templateIds.has(product.template)).toBe(true);
      expect(product.basePrice).toBeGreaterThan(0);
    }
  });

  it('covers the given months, oldest first', () => {
    expect(market.months).toHaveLength(12);
    expect(market.months[0]).toBe('2026-01');
    expect(market.months[11]).toBe('2026-12');
    expect(buildMockMarket(catalogue, registry, { until: '2026-02', months: 4 }).months).toEqual(['2025-11', '2025-12', '2026-01', '2026-02']);
  });

  it('makes every entity of the registry a monopolist with something to sell', () => {
    for (const entity of registry) {
      const seller = market.sellers.find((s) => s.stir === entity.stir);
      expect(seller).toMatchObject({ kind: 'monopolist', name: entity.name });
      expect(market.prices.some((p) => p.sellerId === seller!.id)).toBe(true);
    }
    expect(market.sellers.filter((s) => s.kind === 'entrepreneur').length).toBeGreaterThanOrEqual(60);
    expect(market.sellers.filter((s) => s.kind === 'entrepreneur').every((s) => s.stir === null)).toBe(true);
  });

  it('gives each seller of a product one price for every month', () => {
    const count = new Map<string, number>();
    for (const price of market.prices) count.set(`${price.productId}|${price.sellerId}`, (count.get(`${price.productId}|${price.sellerId}`) ?? 0) + 1);
    expect([...count.values()].every((n) => n === 12)).toBe(true);
    expect(new Set(market.prices.map((p) => `${p.productId}|${p.sellerId}|${p.month}`)).size).toBe(market.prices.length);
  });

  it('has at least three sellers for a traded product and only the monopolist for a tariff', () => {
    for (const product of market.products) {
      const sellers = new Set(market.prices.filter((p) => p.productId === product.id).map((p) => p.sellerId));
      if (product.priceBasis === 'tariff') expect([...sellers].sort()).toEqual(product.producers.map((stir) => `mon-${stir}`).sort());
      else expect(sellers.size).toBeGreaterThanOrEqual(3);
    }
  });

  it('uses whole positive numbers and a unit cost below the price', () => {
    for (const price of market.prices) {
      expect(Number.isInteger(price.price) && price.price > 0).toBe(true);
      expect(Number.isInteger(price.unitCost) && price.unitCost > 0 && price.unitCost < price.price).toBe(true);
      expect(Number.isInteger(price.volume) && price.volume > 0 && price.volume < 2_000_000_000).toBe(true);
    }
  });

  it('is the same on every run', () => {
    const again = buildMockMarket(catalogue, registry, { until: '2026-12', months: 12 });
    expect(again.prices).toEqual(market.prices);
    expect(again.official).toEqual(market.official);
  });

  it('keeps a tariff in steps and the monopolist on the tariff, except where an anomaly is planted', () => {
    const planted = new Set(market.anomalies.map((a) => `${a.productId}|${a.sellerId}|${a.month}`));
    for (const product of market.products.filter((p) => p.priceBasis === 'tariff')) {
      const tariffs = market.months.map((month) => official(product.id, month));
      expect(tariffs.every((t) => typeof t === 'number')).toBe(true);
      expect(new Set(tariffs).size).toBeLessThanOrEqual(2);
      for (const stir of product.producers)
        for (const row of series(product.id, `mon-${stir}`)) if (!planted.has(`${product.id}|mon-${stir}|${row.month}`)) expect(row.price).toBe(official(product.id, row.month));
    }
  });

  it('publishes an official average close to the market for socially significant goods', () => {
    const product = market.products.find((p) => p.id === 'kartoshka-1-kg')!;
    expect(product.priceBasis).toBe('statistics');
    for (const month of market.months) {
      const prices = market.prices.filter((p) => p.productId === product.id && p.month === month).map((p) => p.price);
      const average = prices.reduce((a, b) => a + b, 0) / prices.length;
      expect(official(product.id, month)! / average).toBeGreaterThan(0.85);
      expect(official(product.id, month)! / average).toBeLessThan(1.15);
    }
    expect(official('divan', '2026-12')).toBeUndefined();
  });

  it('moves prices over the year by a believable amount', () => {
    for (const product of market.products) {
      const at = (month: string) => {
        const prices = market.prices.filter((p) => p.productId === product.id && p.month === month).map((p) => p.price);
        return prices.reduce((a, b) => a + b, 0) / prices.length;
      };
      const change = at('2026-12') / at('2026-01');
      expect(change).toBeGreaterThan(0.7);
      expect(change).toBeLessThan(1.6);
    }
  });

  it('does not let a planted price rise carry the unit cost up with it', () => {
    const rows = series('sement-m400-50-kg', 'mon-200000015');
    const october = rows.findIndex((r) => r.month === '2026-10');
    expect(rows[october].price / rows[october - 1].price).toBeGreaterThan(1.15);
    expect(rows[october].unitCost / rows[october - 1].unitCost).toBeLessThan(1.05);
  });

  it('measures a product named by the kilogram in kilograms', () => {
    expect(market.products.filter((p) => / 1 kg$/.test(p.name.uz) && p.unit.uz !== 'kg').map((p) => p.id)).toEqual([]);
  });

  it('refuses a period too short to hold the planted violations', () => {
    expect(() => buildMockMarket(catalogue, registry, { until: '2026-12', months: 3 })).toThrow(/at least 4 months/);
  });

  it('plants a few violations by monopolists inside the last four months', () => {
    expect(market.anomalies.length).toBeGreaterThanOrEqual(6);
    const lastFour = new Set(market.months.slice(-4));
    for (const anomaly of market.anomalies) {
      expect(lastFour.has(anomaly.month)).toBe(true);
      expect(anomaly.sellerId).toMatch(/^mon-/);
      const rows = series(anomaly.productId, anomaly.sellerId);
      const index = rows.findIndex((r) => r.month === anomaly.month);
      if (anomaly.kind === 'sharp_rise') expect(rows[index].price / rows[index - 1].price).toBeGreaterThanOrEqual(1.15);
      else expect(rows[index].price / official(anomaly.productId, anomaly.month)!).toBeGreaterThan(1.05);
    }
    expect(new Set(market.anomalies.map((a) => a.kind))).toEqual(new Set(['sharp_rise', 'above_official']));
  });
});
