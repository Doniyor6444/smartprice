import { APP_CONFIG, AppConfig } from '../src/common/config';
import { MonitoringService } from '../src/modules/monitoring/monitoring.service';
import { TestClient, createClient } from './helpers';

const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

describe('the administrator sees what the platform\'s own sellers entered, and only those products', () => {
  let client: TestClient;
  let admin: Record<string, string>;
  let config: AppConfig;

  const product = async (name: string, amount: number, headers: Record<string, string>) => {
    const created = await client.send('POST', '/products', { name }, headers);
    const id = (created.body.product?.id ?? created.body.id) as string;
    await client.send('PATCH', `/products/${id}`, { monthlyVolume: 1000 }, headers);
    expect((await client.send('POST', `/products/${id}/costs`, { name: 'Xomashyo', category: 'material', type: 'variable', amount, per: 'unit' }, headers)).status).toBe(201);
    return id;
  };

  beforeAll(async () => {
    client = await createClient();
    config = client.app.get<AppConfig>(APP_CONFIG);
    config.ADMIN_PLATFORM_ONLY = true;
    await client.app.get(MonitoringService).seed({ until: '2026-12', months: 12 });
    const login = await client.send('POST', '/admin/auth/login', { email: config.ADMIN_EMAIL, password: config.ADMIN_PASSWORD }, { authorization: '' });
    admin = bearer(login.body.accessToken);
  });
  afterAll(() => client.close());

  it('shows nothing before a seller has entered a product', async () => {
    expect((await client.get('/admin/market/entries', admin)).body).toEqual({ entries: [] });
    expect((await client.get('/admin/market/categories', admin)).body).toEqual({ categories: [] });
    expect((await client.get('/admin/market/products', admin)).body).toMatchObject({ total: 0, products: [] });
    const overview = (await client.get('/admin/market/overview', admin)).body;
    expect(overview).toMatchObject({ products: 0, categories: [], rising: [], falling: [] });
    expect((await client.get('/admin/regulator/summary', admin)).body).toMatchObject({ monopolists: 0, products: 0, alerts: 0 });
    expect((await client.get('/admin/regulator/alerts', admin)).body.alerts).toEqual([]);
  });

  it('shows bread, and only bread, once an entrepreneur enters bread: their cost and price beside the market', async () => {
    const seller = bearer(await client.newUser());
    const id = await product('Tandir non', 3100, seller);
    // The price a seller tries on the comparison screen is the price they are thinking of.
    expect((await client.send('POST', `/products/${id}/comparison/check`, { price: 4500 }, seller)).status).toBe(200);

    const { status, body } = await client.get('/admin/market/entries', admin);
    expect(status).toBe(200);
    expect(body.entries).toHaveLength(1);
    expect(body.entries[0]).toMatchObject({
      name: 'Tandir non',
      benchmark: { id: 'tandir-non', name: 'Tandir non', category: 'bread' },
      seller: { kind: 'entrepreneur', name: null },
      unitCost: 3100,
      price: 4500,
      marginPercent: 45.2,
      monthlyVolume: 1000,
      marketMedian: 4340,
      officialPrice: 4470,
    });
    // An ordinary seller is never named, nor is their e-mail anywhere in the answer.
    expect(JSON.stringify(body)).not.toMatch(/@test\.uz/);

    expect((await client.get('/admin/market/categories', admin)).body.categories).toEqual([{ id: 'bread', name: 'Non va un mahsulotlari', products: 1 }]);
    const catalogue = (await client.get('/admin/market/products', admin)).body;
    expect(catalogue.total).toBe(1);
    expect(catalogue.products[0]).toMatchObject({ id: 'tandir-non', price: { median: 4340 }, platform: { sellers: 1, unitCost: 3100, price: 4500 } });
    expect((await client.get('/admin/market/products?category=building', admin)).body.total).toBe(0);
    const overview = (await client.get('/admin/market/overview', admin)).body;
    expect(overview.products).toBe(1);
    expect(overview.categories.map((c: any) => c.id)).toEqual(['bread']);
    for (const mover of [...overview.rising, ...overview.falling]) expect(mover.id).toBe('tandir-non');
  });

  it('names a monopolist, and brings in the alerts about the products it entered', async () => {
    const session = await client.send('POST', '/auth/google', { idToken: JSON.stringify({ sub: 'g-gaz', email: 'gaz@test.uz' }) }, { authorization: '' });
    const monopolist = bearer(session.body.accessToken);
    await client.send('POST', '/me/onboarding', { accountType: 'legal_entity', organization: { name: 'Demo Gaz', stir: '200000003' } }, monopolist);
    await product('Tabiiy gaz aholi 1 m3', 1200, monopolist);

    const entries = (await client.get('/admin/market/entries', admin)).body.entries;
    expect(entries).toHaveLength(2);
    const gas = entries.find((e: any) => e.seller.kind === 'monopolist');
    expect(gas).toMatchObject({ seller: { name: 'Demo Gaz', stir: '200000003' }, benchmark: { id: 'tabiiy-gaz-aholi-1-m3' }, unitCost: 1200, price: null, officialPrice: 1500 });

    expect((await client.get('/admin/market/products', admin)).body.total).toBe(2);
    const alerts = (await client.get('/admin/regulator/alerts?months=12', admin)).body.alerts;
    for (const alert of alerts) expect(alert.product.id).toBe('tabiiy-gaz-aholi-1-m3');
    const summary = (await client.get('/admin/regulator/summary?months=12', admin)).body;
    expect(summary.products).toBeLessThanOrEqual(1);
    expect(summary.alerts).toBe(alerts.length);
  });

  it('takes a general name ("non") for the kinds of it in the catalogue, and a word the catalogue does not know for nothing', async () => {
    const seller = bearer(await client.newUser());
    await product('non', 3000, seller);
    await product('Salom', 100, seller);
    const entries = (await client.get('/admin/market/entries', admin)).body.entries;
    // Compared with the first kind in the catalogue, and said so; the unknown word has nothing beside it.
    expect(entries.find((e: any) => e.name === 'non')).toMatchObject({ benchmark: { id: 'tandir-non', name: 'Tandir non' }, marketMedian: 4340 });
    expect(entries.find((e: any) => e.name === 'Salom')).toMatchObject({ benchmark: null, marketMedian: null });
    // Every kind of bread is now in the catalogue the administrator sees; still nothing but what was entered.
    const bread = (await client.get('/admin/market/products?category=bread', admin)).body.products.map((p: any) => p.id);
    expect(bread).toEqual(['tandir-non', 'obi-non', 'patir-non', 'buxanka-non-oq', 'buxanka-non-qora']);
    expect((await client.get('/admin/market/categories', admin)).body.categories.map((c: any) => c.id)).toEqual(['bread', 'utilities']);
  });

  it('shows the whole reference market again when the restriction is switched off, and is closed to sellers', async () => {
    config.ADMIN_PLATFORM_ONLY = false;
    try {
      expect((await client.get('/admin/market/products', admin)).body.total).toBe(499);
      expect((await client.get('/admin/market/categories', admin)).body.categories).toHaveLength(25);
      expect((await client.get('/admin/market/entries', admin)).body.entries).toHaveLength(4);
    } finally {
      config.ADMIN_PLATFORM_ONLY = true;
    }
    expect((await client.get('/admin/market/entries')).status).toBe(403);
    expect((await client.get('/admin/market/categories')).status).toBe(403);
  });
});
