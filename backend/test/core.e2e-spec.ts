import { COSTS, createClient, TestClient } from './helpers';

describe('sign-in, products, costs, calculation', () => {
  let api: TestClient;
  let productId: string;

  beforeAll(async () => {
    api = await createClient();
  });
  afterAll(() => api.close());

  it('reports health', async () => {
    const { status, body } = await api.get('/health');
    expect(status).toBe(200);
    expect(body).toEqual({ status: 'ok', database: true, redis: true, ai: true, aiProviders: [{ name: 'fake', ok: true }] });
  });

  it('greets the signed-in seller in the requested language', async () => {
    const uz = await api.get('/auth/me');
    expect(uz.status).toBe(200);
    expect(uz.body.user.id).toMatch(/^usr_/);
    expect(uz.body.greeting).toContain('SmartPrice AI');
    expect(uz.body.examples).toHaveLength(3);

    const ru = await api.get('/auth/me', { 'accept-language': 'ru' });
    expect(ru.body.greeting).toContain('Здравствуйте');
    const cyrillic = await api.get('/auth/me', { 'accept-language': 'uz-Cyrl' });
    expect(cyrillic.body.greeting).toContain('Ассалому алайкум');
  });

  it('no longer opens anonymous sessions', async () => {
    expect((await api.send('POST', '/sessions')).status).toBe(404);
  });

  it('accepts a JSON content type with an empty body and rejects malformed JSON', async () => {
    // An empty body must reach the route (which then finds no such product), not be refused by the parser.
    const empty = await fetch(`${api.baseUrl}/products/prd_x/market/analyze`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${api.accessToken}` } });
    expect(empty.status).toBe(404);
    const malformed = await fetch(`${api.baseUrl}/products`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${api.accessToken}` }, body: '{"name": ' });
    expect(malformed.status).toBe(400);
    expect(((await malformed.json()) as { error: { code: string } }).error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects requests that are not signed in', async () => {
    const missing = await api.send('POST', '/products', { name: 'Tort' }, { authorization: '' });
    expect(missing.status).toBe(401);
    expect(missing.body.error.code).toBe('AUTH_REQUIRED');
    const unknown = await api.get('/products/prd_x', { authorization: 'Bearer not-a-token' });
    expect(unknown.status).toBe(401);
    expect(unknown.body.error.code).toBe('TOKEN_INVALID');
    // The old header no longer opens anything.
    const legacy = await api.get('/products/prd_x', { authorization: '', 'x-session-id': 'ses_unknown' });
    expect(legacy.status).toBe(401);
  });

  it('sends a seller who has not chosen an account type to onboarding first', async () => {
    const { accessToken } = await api.loginAs('yangi@test.uz');
    const { status, body } = await api.send('POST', '/products', { name: 'Tort' }, { authorization: `Bearer ${accessToken}` });
    expect(status).toBe(403);
    expect(body.error.code).toBe('ONBOARDING_REQUIRED');
  });

  it('creates a product from just a name and asks the first question', async () => {
    const { status, body } = await api.send('POST', '/products', { name: 'Uy sharoitida tort 1 kg' });
    expect(status).toBe(201);
    expect(body).toMatchObject({ name: 'Uy sharoitida tort 1 kg', unit: null, monthlyVolume: null, stage: 'collecting_costs', rates: { taxPercent: 0, commissionPercent: 0, defectPercent: 0 } });
    expect(body.id).toMatch(/^prd_/);
    expect(body.firstMessage).toContain("o'lchovda");

    const { body: messages } = await api.get(`/products/${body.id}/messages`);
    expect(messages.messages).toHaveLength(1);
    expect(messages.messages[0]).toMatchObject({ role: 'assistant', content: body.firstMessage });
  });

  it('creates a fully specified product and starts with the first cost question', async () => {
    const { body } = await api.send('POST', '/products', { name: 'Tort', businessType: 'production', unit: 'dona', monthlyVolume: 60, region: 'Toshkent' });
    productId = body.id;
    expect(body).toMatchObject({ businessType: 'production', unit: 'dona', monthlyVolume: 60, region: 'Toshkent' });
    expect(body.firstMessage).toContain("so'm");
  });

  it('validates product input and reports the failing field', async () => {
    const { status, body } = await api.send('POST', '/products', { name: 'x', monthlyVolume: -5, businessType: 'bank' });
    expect(status).toBe(400);
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(body.error.details.map((d: { field: string }) => d.field).sort()).toEqual(['businessType', 'monthlyVolume', 'name']);
  });

  it('localizes error messages', async () => {
    const { body } = await api.get('/products/prd_missing', { 'accept-language': 'ru' });
    expect(body.error).toEqual({ code: 'PRODUCT_NOT_FOUND', message: 'Товар не найден' });
  });

  it("hides another seller's product", async () => {
    const other = { authorization: `Bearer ${await api.newUser()}` };
    for (const path of ['', '/costs', '/calculation', '/report', '/market', '/messages']) {
      const { status } = await api.get(`/products/${productId}${path}`, other);
      expect(status).toBe(404);
    }
    const write = await api.send('POST', `/products/${productId}/costs`, COSTS.material, other);
    expect(write.status).toBe(404);
  });

  it('updates product details and rates, rejecting impossible rates', async () => {
    const ok = await api.send('PATCH', `/products/${productId}`, { monthlyVolume: 60, rates: { taxPercent: 4 } });
    expect(ok.status).toBe(200);
    expect(ok.body.rates).toEqual({ taxPercent: 4, commissionPercent: 0, defectPercent: 0 });

    const bad = await api.send('PATCH', `/products/${productId}`, { rates: { commissionPercent: 97 } });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('RATES_TOO_HIGH');
  });

  it('adds costs and enforces the type/per rules', async () => {
    for (const cost of [COSTS.material, COSTS.logistics, COSTS.rent]) {
      const { status, body } = await api.send('POST', `/products/${productId}/costs`, cost);
      expect(status).toBe(201);
      expect(body).toMatchObject({ ...cost, source: 'user', status: 'confirmed' });
    }
    const mismatch = await api.send('POST', `/products/${productId}/costs`, { ...COSTS.rent, per: 'unit' });
    expect(mismatch.status).toBe(400);
    const noBatchSize = await api.send('POST', `/products/${productId}/costs`, { ...COSTS.logistics, batchSize: undefined });
    expect(noBatchSize.status).toBe(400);
    const negative = await api.send('POST', `/products/${productId}/costs`, { ...COSTS.material, amount: -1 });
    expect(negative.status).toBe(400);
    const fractional = await api.send('POST', `/products/${productId}/costs`, { ...COSTS.material, amount: 10.5 });
    expect(fractional.status).toBe(400);
  });

  it('lists costs with the categories still to be covered', async () => {
    const { body } = await api.get(`/products/${productId}/costs`);
    expect(body.confirmed).toHaveLength(3);
    expect(body.suggested).toEqual([]);
    expect(body.missingCategories).toContain('labor');
    expect(body.missingCategories).not.toContain('logistics');
  });

  it('calculates the unit cost', async () => {
    // 45 000 + 600 000/50 + 1 230 000/60 = 45 000 + 12 000 + 20 500
    const { status, body } = await api.get(`/products/${productId}/calculation`);
    expect(status).toBe(200);
    expect(body).toMatchObject({ unitCost: 77_500, variablePerUnit: 57_000, fixedPerUnit: 20_500, fixedPerMonth: 1_230_000, monthlyVolume: 60 });
    expect(body.breakdown[0]).toEqual({ category: 'material', amountPerUnit: 45_000, percent: 58.1, label: 'Xomashyo' });
    expect(body.warnings).toEqual([{ code: 'NO_LABOR_COST', message: "O'z mehnatingiz narxi kiritilmagan" }]);
  });

  it('edits and deletes a cost, and the calculation follows', async () => {
    const { body: list } = await api.get(`/products/${productId}/costs`);
    const material = list.confirmed.find((c: { category: string }) => c.category === 'material');
    const edited = await api.send('PATCH', `/costs/${material.id}`, { amount: 50_000 });
    expect(edited.body.amount).toBe(50_000);
    expect((await api.get(`/products/${productId}/calculation`)).body.unitCost).toBe(82_500);

    const invalid = await api.send('PATCH', `/costs/${material.id}`, { per: 'month' });
    expect(invalid.status).toBe(400);

    const rent = list.confirmed.find((c: { category: string }) => c.category === 'rent');
    expect((await api.send('DELETE', `/costs/${rent.id}`)).status).toBe(204);
    expect((await api.get(`/products/${productId}/calculation`)).body.unitCost).toBe(62_000);
    expect((await api.send('DELETE', `/costs/${rent.id}`)).status).toBe(404);
  });

  it('checks a price without market data', async () => {
    // net = 100 000 × 0.96 = 96 000; profit = 96 000 − 62 000
    const { status, body } = await api.send('POST', `/products/${productId}/price-check`, { price: 100_000 });
    expect(status).toBe(200);
    expect(body).toEqual({ price: 100_000, marginPercent: 34, profitPerUnit: 34_000, profitPerMonth: 2_040_000, breakEvenVolume: 0, isLoss: false, position: null, cheaperThanPercent: null, rank: null });
    const loss = await api.send('POST', `/products/${productId}/price-check`, { price: 50_000 });
    expect(loss.body.isLoss).toBe(true);
    expect((await api.send('POST', `/products/${productId}/price-check`, { price: 0 })).status).toBe(400);
  });

  it('becomes ready for market only when every required category is covered', async () => {
    expect((await api.get(`/products/${productId}`)).body.stage).toBe('collecting_costs');
    let missing: string[] = (await api.get(`/products/${productId}/costs`)).body.missingCategories;
    expect(missing.length).toBeGreaterThan(0);
    for (const category of missing) {
      const { status, body } = await api.send('POST', `/products/${productId}/costs/skip`, { category });
      expect(status).toBe(200);
      missing = body.missingCategories;
    }
    expect(missing).toEqual([]);
    expect((await api.get(`/products/${productId}`)).body.stage).toBe('ready_for_market');
  });

  it('refuses market analysis for a product with no costs', async () => {
    const { body: empty } = await api.send('POST', '/products', { name: 'Yangi mahsulot' });
    const { status, body } = await api.send('POST', `/products/${empty.id}/market/analyze`);
    expect(status).toBe(409);
    expect(body.error.code).toBe('MARKET_NOT_READY');
  });

  it('serves the OpenAPI document', async () => {
    const response = await fetch(api.baseUrl.replace('/api/v1', '/docs-json'));
    expect(response.status).toBe(200);
    expect(Object.keys(((await response.json()) as { paths: object }).paths)).toContain('/api/v1/products/{id}/report');
  });
});
