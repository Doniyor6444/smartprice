import { newId } from '../src/common/ids';
import { CollectorService } from '../src/modules/collector/collector.service';
import type { RawListing, SourceAdapter } from '../src/modules/collector/types';
import { parseSse, createClient, TestClient } from './helpers';

const names = (events: { event: string }[]) => events.map((e) => e.event);

async function seedListings(api: TestClient, productKey: string, prices: number[], extra: Partial<{ isWholesale: boolean; shop: string }> = {}) {
  await api.prisma.listing.createMany({
    data: prices.map((price, index) => ({
      id: newId('lst'),
      productKey,
      sourceType: index % 2 ? 'telegram' : 'site',
      sourceName: index % 2 ? '@shirintortlar' : 'OLX',
      shopName: extra.shop ?? `Do'kon ${index + 1}`,
      title: `${productKey} ${price}`,
      price: BigInt(price),
      unit: 'dona',
      isWholesale: extra.isWholesale ?? false,
      url: `https://example.test/${productKey}/${price}/${index}/${extra.isWholesale ?? false}`,
    })),
  });
}

describe('conversation with a scripted model, market from stored offers, report', () => {
  let api: TestClient;
  let productId: string;

  beforeAll(async () => {
    api = await createClient();
    api.fake.onExtract('normalize_product', () => ({ normalizedName: 'tort', brand: null, category: 'Qandolat', searchQueries: ['tort', 'торт'] }));
    const { body } = await api.send('POST', '/products', { name: 'Uy sharoitida tort 1 kg' });
    productId = body.id;
    expect(body.category).toBe('Qandolat');
  });
  afterAll(() => api.close());

  it('rejects an empty message as ordinary JSON, before any stream starts', async () => {
    const { status, body } = await api.send('POST', `/products/${productId}/chat`, { message: '   ' });
    expect(status).toBe(400);
    expect(body.error.code).toBe('VALIDATION_ERROR');
  });

  it('streams text and applies tool calls in order', async () => {
    api.fake.enqueueChat([
      { tool: 'set_product_details', input: { businessType: 'production', unit: 'dona', monthlyVolume: 60 } },
      { text: 'Tushunarli, ' },
      { tool: 'add_cost', input: { name: 'Xomashyo', category: 'material', type: 'variable', amount: 45_000, per: 'unit' } },
      { text: 'xomashyo 45 000 so\'m. Tortni mijozga qanday yetkazasiz?' },
    ]);
    const events = await api.chat(productId, 'Donalab sotaman, oyiga 60 ta. Xomashyoga 45 ming ketadi');

    expect(names(events)).toEqual(['product_updated', 'token', 'cost_added', 'token', 'done']);
    expect(events[0].data.product).toMatchObject({ unit: 'dona', monthlyVolume: 60, businessType: 'production' });
    expect(events[2].data.cost).toMatchObject({ name: 'Xomashyo', amount: 45_000, source: 'ai', status: 'confirmed' });
    expect(events[4].data.messageId).toMatch(/^msg_/);

    const { body } = await api.get(`/products/${productId}/messages`);
    expect(body.messages.map((m: { role: string }) => m.role)).toEqual(['assistant', 'user', 'assistant']);
    expect(body.messages[2].content).toBe("Tushunarli, xomashyo 45 000 so'm. Tortni mijozga qanday yetkazasiz?");
  });

  it('gives the model its rules, the current state and a history that starts with the user', async () => {
    const call = api.fake.chatCalls[0];
    // The fixed rules travel separately from the per-turn state so that providers can cache them.
    call.system = `${call.systemStatic}\n${call.system}`;
    expect(call.system).toContain('Never work out a unit cost');
    expect(call.system).toContain('decline politely');
    expect(call.system).toContain('Logistics');
    expect(call.system).toContain('Product: Uy sharoitida tort 1 kg');
    expect(call.system).toContain('Reply in Uzbek in Latin script');
    expect(call.messages[0].role).toBe('user');
    expect(call.tools.map((t) => t.name)).toEqual(['set_product_details', 'add_cost', 'suggest_costs', 'skip_cost_category', 'lookup_reference_price', 'check_product_online', 'nothing_to_record', 'get_calculation', 'start_market_analysis']);
  });

  it('shows AI suggestions as checkboxes that do not count until confirmed', async () => {
    api.fake.enqueueChat([
      {
        tool: 'suggest_costs',
        input: {
          items: [
            { name: 'Quti', category: 'packaging', type: 'variable', amount: 6_000, per: 'unit', hint: 'Tort qutisi' },
            { name: 'Yetkazib berish', category: 'logistics', type: 'variable', amount: 15_000, per: 'unit', hint: 'Taksi yoki kuryer' },
          ],
        },
      },
      { text: 'Sizga mos keladiganlarini belgilang.' },
    ]);
    const events = await api.chat(productId, 'Bilmayman, yana nimalar bor?');
    expect(names(events)).toEqual(['suggestions', 'token', 'done']);
    const suggested = events[0].data.items;
    expect(suggested).toHaveLength(2);
    expect(suggested[0]).toMatchObject({ source: 'ai', status: 'suggested', hint: 'Tort qutisi' });

    expect((await api.get(`/products/${productId}/calculation`)).body.unitCost).toBe(45_000);

    const logistics = suggested.find((c: { category: string }) => c.category === 'logistics');
    const packaging = suggested.find((c: { category: string }) => c.category === 'packaging');
    const { status, body } = await api.send('POST', `/products/${productId}/costs/confirm`, {
      items: [
        { id: logistics.id, accepted: true, amount: 12_000 },
        { id: packaging.id, accepted: false },
      ],
    });
    expect(status).toBe(200);
    expect(body.suggested).toEqual([]);
    expect(body.confirmed.map((c: { name: string; amount: number }) => [c.name, c.amount])).toEqual([['Xomashyo', 45_000], ['Yetkazib berish', 12_000]]);
    expect((await api.get(`/products/${productId}/calculation`)).body.unitCost).toBe(57_000);

    const unknown = await api.send('POST', `/products/${productId}/costs/confirm`, { items: [{ id: 'cst_nope', accepted: true }] });
    expect(unknown.status).toBe(404);
  });

  it('goes on to the next question when the interface reports that suggestions were confirmed', async () => {
    const before = (await api.get(`/products/${productId}/messages`)).body.messages.length;
    api.fake.enqueueChat([{ text: 'Rahmat, yozib oldim. Qadoqqa qancha ketadi?' }]);
    const events = parseSse((await api.send('POST', `/products/${productId}/chat`, { event: 'costs_confirmed' })).raw);
    expect(names(events)).toEqual(['token', 'done']);

    // The model is told what happened; no user message is stored or shown for it.
    const call = api.fake.chatCalls[api.fake.chatCalls.length - 1];
    expect(call.messages[call.messages.length - 1]).toMatchObject({ role: 'user', content: expect.stringContaining('Note from the application') });
    const { messages } = (await api.get(`/products/${productId}/messages`)).body;
    expect(messages).toHaveLength(before + 1);
    expect(messages[messages.length - 1]).toMatchObject({ role: 'assistant', content: 'Rahmat, yozib oldim. Qadoqqa qancha ketadi?' });

    const both = await api.send('POST', `/products/${productId}/chat`, { message: 'salom', event: 'costs_confirmed' });
    expect(both.status).toBe(400);
  });

  it('reports what the assistant is doing while a tool runs', async () => {
    api.fake.enqueueChat([{ tool: 'get_calculation', input: {} }, { text: "Tannarx 57 000 so'm." }]);
    const events = parseSse((await api.send('POST', `/products/${productId}/chat`, { message: 'tannarx?' })).raw);
    expect(names(events)).toEqual(['activity', 'token', 'done']);
    expect(events[0].data).toEqual({ kind: 'calc' });
  });

  it('takes back text written before a tool whose result the answer depends on', async () => {
    api.fake.enqueueChat([{ text: 'Hozir qarab beraman. ' }, { tool: 'get_calculation', input: {} }, { text: "Tannarx 57 000 so'm." }]);
    const events = await api.chat(productId, 'tannarx qancha?');
    expect(names(events)).toEqual(['token', 'reset', 'token', 'done']);
    const { messages } = (await api.get(`/products/${productId}/messages`)).body;
    expect(messages[messages.length - 1].content).toBe("Tannarx 57 000 so'm.");
  });

  it('takes back the model\'s English note to itself written before it records a cost', async () => {
    api.fake.enqueueChat([
      { text: "The user gave a flour cost directly. I'll record it as a material cost." },
      { tool: 'add_cost', input: { name: 'Un', category: 'material', type: 'variable', amount: 1_875, per: 'unit' } },
      { text: "Yozib oldim: un — 1 875 so'm." },
    ]);
    const events = await api.chat(productId, 'un 250 gramm, kilosi 7500');
    expect(names(events)).toContain('reset');
    const { messages } = (await api.get(`/products/${productId}/messages`)).body;
    expect(messages[messages.length - 1].content).toBe("Yozib oldim: un — 1 875 so'm.");
    // The later tests count on the product's costs as they were.
    const added = events.find((e) => e.event === 'cost_added')!.data.cost.id;
    expect((await api.send('DELETE', `/costs/${added}`)).status).toBeLessThan(300);
  });

  it('does not start market analysis while required costs are missing', async () => {
    api.fake.enqueueChat([{ tool: 'start_market_analysis', input: {} }, { text: 'Avval yana bir nechta savol.' }]);
    const events = await api.chat(productId, 'Bozorni tahlil qil');
    expect(names(events)).toEqual(['token', 'done']);
    expect((await api.get(`/products/${productId}`)).body.stage).toBe('collecting_costs');
  });

  it('announces the stage change once everything required is covered', async () => {
    const missing: string[] = (await api.get(`/products/${productId}/costs`)).body.missingCategories;
    expect(missing).not.toContain('logistics');
    api.fake.enqueueChat([...missing.map((category) => ({ tool: 'skip_cost_category', input: { category } })), { tool: 'get_calculation', input: {} }, { text: "Tannarxingiz 57 000 so'm. Bozorni tahlil qilaymi?" }]);
    const events = await api.chat(productId, "Boshqa xarajatim yo'q");
    expect(names(events)).toEqual(['token', 'stage', 'done']);
    expect(events[1].data).toEqual({ stage: 'ready_for_market' });
  });

  it('reports a model failure in the middle of an answer as an error event', async () => {
    api.fake.enqueueChat([{ text: 'Bir daqiqa...' }, { tool: 'no_such_tool', input: {} }]);
    const events = await api.chat(productId, 'davom et');
    expect(names(events)).toEqual(['token', 'error']);
    expect(events[1].data.code).toBe('AI_UNAVAILABLE');
  });

  it('finishes the turn with the next question when the model fails after its tools ran but before it spoke', async () => {
    api.fake.enqueueChat([{ tool: 'get_calculation', input: {} }, { tool: 'no_such_tool', input: {} }]);
    const events = await api.chat(productId, 'hisoblab ber');
    expect(names(events)).toEqual(['token', 'done']);
    expect(events[0].data.text).toContain('57 000');
  });

  it('answers market analysis instantly from stored offers', async () => {
    await seedListings(api, 'tort', [110_000, 130_000, 150_000, 150_000, 170_000, 220_000, 9_000_000]);
    await seedListings(api, 'tort', [60_000], { isWholesale: true });
    await seedListings(api, 'televizor', [3_000_000, 4_000_000, 5_000_000]);

    api.fake.enqueueChat([{ tool: 'start_market_analysis', input: {} }, { text: 'Tahlil boshlandi.' }]);
    const events = await api.chat(productId, 'Ha, boshla');
    expect(names(events)).toEqual(['market_started', 'token', 'stage', 'done']);
    expect(events[2].data).toEqual({ stage: 'done' });

    const job = await api.get(`/jobs/${events[0].data.jobId}`);
    expect(job.body).toMatchObject({ type: 'market', status: 'done', progress: 100, step: 'Tayyor', found: 7 });
  });

  it('shows the market table with the seller placed by price', async () => {
    const { status, body } = await api.get(`/products/${productId}/market`);
    expect(status).toBe(200);
    expect(body.status).toBe('ready');
    // The 9 000 000 outlier, the wholesale price and the other product are excluded.
    expect(body.stats).toEqual({ min: 110_000, median: 150_000, average: 155_000, max: 220_000, count: 6 });
    expect(body.shops.map((s: { price: number }) => s.price)).toEqual([110_000, 130_000, 146_000, 150_000, 150_000, 170_000, 220_000]);
    expect(body.shops.map((s: { rank: number }) => s.rank)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(body.shops[2]).toEqual({ rank: 3, name: 'Siz', price: 146_000, isYou: true });
    expect(body.shops[0]).toMatchObject({ name: "Do'kon 1", source: 'site', sourceName: 'OLX', isYou: false, unit: 'dona' });
    expect(body.shops[0].url).toContain('https://example.test/tort/');
    expect(typeof body.collectedFrom).toBe('string');
  });

  it('builds the full report', async () => {
    const { status, body } = await api.get(`/products/${productId}/report`);
    expect(status).toBe(200);
    expect(Object.keys(body)).toEqual(['product', 'calculation', 'market', 'verdict', 'levers', 'recommendation', 'scenarios', 'warnings']);
    expect(['profitable', 'thin', 'loss']).toContain(body.verdict.status);
    expect(body.verdict.text).toContain("so'm");
    expect(body.levers.map((l: { kind: string }) => l.kind)).toContain('cut_cost');
    expect(body.product).toMatchObject({ id: productId, stage: 'done' });
    expect(body.calculation.unitCost).toBe(57_000);
    expect(body.market.stats.median).toBe(150_000);
    // 146 000 − 57 000 = 89 000 per unit; × 60 per month
    expect(body.recommendation).toEqual({
      price: 146_000,
      marginPercent: 61,
      profitPerUnit: 89_000,
      profitPerMonth: 5_340_000,
      breakEvenVolume: 0,
      position: 'average',
      cheaperThanPercent: 67,
      summary: "Bozorda o'rtacha narx 150 000 so'm. 146 000 so'mdan sotsangiz, donasiga 89 000 so'm, oyiga 5 340 000 so'm foyda qoladi.",
    });
    expect(body.scenarios.map((s: { label: string; price: number }) => [s.label, s.price])).toEqual([
      ['Arzon', 130_000],
      ['Tavsiya', 146_000],
      ["Bozor o'rtachasi", 150_000],
      ['Premium', 185_000],
    ]);
    expect(body.scenarios[0]).toEqual({ label: 'Arzon', price: 130_000, marginPercent: 56.2, profitPerUnit: 73_000, profitPerMonth: 4_380_000, breakEvenVolume: 0, isLoss: false, cheaperThanPercent: 67 });
    expect(body.warnings).toEqual([]);
  });

  it('uses the advisor text only when every figure in it was computed', async () => {
    api.fake.onExtract('advise', () => ({ summary: "146 000 so'mdan soting, oyiga 9 999 000 so'm foyda olasiz." }));
    let report = (await api.get(`/products/${productId}/report`)).body;
    expect(report.recommendation.summary).toContain("Bozorda o'rtacha narx 150 000 so'm");

    api.fake.onExtract('advise', () => ({ summary: "146 000 so'mdan sotsangiz, har tortdan 89 000 so'm qoladi. Bu bozordagi 150 000 so'mdan biroz arzon." }));
    report = (await api.get(`/products/${productId}/report`)).body;
    expect(report.recommendation.summary).toBe("146 000 so'mdan sotsangiz, har tortdan 89 000 so'm qoladi. Bu bozordagi 150 000 so'mdan biroz arzon.");
  });

  it('places a chosen price in the market', async () => {
    const { body } = await api.send('POST', `/products/${productId}/price-check`, { price: 160_000 });
    expect(body).toMatchObject({ price: 160_000, profitPerUnit: 103_000, position: 'above_average', cheaperThanPercent: 33, rank: 5, isLoss: false });
  });

  it('returns the report in Russian', async () => {
    api.fake.onExtract('advise', () => {
      throw new Error('down');
    });
    const { body } = await api.get(`/products/${productId}/report`, { 'accept-language': 'ru' });
    expect(body.recommendation.summary).toContain('Средняя цена на рынке — 150 000 сум');
    expect(body.scenarios.map((s: { label: string }) => s.label)).toEqual(['Дешевле', 'Рекомендуем', 'Средняя по рынку', 'Премиум']);
    expect(body.market.shops[2].name).toBe('Вы');
    expect(body.calculation.breakdown[0].label).toBe('Сырьё');
  });
});

describe('conversation without any language model (rule-based guide)', () => {
  let api: TestClient;
  let productId: string;
  const say = async (message: string) => {
    const events = await api.chat(productId, message);
    return { events, text: events.filter((e) => e.event === 'token').map((e) => e.data.text).join('') };
  };

  beforeAll(async () => {
    api = await createClient();
    const { body } = await api.send('POST', '/products', { name: 'Erkaklar futbolkasi', businessType: 'trade' });
    productId = body.id;
    expect(body.firstMessage).toContain("o'lchovda");
  });
  afterAll(() => api.close());

  it('collects unit, volume and costs step by step, politely', async () => {
    expect((await say('dona')).text).toContain('Oyiga taxminan nechta');
    const volume = await say('200 ta');
    expect(names(volume.events)).toEqual(['product_updated', 'token', 'done']);
    expect(volume.text).toContain('necha so\'mga sotib olasiz');

    const first = await say('45 ming');
    expect(names(first.events)).toEqual(['cost_added', 'token', 'done']);
    expect(first.events[0].data.cost).toMatchObject({ category: 'material', amount: 45_000, per: 'unit' });
    expect(first.text).toContain("Rahmat, yozib oldim: Tovarning xarid narxi — 45 000 so'm.");
  });

  it('declines off-topic questions and returns to the cost question', async () => {
    const { events, text } = await say('Bugun ob-havo qanday?');
    expect(names(events)).toEqual(['token', 'done']);
    expect(text).toContain('faqat mahsulotingiz xarajatlari');
    expect(text).toContain("so'm");
  });

  it('explains a cost when the user does not know it', async () => {
    expect((await say('bilmayman')).text).toContain('taxminiy summani yozing');
  });

  it('spreads a batch cost over the monthly volume and never skips logistics silently', async () => {
    const { events } = await say('600 000');
    expect(events[0].data.cost).toMatchObject({ category: 'logistics', amount: 600_000, per: 'batch', batchSize: 200 });
    // 45 000 + 600 000 / 200
    expect((await api.get(`/products/${productId}/calculation`)).body.unitCost).toBe(48_000);
  });

  it('finishes the checklist, reports the unit cost and starts the analysis on "ha"', async () => {
    let text = '';
    for (let i = 0; i < 12 && !text.includes('tannarxingiz'); i++) text = (await say("yo'q")).text;
    expect(text).toContain("1 dona tannarxingiz: 48 000 so'm. Bozor narxlarini tahlil qilaymi?");
    expect((await api.get(`/products/${productId}`)).body.stage).toBe('ready_for_market');

    const started = await say('ha');
    expect(names(started.events)).toContain('market_started');
    expect(started.text).toContain('Bozor tahlili boshlandi');
    await api.waitForJob(started.events.find((e) => e.event === 'market_started')!.data.jobId);
  });
});

describe('live market collection job', () => {
  let api: TestClient;
  let collector: CollectorService;

  const listing = (id: number, title: string, extra: Partial<RawListing> = {}): RawListing => ({
    sourceType: 'site',
    sourceName: 'OLX',
    shopName: `Sotuvchi ${id}`,
    title,
    text: title,
    url: `https://example.test/offer/${id}`,
    ...extra,
  });
  const adapter = (name: string, search: SourceAdapter['search']): SourceAdapter => ({ name, type: 'site', search });

  async function readyProduct(name: string, cost = 80_000) {
    const { body } = await api.send('POST', '/products', { name, unit: 'dona', monthlyVolume: 100 });
    await api.send('POST', `/products/${body.id}/costs`, { name: 'Xarid', category: 'material', type: 'variable', amount: cost, per: 'unit' });
    return body.id as string;
  }

  beforeAll(async () => {
    api = await createClient();
    collector = api.app.get(CollectorService);
  });
  afterAll(() => api.close());

  it('collects, judges and stores offers in the background, surviving a failing source', async () => {
    const seen: string[] = [];
    collector.useAdapters([
      adapter('good', async (query) => {
        seen.push(query);
        return [
          listing(1, 'Choynak chinni', { price: 90_000 }),
          listing(2, 'Choynak elektr', { price: 120_000 }),
          listing(3, 'Choynak 1.5 litr', { price: 150_000 }),
          listing(4, 'Chinni choynak', { text: 'Chinni choynak, narxi 110 ming so\'m', sourceType: 'telegram', sourceName: '@chinni' }),
          listing(5, 'Choynak', { text: 'Choynak sotiladi, narxi kelishiladi' }),
          listing(6, 'Divan yumshoq', { price: 2_000_000 }),
          listing(7, 'Choynak optom', { text: 'Choynak optom 40 000 so\'m', price: 40_000 }),
        ];
      }),
      adapter('broken', async () => {
        throw new Error('source is down');
      }),
    ]);
    const productId = await readyProduct('Choynak');

    const started = await api.send('POST', `/products/${productId}/market/analyze`);
    expect(started.status).toBe(202);
    expect(started.body.status).toBe('queued');
    expect((await api.get(`/products/${productId}/market`)).body.status).toBe('collecting');
    const again = await api.send('POST', `/products/${productId}/market/analyze`);
    expect(again.body.jobId).toBe(started.body.jobId); // one job per product at a time

    const job = await api.waitForJob(started.body.jobId);
    expect(job).toMatchObject({ status: 'done', progress: 100 });
    expect(seen.length).toBeGreaterThan(0);

    const market = (await api.get(`/products/${productId}/market`)).body;
    expect(market.status).toBe('ready');
    // No price → dropped; other product → dropped; wholesale → stored but not compared.
    expect(market.stats).toEqual({ min: 90_000, median: 115_000, average: 117_500, max: 150_000, count: 4 });
    expect(market.shops.filter((s: { isYou: boolean }) => !s.isYou).map((s: { price: number }) => s.price)).toEqual([90_000, 110_000, 120_000, 150_000]);
    expect((await api.get(`/products/${productId}`)).body.stage).toBe('done');
  });

  it('searches again while the stored offers were matched by rules only, and falls back to them', async () => {
    let searches = 0;
    collector.useAdapters([adapter('empty', async () => (searches++, []))]);
    const productId = await readyProduct('choynak');
    const started = await api.send('POST', `/products/${productId}/market/analyze`);
    expect(started.body.status).toBe('queued'); // the model never confirmed the four offers stored above
    expect(await api.waitForJob(started.body.jobId)).toMatchObject({ status: 'done' });
    expect(searches).toBeGreaterThan(0);
    expect((await api.get(`/products/${productId}/market`)).body.stats.count).toBe(4);
  });

  it('answers the next seller of the same product from checked offers, without searching again', async () => {
    collector.useAdapters([adapter('must-not-run', async () => { throw new Error('should not be called'); })]);
    await seedListings(api, 'choynak', [100_000, 105_000, 115_000, 125_000, 130_000]);
    const productId = await readyProduct('choynak');
    const { body } = await api.send('POST', `/products/${productId}/market/analyze`);
    expect(body.status).toBe('done');
    expect((await api.get(`/products/${productId}/market`)).body.stats.count).toBe(5);
  });

  it('uses the model verdicts when a model is available', async () => {
    api.fake.onExtract('judge_listings', () => ({
      items: [
        { index: 0, match: true, price: 10, currency: 'USD', unit: 'dona', isWholesale: false, brand: null, condition: 'unknown', details: null },
        { index: 1, match: true, price: 140_000, currency: 'UZS', unit: 'dona', isWholesale: false, brand: null, condition: 'unknown', details: null },
        { index: 2, match: true, price: null, currency: 'UZS', unit: null, isWholesale: false, brand: null, condition: 'unknown', details: null },
        { index: 3, match: false, price: 150_000, currency: 'UZS', unit: 'dona', isWholesale: false, brand: null, condition: 'unknown', details: null },
        { index: 4, match: true, price: 999, currency: 'UZS', unit: 'dona', isWholesale: false, brand: null, condition: 'unknown', details: null },
      ],
    }));
    collector.useAdapters([
      adapter('tg', async () => [
        listing(21, 'Samovar 10$', { text: 'Samovar 10$' }),
        listing(22, 'Samovar mis'),
        listing(23, 'Samovar narxi kelishiladi'),
        listing(24, 'Samovar uchun qopqoq'),
        listing(25, 'Samovar', { price: 135_000 }),
      ]),
    ]);
    const productId = await readyProduct('Samovar');
    const { body } = await api.send('POST', `/products/${productId}/market/analyze`);
    await api.waitForJob(body.jobId);
    const market = (await api.get(`/products/${productId}/market`)).body;
    // $10 × 12 800; the structured 135 000 outranks the model's 999; unmatched and unpriced offers are dropped.
    expect(market.shops.filter((s: { isYou: boolean }) => !s.isYou).map((s: { price: number }) => s.price)).toEqual([128_000, 135_000, 140_000]);
    api.fake.reset();
  });

  it('finds a branded product on the open web, keeps links the search returned, and explains the figures', async () => {
    const offers = [
      { title: 'Samsung Galaxy A55 8/256 qora', shop: 'Asaxiy', price: 4_800_000, currency: 'UZS', url: 'https://asaxiy.test/a55', note: 'yangi' },
      { title: 'Samsung Galaxy A55 8/256', shop: 'Texnomart', price: 5_000_000, currency: 'UZS', url: 'https://www.texnomart.test/a55' },
      { title: 'Samsung Galaxy A55 5G', shop: 'Alifshop', price: 400, currency: 'USD', url: 'https://alifshop.test/a55' },
      { title: 'Samsung A55 ideal', shop: 'Sotuvchi', price: 2_500_000, currency: 'UZS', url: 'https://bozor.test/list', note: 'ishlatilgan' },
      { title: 'Samsung A55 karobka bor', shop: 'Sotuvchi 2', price: 2_700_000, currency: 'UZS', url: 'https://bozor.test/list' },
      { title: 'Samsung Galaxy A55', shop: 'Uydirma', price: 1_000_000, currency: 'UZS', url: 'https://not-in-results.test/a55' },
    ];
    api.fake.onExtract('web_prices', (params) => {
      expect(params.webSearch).toEqual({ maxResults: 10 });
      params.onSources?.(['https://asaxiy.test/a55', 'https://texnomart.test/x', 'https://alifshop.test/a55', 'https://bozor.test/list'].map((url) => ({ url, title: '' })));
      return { offers };
    });
    api.fake.onExtract('judge_listings', (params) => {
      const given = JSON.parse(params.prompt.split('Offers:\n')[1]) as { index: number; title: string }[];
      return {
        items: given.map(({ index, title }) => ({
          index,
          match: true,
          price: null,
          currency: 'UZS',
          unit: 'dona',
          isWholesale: false,
          brand: 'Samsung',
          condition: /ideal|karobka/.test(title) ? 'used' : 'new',
          details: '8/256 GB',
        })),
      };
    });
    collector.useAdapters([]);
    const productId = await readyProduct('Samsung Galaxy A55', 4_200_000);
    // The web lookup starts when the product is created; the analysis either finds its offers stored or joins the same search.
    const { body } = await api.send('POST', `/products/${productId}/market/analyze`);
    await api.waitForJob(body.jobId);

    const market = (await api.get(`/products/${productId}/market`)).body;
    expect(market.status).toBe('ready');
    // The invented link is dropped; $400 is priced at the stored rate; the two used phones are listed but not counted.
    const rows = market.shops.filter((s: { isYou: boolean }) => !s.isYou);
    expect(rows.map((s: { price: number }) => s.price)).toEqual([4_800_000, 5_000_000, 5_120_000]);
    expect(rows[0]).toMatchObject({ name: 'Asaxiy', sourceName: 'asaxiy.test', brand: 'Samsung', condition: 'new', details: '8/256 GB', url: 'https://asaxiy.test/a55' });
    expect(market.excluded.map((e: { price: number; reason: string; url: string }) => [e.price, e.reason, e.url])).toEqual([
      [2_500_000, 'used', 'https://bozor.test/list'],
      [2_700_000, 'used', 'https://bozor.test/list'],
    ]);
    expect(market.excluded[0].reasonText).toBe('Ishlatilgan mahsulot');
    expect(market.basis).toMatchObject({ found: 5, counted: 3, excluded: { duplicate: 0, used: 2, outlier: 0, costBand: 0 } });
    expect(market.basis.text).toContain("O'rtacha narx 3 ta e'londan hisoblandi");
    expect(market.brands).toEqual([{ name: 'Samsung', min: 4_800_000, median: 5_000_000, average: 4_973_333, max: 5_120_000, count: 3 }]);
    api.fake.reset();
  });

  it('does not answer a different model number from stored offers', async () => {
    const searches: string[] = [];
    api.fake.onExtract('web_prices', (params) => (searches.push(params.prompt), { offers: [] }));
    collector.useAdapters([]);
    const productId = await readyProduct('Samsung Galaxy A35', 3_500_000);
    const { body } = await api.send('POST', `/products/${productId}/market/analyze`);
    expect(body.status).toBe('queued'); // the stored A55 offers are another product
    await api.waitForJob(body.jobId);
    expect((await api.get(`/products/${productId}/market`)).body.status).toBe('insufficient');
    expect(searches.length).toBeGreaterThan(0);
    api.fake.reset();
  });

  it('reports insufficient data instead of inventing prices when every source fails', async () => {
    collector.useAdapters([adapter('broken', async () => { throw new Error('down'); })]);
    const productId = await readyProduct('Noyob mahsulot xyz');
    const { body } = await api.send('POST', `/products/${productId}/market/analyze`);
    const job = await api.waitForJob(body.jobId);
    expect(job.status).toBe('done');

    const market = (await api.get(`/products/${productId}/market`)).body;
    expect(market).toMatchObject({ status: 'insufficient', stats: null, shops: [] });

    const report = (await api.get(`/products/${productId}/report`)).body;
    expect(report.warnings).toEqual([{ code: 'MARKET_INSUFFICIENT', message: "Bu mahsulot bo'yicha yetarli bozor narxi topilmadi" }]);
    // Cost-plus fallback: 80 000 / 0.75
    expect(report.recommendation).toMatchObject({ price: 107_000, position: null, cheaperThanPercent: null });
    expect(report.scenarios.map((s: { label: string }) => s.label)).toEqual(['Arzon', 'Tavsiya', 'Premium']);
  });

  it('streams job progress as server-sent events', async () => {
    collector.useAdapters([adapter('slow', async () => { await new Promise((r) => setTimeout(r, 300)); return [1, 2, 3].map((i) => listing(40 + i, 'Qozon', { price: 200_000 + i * 10_000 })); })]);
    const productId = await readyProduct('Qozon');
    const { body } = await api.send('POST', `/products/${productId}/market/analyze`);
    const stream = await api.get(`/jobs/${body.jobId}/stream`);
    const blocks = stream.raw.split('\n\n').filter(Boolean);
    expect(blocks.length).toBeGreaterThanOrEqual(2);
    expect(blocks[0]).toContain('event: progress');
    expect(blocks[blocks.length - 1]).toContain('event: done');
    expect(blocks[blocks.length - 1]).toContain('"found":3');
    expect((await api.get('/jobs/job_missing')).status).toBe(404);
  });
});

describe('file upload', () => {
  let api: TestClient;
  let productId: string;

  const upload = async (filename: string, content: Buffer | string, type = 'text/csv') => {
    const form = new FormData();
    form.append('file', new Blob([typeof content === 'string' ? content : new Uint8Array(content)], { type }), filename);
    const response = await fetch(`${api.baseUrl}/products/${productId}/upload`, { method: 'POST', headers: { authorization: `Bearer ${api.accessToken}` }, body: form });
    return { status: response.status, body: (await response.json()) as any };
  };

  beforeAll(async () => {
    api = await createClient();
    productId = (await api.send('POST', '/products', { name: 'Tort', unit: 'dona', monthlyVolume: 60 })).body.id;
  });
  afterAll(() => api.close());

  it('turns spreadsheet rows into suggestions the user must confirm', async () => {
    const csv = 'Nomi;Summa\nUn va shakar;45 000\nQuti;6000\nJami;51000\nIzoh;-\n';
    const { status, body } = await upload('xarajatlar.csv', csv);
    expect(status).toBe(202);
    const job = await api.waitForJob(body.jobId);
    expect(job).toMatchObject({ type: 'upload', status: 'done', found: 2 });

    const costs = (await api.get(`/products/${productId}/costs`)).body;
    expect(costs.confirmed).toEqual([]);
    expect(costs.suggested.map((c: { name: string; amount: number; source: string }) => [c.name, c.amount, c.source])).toEqual([['Un va shakar', 45_000, 'file'], ['Quti', 6_000, 'file']]);
    expect((await api.get(`/products/${productId}/calculation`)).body.unitCost).toBe(0);
  });

  it('uses the model to categorise rows when one is available, repairing inconsistent rows', async () => {
    api.fake.onExtract('extract_costs', () => ({
      items: [
        { name: 'Ijara', category: 'rent', type: 'fixed', amount: 1_500_000, per: 'unit', batchSize: null },
        { name: 'Yetkazish', category: 'logistics', type: 'variable', amount: 300_000, per: 'batch', batchSize: 50 },
        { name: 'Bo\'sh qator', category: 'other', type: 'variable', amount: 0, per: 'unit', batchSize: null },
      ],
    }));
    const { body } = await upload('oylik.csv', 'Ijara,1500000\nYetkazish,300000\n');
    expect((await api.waitForJob(body.jobId)).found).toBe(2);
    const suggested = (await api.get(`/products/${productId}/costs`)).body.suggested;
    expect(suggested.slice(-2)).toMatchObject([
      { name: 'Ijara', category: 'rent', type: 'fixed', per: 'month', amount: 1_500_000 },
      { name: 'Yetkazish', category: 'logistics', per: 'batch', batchSize: 50 },
    ]);
  });

  it('rejects unsupported, empty, oversized and missing files', async () => {
    expect((await upload('virus.exe', 'MZ', 'application/octet-stream')).body.error.code).toBe('FILE_TYPE_NOT_ALLOWED');
    expect((await upload('bosh.csv', '')).body.error.code).toBe('FILE_REQUIRED');

    const big = await upload('katta.csv', Buffer.alloc(10 * 1024 * 1024 + 10, 'a'));
    expect(big.status).toBe(413);
    expect(big.body.error.code).toBe('FILE_TOO_LARGE');

    const none = await api.send('POST', `/products/${productId}/upload`, {});
    expect(none.status).toBe(400);
    expect(none.body.error.code).toBe('FILE_REQUIRED');
  });

  it('marks the job failed when a scan cannot be read because no model answers', async () => {
    api.fake.reset();
    const { body } = await upload('chek.png', Buffer.from([0x89, 0x50, 0x4e, 0x47]), 'image/png');
    expect((await api.waitForJob(body.jobId)).status).toBe('failed');
  });
});
