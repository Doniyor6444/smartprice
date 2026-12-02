import { MonitoringService } from '../src/modules/monitoring/monitoring.service';
import { TestClient, createClient } from './helpers';

const ADMIN = { email: 'admin@test.uz', password: 'test-admin-password' };

describe('market monitoring on mock data', () => {
  let client: TestClient;
  let admin: Record<string, string>;
  let planted: Array<{ productId: string; sellerId: string; month: string; kind: string; percent: number }>;

  beforeAll(async () => {
    client = await createClient();
    const market = await client.app.get(MonitoringService).seed({ until: '2026-12', months: 12 });
    planted = market.anomalies;
    const login = await client.send('POST', '/admin/auth/login', ADMIN, { authorization: '' });
    admin = { authorization: `Bearer ${login.body.accessToken}` };
  });
  afterAll(() => client.close());

  describe('for every signed-in seller', () => {
    it('lists the categories with how many products each holds', async () => {
      const { status, body } = await client.get('/monitoring/categories');
      expect(status).toBe(200);
      expect(body.categories).toHaveLength(25);
      expect(body.categories[0]).toEqual({ id: 'bread', name: 'Non va un mahsulotlari', products: 19 });
      expect(body.categories.reduce((sum: number, c: { products: number }) => sum + c.products, 0)).toBe(499);
      const russian = await client.get('/monitoring/categories', { 'accept-language': 'ru' });
      expect(russian.body.categories[0].name).toBe('Хлеб и мучные изделия');
    });

    it('lists products a page at a time with the latest month\'s prices', async () => {
      const { status, body } = await client.get('/monitoring/products?pageSize=20');
      expect(status).toBe(200);
      expect(body).toMatchObject({ total: 499, page: 1, pageSize: 20, month: '2026-12' });
      expect(body.products).toHaveLength(20);
      const product = body.products[0];
      expect(product).toMatchObject({ id: expect.any(String), name: expect.any(String), category: expect.any(String), unit: expect.any(String) });
      expect(product.price.min).toBeLessThanOrEqual(product.price.median);
      expect(product.price.median).toBeLessThanOrEqual(product.price.max);
      expect(product.price.sellers).toBeGreaterThanOrEqual(1);
      expect(typeof product.changePercent).toBe('number');
      const second = await client.get('/monitoring/products?pageSize=20&page=2');
      expect(second.body.products[0].id).not.toBe(product.id);
    });

    it('finds a product by its name in any of the three languages and filters by category and price basis', async () => {
      const uz = await client.get(`/monitoring/products?q=${encodeURIComponent('sement')}`);
      expect(uz.body.products.map((p: { id: string }) => p.id).sort()).toEqual(['sement-m400-50-kg', 'sement-m450-50-kg', 'sement-m500-50-kg']);
      const ru = await client.get(`/monitoring/products?q=${encodeURIComponent('цемент')}`, { 'accept-language': 'ru' });
      expect(ru.body.total).toBe(3);
      expect(ru.body.products[0].name).toMatch(/^Цемент/);
      expect(ru.body.products[0].unit).toBe('мешок');
      const cyr = await client.get(`/monitoring/products?q=${encodeURIComponent('цемент')}`, { 'accept-language': 'uz-Cyrl' });
      expect(cyr.body.products[0].name).toMatch(/^Цемент/);
      expect((await client.get('/monitoring/products?category=utilities')).body.total).toBe(13);
      const tariffs = await client.get('/monitoring/products?priceBasis=tariff&pageSize=100');
      expect(tariffs.body.total).toBe(24);
      expect(tariffs.body.products.every((p: { priceBasis: string; officialPrice: number }) => p.priceBasis === 'tariff' && p.officialPrice > 0)).toBe(true);
    });

    it('shows one product month by month, the last four months unless more are asked for, without naming any seller', async () => {
      const { status, body } = await client.get('/monitoring/products/kartoshka-1-kg');
      expect(status).toBe(200);
      expect(body.product).toMatchObject({ id: 'kartoshka-1-kg', name: 'Kartoshka 1 kg', unit: 'kg', category: 'produce', priceBasis: 'statistics' });
      expect(body.months.map((m: { month: string }) => m.month)).toEqual(['2026-09', '2026-10', '2026-11', '2026-12']);
      for (const month of body.months) {
        expect(month.min).toBeLessThanOrEqual(month.median);
        expect(month.median).toBeLessThanOrEqual(month.max);
        expect(month.sellers).toBeGreaterThanOrEqual(3);
        expect(month.officialPrice).toBeGreaterThan(0);
      }
      expect(JSON.stringify(body)).not.toMatch(/Tadbirkor|ent-0|mon-2/);
      const year = await client.get('/monitoring/products/kartoshka-1-kg?months=12');
      expect(year.body.months).toHaveLength(12);
      expect(year.body.months[0].month).toBe('2026-01');
      expect((await client.get('/monitoring/products/divan')).body.months[0].officialPrice).toBeNull();
    });

    it('answers 404 for an unknown product, 400 for a bad query and 401 without a token', async () => {
      const missing = await client.get('/monitoring/products/no-such-product');
      expect(missing.status).toBe(404);
      expect(missing.body.error.code).toBe('MONITORED_PRODUCT_NOT_FOUND');
      expect((await client.get('/monitoring/products?pageSize=1000')).status).toBe(400);
      expect((await client.get('/monitoring/products/divan?months=0')).status).toBe(400);
      expect((await client.get('/monitoring/products', { authorization: '' })).status).toBe(401);
    });
  });

  describe('for the regulator', () => {
    it('is closed to sellers', async () => {
      for (const path of ['/admin/regulator/summary', '/admin/regulator/monopolists', '/admin/regulator/alerts', '/admin/regulator/monopolists/mon-200000015', '/admin/regulator/products/sement-m400-50-kg']) {
        expect((await client.get(path)).status).toBe(403);
        expect((await client.get(path, { authorization: '' })).status).toBe(401);
      }
    });

    it('sums up the last four months: how many monopolists, products and alerts, month by month', async () => {
      const { status, body } = await client.get('/admin/regulator/summary', admin);
      expect(status).toBe(200);
      expect(body.months).toEqual(['2026-09', '2026-10', '2026-11', '2026-12']);
      expect(body.monopolists).toBe(25);
      expect(body.products).toBe(55);
      expect(body.alerts).toBe(planted.length);
      expect(body.alertsByMonth.map((m: { month: string }) => m.month)).toEqual(body.months);
      const december = planted.filter((a) => a.month === '2026-12');
      expect(body.alertsByMonth[3]).toEqual({ month: '2026-12', sharp_rise: december.filter((a) => a.kind === 'sharp_rise').length, above_official: december.filter((a) => a.kind === 'above_official').length });
      const one = await client.get('/admin/regulator/summary?months=1', admin);
      expect(one.body.months).toEqual(['2026-12']);
      expect(one.body.alerts).toBe(december.length);
    });

    it('lists exactly the planted violations as alerts, newest first, with the prices behind each', async () => {
      const { body } = await client.get('/admin/regulator/alerts', admin);
      const key = (a: { productId: string; sellerId: string; month: string; kind: string }) => `${a.productId}|${a.sellerId}|${a.month}|${a.kind}`;
      expect(body.alerts.map((a: any) => key({ productId: a.product.id, sellerId: a.seller.id, month: a.month, kind: a.kind })).sort()).toEqual(planted.map(key).sort());
      expect(body.alerts[0].month).toBe('2026-12');
      const gas = body.alerts.find((a: any) => a.product.id === 'tabiiy-gaz-aholi-1-m3' && a.month === '2026-10');
      expect(gas).toMatchObject({ kind: 'above_official', percent: 9.3, price: 1640, officialPrice: 1500, seller: { id: 'mon-200000003', name: "Demo Hududiy Gaz Ta'minoti AJ" }, product: { name: 'Tabiiy gaz aholi 1 m3', unit: 'm3' } });
      const rise = body.alerts.find((a: any) => a.product.id === 'sement-m400-50-kg' && a.kind === 'sharp_rise');
      expect(rise).toMatchObject({ month: '2026-10', price: 61600, previousPrice: 52300, percent: 17.8 });
      const filtered = await client.get('/admin/regulator/alerts?kind=sharp_rise', admin);
      expect(filtered.body.alerts.every((a: { kind: string }) => a.kind === 'sharp_rise')).toBe(true);
      expect(filtered.body.alerts).toHaveLength(planted.filter((a) => a.kind === 'sharp_rise').length);
    });

    it('lists the monopolists by name with their products and alerts, those with alerts first', async () => {
      const { body } = await client.get('/admin/regulator/monopolists', admin);
      expect(body.monopolists).toHaveLength(25);
      expect(body.monopolists[0].alerts).toBeGreaterThan(0);
      const cement = body.monopolists.find((m: { id: string }) => m.id === 'mon-200000015');
      expect(cement).toMatchObject({ name: 'Demo Sement Zavodi AJ', stir: '200000015', market: 'Portlandsement', region: 'Toshkent viloyati', products: 3, alerts: 4 });
      expect(typeof cement.changePercent).toBe('number');
    });

    it('shows one monopolist\'s prices month by month for a diagram, beside the official price and the market', async () => {
      const { status, body } = await client.get('/admin/regulator/monopolists/mon-200000015', admin);
      expect(status).toBe(200);
      expect(body.monopolist).toMatchObject({ id: 'mon-200000015', name: 'Demo Sement Zavodi AJ', stir: '200000015' });
      expect(body.months).toEqual(['2026-09', '2026-10', '2026-11', '2026-12']);
      const m400 = body.products.find((p: { id: string }) => p.id === 'sement-m400-50-kg');
      expect(m400).toMatchObject({ name: 'Sement M400 50 kg', unit: 'qop', priceBasis: 'statistics', prices: [52300, 61600, 59800, 59300], official: [59600, 57300, 55700, 55300] });
      expect(m400.market).toHaveLength(4);
      expect(m400.market.every((v: number) => v > 40_000 && v < 80_000)).toBe(true);
      expect(m400.changePercent).toBe(13.4);
      expect(m400.alerts.map((a: { month: string; kind: string }) => `${a.month} ${a.kind}`)).toEqual(['2026-10 sharp_rise', '2026-10 above_official', '2026-11 above_official', '2026-12 above_official']);
      expect(body.products[0].id).toBe('sement-m400-50-kg'); // products with alerts come first
      const year = await client.get('/admin/regulator/monopolists/mon-200000015?months=12', admin);
      expect(year.body.months).toHaveLength(12);
      expect(year.body.products.find((p: { id: string }) => p.id === 'sement-m400-50-kg').prices[0]).toBe(45800);
      expect((await client.get('/admin/regulator/monopolists/ent-001', admin)).status).toBe(404);
      expect((await client.get('/admin/regulator/monopolists/mon-999', admin)).body.error.code).toBe('MONOPOLIST_NOT_FOUND');
    });

    it('shows one product across its monopolists, with the other sellers only as an unnamed price band', async () => {
      const { status, body } = await client.get('/admin/regulator/products/shakar-1-kg', admin);
      expect(status).toBe(200);
      expect(body.product).toMatchObject({ id: 'shakar-1-kg', name: 'Shakar 1 kg', priceBasis: 'statistics' });
      expect(body.months).toHaveLength(4);
      expect(body.sellers.map((s: { id: string }) => s.id).sort()).toEqual(['mon-200000017', 'mon-200000018']);
      expect(body.sellers[0].prices).toHaveLength(4);
      expect(body.official).toHaveLength(4);
      expect(body.market).toHaveLength(4);
      expect(body.market[0]).toEqual({ min: expect.any(Number), median: expect.any(Number), max: expect.any(Number), sellers: expect.any(Number) });
      expect(JSON.stringify(body)).not.toMatch(/Tadbirkor|ent-0/);
      expect((await client.get('/admin/regulator/products/divan', admin)).status).toBe(404); // no monopolist sells it
    });

    it('gives product names in the administrator\'s language', async () => {
      const { body } = await client.get('/admin/regulator/monopolists/mon-200000015', { ...admin, 'accept-language': 'ru' });
      expect(body.products.find((p: { id: string }) => p.id === 'sement-m400-50-kg')).toMatchObject({ name: 'Цемент M400 50 кг', unit: 'мешок' });
    });
  });

  it('can be seeded again without doubling anything', async () => {
    await client.app.get(MonitoringService).seed({ until: '2026-12', months: 12 });
    expect((await client.get('/monitoring/products')).body.total).toBe(499);
    expect((await client.get('/admin/regulator/summary', admin)).body.alerts).toBe(planted.length);
  });
});
