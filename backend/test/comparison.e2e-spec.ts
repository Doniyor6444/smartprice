import { MonitoringService } from '../src/modules/monitoring/monitoring.service';
import { TestClient, createClient } from './helpers';

const ADMIN = { email: 'admin@test.uz', password: 'test-admin-password' };
const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

describe('comparison with the market and the official price', () => {
  let client: TestClient;
  let admin: Record<string, string>;

  const product = async (name: string, costs: Array<Record<string, unknown>>, headers?: Record<string, string>) => {
    const created = await client.send('POST', '/products', { name }, headers);
    const id = created.body.product?.id ?? created.body.id;
    await client.send('PATCH', `/products/${id}`, { monthlyVolume: 1000 }, headers);
    for (const cost of costs) expect((await client.send('POST', `/products/${id}/costs`, cost, headers)).status).toBe(201);
    return id as string;
  };
  const unit = (name: string, category: string, amount: number) => ({ name, category, type: 'variable', amount, per: 'unit' });

  beforeAll(async () => {
    client = await createClient();
    await client.app.get(MonitoringService).seed({ until: '2026-12', months: 12 });
    const login = await client.send('POST', '/admin/auth/login', ADMIN, { authorization: '' });
    admin = bearer(login.body.accessToken);
  });
  afterAll(() => client.close());

  it('compares a seller\'s product with the monitored market month by month and recommends a price', async () => {
    const id = await product('Tandir non', [unit('Un', 'material', 2400), unit('Ish haqi', 'labor', 600), unit('Yetkazib berish', 'logistics', 200), unit('Jarima', 'other', 100)]);
    const { status, body } = await client.get(`/products/${id}/comparison`);
    expect(status).toBe(200);
    expect(body.benchmark).toMatchObject({ id: 'tandir-non', name: 'Tandir non', unit: 'dona', priceBasis: 'statistics', source: 'auto' });
    expect(body.months).toEqual(['2026-09', '2026-10', '2026-11', '2026-12']);
    expect(body.market).toHaveLength(4);
    expect(body.market[3]).toEqual({ min: 4210, median: 4340, max: 4460, sellers: 3 });
    expect(body.official).toHaveLength(4);
    expect(body.official[3]).toBe(4470);

    // Decree 54: production cost, period expenses, and fines kept apart.
    expect(body.cost).toMatchObject({ unitCost: 3300, productionCost: 3000, periodExpenses: 200, financialExpenses: 0, fullCost: 3200, excludedPerUnit: 100 });
    expect(body.cost.groups[0]).toEqual({ group: 'production_material', label: 'Moddiy xarajatlar', amountPerUnit: 2400, percent: 75 });
    expect(body.cost.excluded).toEqual([{ name: 'Jarima', point: '2.3.15.13', amountPerUnit: 100 }]);

    expect(body.breakEvenPrice).toBe(3300);
    expect(body.rows.map((r: { key: string }) => r.key)).toEqual(expect.arrayContaining(['BREAK_EVEN', 'SCENARIO_RECOMMENDED', 'SCENARIO_MARKET', 'OFFICIAL']));
    for (const row of body.rows) expect(row).toMatchObject({ label: expect.any(String), price: expect.any(Number), marginPercent: expect.any(Number), profitPerUnit: expect.any(Number), isLoss: expect.any(Boolean) });
    expect(body.rows.find((r: { key: string }) => r.key === 'OFFICIAL')).toMatchObject({ price: 4470, label: 'Rasmiy narx', vsOfficialPercent: 0 });
    expect(body.recommendation).toMatchObject({ price: 4200, basis: 'market', profitPerUnit: 900, profitPerMonth: 900_000, vsMarketPercent: -3.2 });
    expect(body.recommendation.summary).toEqual(expect.any(String));
    expect(body.curve.length).toBeGreaterThanOrEqual(10);
    expect(body.curve[0].isLoss).toBe(true);
    // An ordinary seller is not bound by decree 722.
    expect(body.legal).toMatchObject({ applies: false, signals: [], justifiedCost: 3200 });
    expect(JSON.stringify(body)).not.toMatch(/Tadbirkor \d|ent-\d|mon-\d/);
  });

  it('answers in the language asked for', async () => {
    const id = await product('Tandir non', [unit('Un', 'material', 2400)]);
    const { body } = await client.get(`/products/${id}/comparison`, { 'accept-language': 'ru' });
    expect(body.benchmark.name).toBe('Лепёшка тандырная');
    expect(body.cost.groups[0].label).toBe('Материальные затраты');
    expect(body.rows.find((r: { key: string }) => r.key === 'BREAK_EVEN').label).toBe('Безубыточная цена');
  });

  it('lets the seller choose the benchmark, clear it, and go back to the automatic one', async () => {
    const id = await product('Uy noni', [unit('Un', 'material', 2400)]);
    const none = (await client.get(`/products/${id}/comparison`)).body;
    expect(none.benchmark).toBeNull();
    expect(none.market).toEqual([]);
    expect(none.recommendation).toMatchObject({ basis: 'cost' });
    expect(none.warnings.map((w: { code: string }) => w.code)).toContain('BENCHMARK_NOT_FOUND');

    const set = await client.send('PUT', `/products/${id}/benchmark`, { monitoredProductId: 'patir-non' });
    expect(set.status).toBe(200);
    expect(set.body.benchmark).toMatchObject({ id: 'patir-non', source: 'manual' });
    expect((await client.get(`/products/${id}/comparison`)).body.recommendation.basis).toBe('market');

    expect((await client.send('PUT', `/products/${id}/benchmark`, { monitoredProductId: 'no-such-product' })).status).toBe(404);
    expect((await client.send('PUT', `/products/${id}/benchmark`, { monitoredProductId: 5 })).status).toBe(400);

    const cleared = await client.send('PUT', `/products/${id}/benchmark`, { monitoredProductId: null });
    expect(cleared.body.benchmark).toBeNull();
    const tandir = await product('Tandir non', [unit('Un', 'material', 2400)]);
    await client.send('PUT', `/products/${tandir}/benchmark`, { monitoredProductId: null });
    expect((await client.get(`/products/${tandir}/comparison`)).body.benchmark).toBeNull();
    const auto = await client.send('DELETE', `/products/${tandir}/benchmark`);
    expect(auto.body.benchmark).toMatchObject({ id: 'tandir-non', source: 'auto' });
  });

  it('warns when the units differ, shows more months on request, and has no prices before any cost', async () => {
    const id = await product('Shakar', [unit('Shakar', 'material', 9000)]);
    await client.send('PATCH', `/products/${id}`, { unit: 'qop' });
    const body = (await client.get(`/products/${id}/comparison?months=12`)).body;
    expect(body.benchmark).toMatchObject({ id: 'shakar-1-kg', unit: 'kg' });
    expect(body.months).toHaveLength(12);
    expect(body.warnings.map((w: { code: string }) => w.code)).toContain('BENCHMARK_UNIT_DIFFERS');

    // The same unit written in another language or form is not a difference.
    await client.send('PATCH', `/products/${id}`, { unit: 'kg' });
    for (const lang of ['uz', 'ru']) expect((await client.get(`/products/${id}/comparison`, { 'accept-language': lang })).body.warnings.map((w: { code: string }) => w.code)).not.toContain('BENCHMARK_UNIT_DIFFERS');
    await client.send('PATCH', `/products/${id}`, { unit: '1 кг' });
    expect((await client.get(`/products/${id}/comparison`)).body.warnings.map((w: { code: string }) => w.code)).not.toContain('BENCHMARK_UNIT_DIFFERS');

    // Rates no price can cover still leave the market on the screen.
    await client.send('PATCH', `/products/${id}`, { rates: { taxPercent: 50, commissionPercent: 45 } });
    const steep = await client.get(`/products/${id}/comparison`);
    expect(steep.status).toBe(200);
    expect(steep.body).toMatchObject({ recommendation: null, rows: [] });
    expect(steep.body.market).toHaveLength(4);
    expect(steep.body.warnings.map((w: { code: string }) => w.code)).toContain('RATES_TOO_HIGH');

    const empty = await product('Tandir non', []);
    const blank = (await client.get(`/products/${empty}/comparison`)).body;
    expect(blank).toMatchObject({ recommendation: null, rows: [], curve: [], breakEvenPrice: null, legal: null });
    expect(blank.market).toHaveLength(4);
    expect((await client.get(`/products/${id}/comparison?months=99`)).status).toBe(400);
  });

  it('holds a confirmed monopolist to the tariff and tells it what decree 722 asks', async () => {
    const session = await client.loginAs('gaz@example.uz');
    const me = bearer(session.accessToken);
    const onboarded = await client.send('POST', '/me/onboarding', { accountType: 'legal_entity', organization: { name: 'Demo Gaz', stir: '200000003' } }, me);
    const id = await product('Tabiiy gaz aholi 1 m3', [unit('Gaz', 'material', 1000), unit('Jarima', 'other', 50)], me);

    const before = (await client.get(`/products/${id}/comparison`, me)).body;
    expect(before.legal.applies).toBe(false);

    await client.send('POST', `/admin/organizations/${onboarded.body.user.organization.id}/monopoly`, { decision: 'confirm' }, admin);
    const body = (await client.get(`/products/${id}/comparison`, me)).body;
    expect(body.benchmark).toMatchObject({ id: 'tabiiy-gaz-aholi-1-m3', priceBasis: 'tariff' });
    // No unnamed sellers for a tariff: the market is empty, the tariff is the reference.
    expect(body.market[3]).toBeNull();
    expect(body.official[3]).toBe(1500);
    expect(body.recommendation).toMatchObject({ price: 1500, basis: 'tariff' });
    expect(Math.max(...body.rows.filter((r: { key: string }) => r.key !== 'BREAK_EVEN').map((r: { price: number }) => r.price))).toBe(1500);
    expect(body.legal).toMatchObject({ applies: true, justifiedCost: 1000, profitabilityPercent: 50 });
    const signals = body.legal.signals;
    expect(signals.map((s: { code: string }) => s.code)).toEqual(['LEGAL_DECLARATION_REQUIRED', 'LEGAL_EXCLUDED_COSTS']);
    expect(signals[1]).toMatchObject({ severity: 'warning', clauses: ['722: 9', '722: 47'], amountPerUnit: 50, message: expect.stringContaining('50') });

    // A price it might think of charging: above the tariff.
    const check = await client.send('POST', `/products/${id}/comparison/check`, { price: 1650 }, me);
    expect(check.status).toBe(200);
    expect(check.body).toMatchObject({ price: 1650, vsOfficialPercent: 10 });
    expect(check.body.legal.signals.find((s: { code: string }) => s.code === 'LEGAL_ABOVE_TARIFF')).toMatchObject({ percent: 10, unjustifiedIncomePerMonth: 150_000, possibleFinePerMonth: 82_500 });
  });

  it('lets a browser on another origin use every method the API has', async () => {
    const preflight = await fetch(`${client.baseUrl}/products/x/benchmark`, { method: 'OPTIONS', headers: { origin: 'http://localhost:5173', 'access-control-request-method': 'PUT', 'access-control-request-headers': 'authorization,content-type' } });
    const allowed = (preflight.headers.get('access-control-allow-methods') ?? '').split(/,\s*/);
    expect(allowed).toEqual(expect.arrayContaining(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']));
  });

  it('is closed to other sellers and to requests without a token', async () => {
    const id = await product('Tandir non', [unit('Un', 'material', 2400)]);
    const other = bearer(await client.newUser());
    expect((await client.get(`/products/${id}/comparison`, other)).status).toBe(404);
    expect((await client.send('PUT', `/products/${id}/benchmark`, { monitoredProductId: 'patir-non' }, other)).status).toBe(404);
    expect((await client.get(`/products/${id}/comparison`, { authorization: '' })).status).toBe(401);
  });
});
