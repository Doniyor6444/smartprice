import { loadConfig } from '../src/common/config';
import { PrismaService } from '../src/common/prisma.service';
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

    it('builds the market figures from the unnamed sellers only, so no single seller\'s price can be read off', async () => {
      // A tariff has one seller, the monopolist: its price is not shown here, only the official tariff.
      const gas = await client.get('/monitoring/products/tabiiy-gaz-aholi-1-m3');
      expect(gas.body.months.map((m: { month: string }) => m.month)).toEqual(['2026-09', '2026-10', '2026-11', '2026-12']);
      for (const month of gas.body.months) expect(month).toMatchObject({ min: null, median: null, max: null, average: null, sellers: 0, officialPrice: 1500 });
      const listed = (await client.get('/monitoring/products?q=tabiiy')).body.products[0];
      expect(listed).toMatchObject({ id: 'tabiiy-gaz-aholi-1-m3', price: null, changePercent: null, officialPrice: 1500 });
      // Where a monopolist and traders both sell, the monopolist's price stays out of the figures.
      const sugar = (await client.get('/monitoring/products/shakar-1-kg')).body.months[3];
      const band = (await client.get('/admin/regulator/products/shakar-1-kg', admin)).body.market[3];
      expect(sugar).toMatchObject({ min: band.min, median: band.median, max: band.max, sellers: band.sellers });
      expect(sugar.min).toBeGreaterThan(11_400);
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

    it('weighs each alert by decree 722: whether costs explain a rise, and what an overcharge above a tariff comes to', async () => {
      const prisma = client.app.get(PrismaService);
      const { alerts } = (await client.get('/admin/regulator/alerts?months=4', admin)).body;
      const rise = alerts.find((a: any) => a.kind === 'sharp_rise' && a.product.id === 'sement-m400-50-kg');
      // The price went up 17.8% while the unit cost barely moved: costs do not explain it (clause 28).
      expect(rise).toMatchObject({ month: '2026-10', costJustified: false, unjustifiedIncome: null, possibleFine: null });
      expect(Math.abs(rise.costChangePercent)).toBeLessThan(5);

      const gas = alerts.find((a: any) => a.kind === 'above_official' && a.product.id === 'tabiiy-gaz-aholi-1-m3' && a.month === '2026-10');
      const row = await prisma.monitoredPrice.findUniqueOrThrow({ where: { productId_sellerId_month: { productId: 'tabiiy-gaz-aholi-1-m3', sellerId: 'mon-200000003', month: new Date('2026-10-01T00:00:00Z') } } });
      // Clause 48: the excess over the tariff times what was sold. Clause 59: 5% of the revenue.
      expect(gas).toMatchObject({ price: 1640, officialPrice: 1500, unjustifiedIncome: 140 * row.volume, possibleFine: Math.round(1640 * row.volume * 0.05), costChangePercent: null, costJustified: null });
      // A published average is not a tariff: no sums are attached to exceeding it.
      const average = alerts.find((a: any) => a.kind === 'above_official' && a.product.priceBasis === 'statistics');
      expect(average).toMatchObject({ unjustifiedIncome: null, possibleFine: null });

      const summary = (await client.get('/admin/regulator/summary?months=4', admin)).body;
      const sum = (field: string) => alerts.reduce((total: number, a: any) => total + (a[field] ?? 0), 0);
      expect(summary).toMatchObject({ unjustifiedIncome: sum('unjustifiedIncome'), possibleFines: sum('possibleFine') });
      expect(summary.unjustifiedIncome).toBeGreaterThan(0);

      // Profitability (clause 3) month by month: it jumps with the unexplained rise.
      const cement = (await client.get('/admin/regulator/monopolists/mon-200000015', admin)).body.products.find((p: any) => p.id === 'sement-m400-50-kg');
      expect(cement.profitability).toHaveLength(4);
      expect(cement.profitability[1]).toBeGreaterThan(cement.profitability[0] + 10);
      const detail = (await client.get('/admin/regulator/products/sement-m400-50-kg', admin)).body.sellers[0];
      expect(detail.profitability).toEqual(cement.profitability);
    });

    it('gives product names in the administrator\'s language', async () => {
      const { body } = await client.get('/admin/regulator/monopolists/mon-200000015', { ...admin, 'accept-language': 'ru' });
      expect(body.products.find((p: { id: string }) => p.id === 'sement-m400-50-kg')).toMatchObject({ name: 'Цемент M400 50 кг', unit: 'мешок' });
    });
  });

  describe('for the administrator: ordinary sellers without names', () => {
    it('shows the average unit cost of every product, and the markup over it, to the administrator alone', async () => {
      const { status, body } = await client.get('/admin/market/products?category=bread', admin);
      expect(status).toBe(200);
      expect(body).toMatchObject({ total: 19, month: '2026-12' });
      const bread = body.products.find((p: any) => p.id === 'tandir-non');
      // The same row as the open catalogue, plus what it costs to make on average.
      expect(bread).toMatchObject({ name: 'Tandir non', price: { median: 4340 }, cost: { average: expect.any(Number), sellers: expect.any(Number), marginPercent: expect.any(Number) } });
      expect(bread.cost.sellers).toBeGreaterThanOrEqual(3);
      expect(bread.cost.average).toBeGreaterThan(1000);
      expect(bread.cost.average).toBeLessThan(4340);
      expect(bread.cost.marginPercent).toBeGreaterThan(0);
      // A tariff product has no unnamed sellers; its cost is the monopolists' own.
      const gas = (await client.get('/admin/market/products?q=Tabiiy gaz aholi', admin)).body.products[0];
      expect(gas).toMatchObject({ price: null, cost: { average: expect.any(Number) } });

      const history = (await client.get('/admin/market/products/tandir-non?months=4', admin)).body;
      expect(history.months).toHaveLength(4);
      for (const month of history.months) expect(month).toMatchObject({ median: expect.any(Number), averageCost: expect.any(Number), marginPercent: expect.any(Number) });
      expect(history.months.at(-1).averageCost).toBe(bread.cost.average);
      expect((await client.get('/admin/market/products/yoq-mahsulot', admin)).status).toBe(404);

      const overview = (await client.get('/admin/market/overview', admin)).body;
      expect(overview.marginPercent).toBeGreaterThan(0);
      expect(overview.categories.find((c: any) => c.id === 'bread').marginPercent).toBeGreaterThan(0);

      // Sellers see prices only: what others spend is not theirs to see.
      expect((await client.get('/admin/market/products')).status).toBe(403);
      expect((await client.get('/admin/market/products/tandir-non')).status).toBe(403);
      expect((await client.get('/monitoring/products?category=bread')).body.products[0].cost).toBeUndefined();
    });

    it('shows how the unnamed sellers\' prices moved by category, the biggest movers and where the sellers are', async () => {
      const { status, body } = await client.get('/admin/market/overview', admin);
      expect(status).toBe(200);
      expect(body.months).toEqual(['2026-09', '2026-10', '2026-11', '2026-12']);
      expect(body).toMatchObject({ sellers: 72, products: 475 });
      expect(body.categories).toHaveLength(25);
      const bread = body.categories.find((c: any) => c.id === 'bread');
      expect(bread).toMatchObject({ name: 'Non va un mahsulotlari', products: 19, sellers: expect.any(Number), changePercent: expect.any(Number) });
      // An index: the first month shown is 100, the rest follow the typical price.
      expect(bread.index).toHaveLength(4);
      expect(bread.index[0]).toBe(100);
      expect(bread.index[3]).toBeCloseTo(100 + bread.changePercent, 1);
      // Utilities are almost all tariffs sold by monopolists alone: only the one product traders sell counts here.
      expect(body.categories.find((c: any) => c.id === 'utilities').products).toBe(1);

      expect(body.rising).toHaveLength(5);
      expect(body.falling).toHaveLength(5);
      for (const row of body.rising) expect(row.changePercent).toBeGreaterThan(0);
      for (const row of body.falling) expect(row.changePercent).toBeLessThan(0);
      expect(body.rising[0].changePercent).toBeGreaterThanOrEqual(body.rising[1].changePercent);
      expect(body.falling[0].changePercent).toBeLessThanOrEqual(body.falling[1].changePercent);
      expect(body.rising[0]).toMatchObject({ id: expect.any(String), name: expect.any(String), from: expect.any(Number), to: expect.any(Number) });
      expect(body.regions).toHaveLength(14);
      expect(body.regions.reduce((sum: number, r: any) => sum + r.sellers, 0)).toBe(72);
      expect(JSON.stringify(body)).not.toMatch(/Tadbirkor \d|ent-\d|mon-\d|Demo /);
    });

    it('counts what real sellers entered on the platform, in groups of three or more only', async () => {
      const add = async (name: string, amount: number, headers: Record<string, string>) => {
        const created = await client.send('POST', '/products', { name }, headers);
        const id = created.body.product?.id ?? created.body.id;
        await client.send('POST', `/products/${id}/costs`, { name: 'Xomashyo', category: 'material', type: 'variable', amount, per: 'unit' }, headers);
      };
      const sellers = await Promise.all([1, 2, 3].map(async () => ({ authorization: `Bearer ${await client.newUser()}` })));
      for (const [i, headers] of sellers.entries()) await add('Tandir non', 3000 + i * 500, headers);
      await add('Sement M400', 40_000, sellers[0]);
      // One seller with several such products still counts once: the middle figure must not be theirs alone.
      await add('Tandir non', 9000, sellers[2]);
      await add('Tandir non', 9500, sellers[2]);

      const { platform } = (await client.get('/admin/market/overview', admin)).body;
      expect(platform.sellers).toBeGreaterThanOrEqual(3);
      expect(platform.products).toBeGreaterThanOrEqual(6);
      expect(platform.benchmarks).toContainEqual({ id: 'tandir-non', name: 'Tandir non', sellers: 3, medianUnitCost: 3500, marketMedian: 4340 });
      // One seller's cement would be that seller's own cost: not shown.
      expect(platform.benchmarks.find((b: any) => b.id === 'sement-m400-50-kg')).toBeUndefined();
    });

    it('is for the administrator only and takes the same months parameter', async () => {
      expect((await client.get('/admin/market/overview')).status).toBe(403);
      expect((await client.get('/admin/market/overview', { authorization: '' })).status).toBe(401);
      expect((await client.get('/admin/market/overview?months=12', admin)).body.months).toHaveLength(12);
      expect((await client.get('/admin/market/overview?months=0', admin)).status).toBe(400);
    });
  });

  describe('with gaps in the data', () => {
    it('still reports a jump across a missing month and leaves out a seller with nothing in the months shown', async () => {
      const prisma = client.app.get(PrismaService);
      const key = { productId: 'sement-m500-50-kg', sellerId: 'mon-200000015' };
      // One early figure for the next month does not move every screen to a month nobody else has reported yet.
      await prisma.monitoredPrice.create({ data: { ...key, month: new Date('2027-01-01T00:00:00Z'), price: 70_000n, unitCost: 60_000n, volume: 10 } });
      expect((await client.get('/admin/regulator/summary', admin)).body.months).toEqual(['2026-09', '2026-10', '2026-11', '2026-12']);
      expect((await client.get('/monitoring/products?q=kartoshka')).body.month).toBe('2026-12');
      await prisma.monitoredPrice.delete({ where: { productId_sellerId_month: { ...key, month: new Date('2026-11-01T00:00:00Z') } } });
      await prisma.monitoredPrice.update({ where: { productId_sellerId_month: { ...key, month: new Date('2026-12-01T00:00:00Z') } }, data: { price: 121_800n } });
      const page = (await client.get('/admin/regulator/monopolists/mon-200000015', admin)).body.products.find((p: { id: string }) => p.id === key.productId);
      expect(page.prices.slice(1)).toEqual([60_900, null, 121_800]);
      expect(page.alerts).toContainEqual({ month: '2026-12', kind: 'sharp_rise', percent: 100 });
      const alert = (await client.get('/admin/regulator/alerts?kind=sharp_rise', admin)).body.alerts.find((a: any) => a.product.id === key.productId);
      expect(alert).toMatchObject({ month: '2026-12', price: 121_800, previousPrice: 60_900 });

      await prisma.monitoredPrice.deleteMany({ where: { sellerId: 'mon-200000025', month: new Date('2026-12-01T00:00:00Z') } });
      const summary = (await client.get('/admin/regulator/summary?months=1', admin)).body;
      expect(summary).toMatchObject({ monopolists: 24, products: 51 });
      expect((await client.get('/admin/regulator/monopolists/mon-200000025?months=1', admin)).body.products).toEqual([]);
      expect((await client.get('/admin/regulator/products/yengil-avtomobil-damas?months=1', admin)).status).toBe(404);
    });
  });

  describe('keeping the mock data current', () => {
    it('refills data that ends before the current month, once, even when two instances start together', async () => {
      const monitoring = client.app.get(MonitoringService);
      await monitoring.seed({ until: '2026-06', months: 12 });
      expect((await client.get('/admin/regulator/summary', admin)).body.months.at(-1)).toBe('2026-06');
      const results = await Promise.all([monitoring.refreshMock('2026-12'), monitoring.refreshMock('2026-12')]);
      expect(results.filter(Boolean)).toHaveLength(1);
      expect((await client.get('/admin/regulator/summary', admin)).body.months).toEqual(['2026-09', '2026-10', '2026-11', '2026-12']);
      expect((await client.get('/monitoring/products')).body.total).toBe(499);
      expect(await monitoring.refreshMock('2026-12')).toBe(false);
    });

    it('is off unless the environment asks for it', () => {
      expect(loadConfig({ DATABASE_URL: 'x' }).MONITORING_SEED_MOCK).toBe(false);
      expect(loadConfig({ DATABASE_URL: 'x', MONITORING_SEED_MOCK: 'true' }).MONITORING_SEED_MOCK).toBe(true);
    });
  });

  it('can be seeded again without doubling anything', async () => {
    await client.app.get(MonitoringService).seed({ until: '2026-12', months: 12 });
    expect((await client.get('/monitoring/products')).body.total).toBe(499);
    expect((await client.get('/admin/regulator/summary', admin)).body.alerts).toBe(planted.length);
  });
});
