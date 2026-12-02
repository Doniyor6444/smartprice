import { APP_CONFIG, AppConfig } from '../src/common/config';
import { newId } from '../src/common/ids';
import { referenceKey } from '../src/modules/reference/sources';
import { createClient, parseSse, TestClient } from './helpers';

const text = (events: { event: string; data: any }[]) => events.filter((e) => e.event === 'token').map((e) => e.data.text).join('');
const added = (events: { event: string; data: any }[]) => events.filter((e) => e.event === 'cost_added').map((e) => e.data.cost);

describe('guided conversation: the application asks the questions of the product\'s template', () => {
  let api: TestClient;
  const readAnswers = () => api.fake.extractCalls.filter((c) => c.task === 'read_answer').length;

  beforeAll(async () => {
    api = await createClient();
    api.app.get<AppConfig>(APP_CONFIG).CHAT_MODE = 'guided';
  });
  afterAll(() => api.close());
  beforeEach(() => api.fake.reset());

  describe('a baker', () => {
    let id: string;

    it('gets the bakery template from the product name and is asked how the product is sold', async () => {
      const { status, body } = await api.send('POST', '/products', { name: 'Tandir non' });
      expect(status).toBe(201);
      expect(body.costTemplate).toBe('bakery');
      expect(body.firstMessage).toMatch(/o'lchovda/);
      id = body.id;

      const questions = (await api.get(`/products/${id}/questions`)).body;
      expect(questions).toMatchObject({ template: { id: 'bakery', name: 'Non va qandolat' }, answered: 0, total: 8, current: { key: 'flour' } });
    });

    it('is asked about flour first, once the unit and the volume are known', async () => {
      expect(text(await api.chat(id, 'dona'))).toMatch(/Oyiga taxminan nechta/);
      const reply = text(await api.chat(id, '3000'));
      expect(reply).toMatch(/qancha un ketadi/);
      expect(readAnswers()).toBe(0); // plain answers never go to a model
    });

    it('has quantity × price worked out by the application from what the model read', async () => {
      api.fake.onExtract('read_answer', () => ({ kind: 'calculation', quantity: 250, quantityUnit: 'g', price: 7500, priceUnit: 'kg' }));
      const events = await api.chat(id, '250 gramm, kilosi 7500');
      expect(added(events)).toEqual([expect.objectContaining({ name: 'Un', amount: 1875, category: 'material', per: 'unit', type: 'variable' })]);
      expect(text(events)).toMatch(/Un — 1 875 so'm \(250 g × 7 500\)/);
      expect(text(events)).toMatch(/boshqa masalliqlar/); // the next bakery question
      const call = api.fake.extractCalls.find((c) => c.task === 'read_answer')!;
      expect(call.prompt).toContain('250 gramm, kilosi 7500');
      expect(call.prompt).toContain('Un');
    });

    it('takes a bare amount by rules, without a model', async () => {
      const events = await api.chat(id, '900');
      expect(added(events)).toEqual([expect.objectContaining({ name: 'Boshqa masalliqlar', amount: 900 })]);
      expect(readAnswers()).toBe(0);
      expect(text(events)).toMatch(/gaz va elektr/);
    });

    it('explains how to work the figure out when the seller does not know, and records nothing', async () => {
      const events = await api.chat(id, 'bilmayman');
      expect(added(events)).toEqual([]);
      expect(text(events)).toMatch(/Oxirgi oyda/);
      expect((await api.get(`/products/${id}/questions`)).body.current.key).toBe('oven_energy');
    });

    it('records a monthly cost and skips a cost the seller does not have', async () => {
      expect(added(await api.chat(id, '1,5 mln'))).toEqual([expect.objectContaining({ amount: 1_500_000, per: 'month', type: 'fixed', category: 'utilities' })]);
      api.fake.onExtract('read_answer', () => ({ kind: 'none' }));
      const events = await api.chat(id, 'qadoq ishlatmayman');
      expect(added(events)).toEqual([]);
      expect(text(events)).toMatch(/ish haqi/);
      expect(added(await api.chat(id, '6 mln'))).toEqual([expect.objectContaining({ name: 'Ish haqi', amount: 6_000_000 })]);
    });

    it('goes on to the general questions the template does not cover, then offers the market analysis', async () => {
      const progress = (await api.get(`/products/${id}/questions`)).body;
      expect(progress).toMatchObject({ answered: 5, total: 8, current: { key: 'inbound_delivery' } });
      expect((await api.get(`/products/${id}`)).body.stage).toBe('collecting_costs');

      await api.chat(id, "yo'q");
      await api.chat(id, "yo'q");
      const events = await api.chat(id, "yo'q");
      expect(events.map((e) => e.event)).toContain('stage');
      expect(text(events)).toMatch(/tannarxingiz: 5 275 so'm/); // 1 875 + 900 + (1 500 000 + 6 000 000) / 3 000
      expect((await api.get(`/products/${id}/calculation`)).body.unitCost).toBe(5275);
      expect((await api.get(`/products/${id}/questions`)).body).toMatchObject({ answered: 8, total: 8, current: null });
      expect((await api.get(`/products/${id}/costs`)).body.missingCategories).toEqual([]);
    });

    it('starts the market analysis on "ha", and never let a model lead the conversation', async () => {
      const events = await api.chat(id, 'ha');
      expect(events.map((e) => e.event)).toContain('market_started');
      expect(api.fake.chatCalls).toHaveLength(0);
    });
  });

  describe('a cement plant, in Russian', () => {
    const ru = { 'accept-language': 'ru' };
    let id: string;
    const chat = async (message: string) => parseSse((await api.send('POST', `/products/${id}/chat`, { message }, ru)).raw);

    it('is asked the cement questions in Russian', async () => {
      const { body } = await api.send('POST', '/products', { name: 'Цемент М400', businessType: 'production', unit: 'мешок', monthlyVolume: 20000 }, ru);
      expect(body.costTemplate).toBe('cement_brick');
      expect(body.firstMessage).toMatch(/сырьё \(клинкер/);
      id = body.id;
    });

    it('asks for the total instead of guessing when no model can read a compound answer', async () => {
      const events = await chat('2 мешка клинкера по 50 тысяч');
      expect(added(events)).toEqual([]);
      expect(text(events)).toMatch(/напишите сумму в сумах/);
      expect(text(events)).toMatch(/сырьё \(клинкер/);
    });

    it('refuses a reading whose units cannot be compared', async () => {
      api.fake.onExtract('read_answer', () => ({ kind: 'calculation', quantity: 2, quantityUnit: 'qop', price: 50000, priceUnit: 'kg' }));
      const events = await chat('2 мешка, кило по 50 тысяч');
      expect(added(events)).toEqual([]);
      expect(readAnswers()).toBe(1);
      expect(text(events)).toMatch(/напишите сумму в сумах/);
    });

    it('quotes the official price when the seller does not know and one is on record', async () => {
      await api.prisma.referencePrice.deleteMany({}); // this table is not cleared between runs
      await api.prisma.referencePrice.create({
        data: { id: newId('ref'), source: 'uzex', itemCode: 'sement-test', name: 'Sement M400', nameKey: referenceKey('Sement M400'), unit: 'tonna', price: 650_000n, observedOn: new Date('2026-11-28') },
      });
      const events = await chat('не знаю');
      expect(added(events)).toEqual([]);
      expect(text(events)).toMatch(/Sement M400 — 650 000 сум за tonna/);
      expect(text(events)).toMatch(/Разделите стоимость сырья/);
    });

    it('settles a template question once, even though later ones share its category', async () => {
      expect(added(await chat('38 000'))).toEqual([expect.objectContaining({ name: 'Сырьё', amount: 38_000 })]);
      const progress = (await api.get(`/products/${id}/questions`, ru)).body;
      expect(progress.current.key).toBe('energy');
      expect(progress.answered).toBe(1);
    });
  });

  describe('answers that must not turn into wrong figures', () => {
    let id: string;
    beforeAll(async () => {
      id = (await api.send('POST', '/products', { name: 'Tandir non', unit: 'dona', monthlyVolume: 3000 })).body.id;
    });
    const costs = async () => (await api.get(`/products/${id}/costs`)).body.confirmed;

    it('ignores a number the model made up', async () => {
      api.fake.onExtract('read_answer', () => ({ kind: 'amount', amount: 777_777 }));
      const events = await api.chat(id, 'bozorda un narxi qancha ekan?');
      expect(added(events)).toEqual([]);
      expect(await costs()).toEqual([]);
    });

    it('does not record "3 kun" or "2 ishchi" as so\'m', async () => {
      expect(added(await api.chat(id, '3 kun'))).toEqual([]);
      expect(added(await api.chat(id, '2 ishchi'))).toEqual([]);
      expect(await costs()).toEqual([]);
    });

    it('does not claim to have saved a sum the cost sheet refused', async () => {
      const events = await api.chat(id, '99999999999999999999999');
      expect(added(events)).toEqual([]);
      expect(text(events)).not.toMatch(/yozib oldim/);
      expect((await api.get(`/products/${id}/questions`)).body.current.key).toBe('flour');
    });

    it('reads a sum written with thousands separators in full', async () => {
      expect(added(await api.chat(id, '1.875'))).toEqual([expect.objectContaining({ name: 'Un', amount: 1875 })]);
    });

    it('lets costs entered by hand settle the questions of their category, so the product is not stuck', async () => {
      expect((await api.get(`/products/${id}/questions`)).body.current.key).toBe('ingredients');
      await api.send('POST', `/products/${id}/costs`, { name: 'Gaz', category: 'utilities', type: 'fixed', amount: 900_000, per: 'month' });
      for (const category of ['material', 'packaging', 'labor', 'logistics', 'tax', 'other']) await api.send('POST', `/products/${id}/costs/skip`, { category });
      const progress = (await api.get(`/products/${id}/questions`)).body;
      expect(progress).toMatchObject({ answered: 8, total: 8, current: null });
      expect((await api.get(`/products/${id}`)).body.stage).toBe('ready_for_market');
    });
  });

  describe('a template whose first question is optional', () => {
    it('opens with the question the first answer will be recorded under', async () => {
      const { body } = await api.send('POST', '/products', { name: 'Sigir', unit: 'bosh', monthlyVolume: 10 });
      expect(body.costTemplate).toBe('livestock');
      expect(body.firstMessage).toMatch(/yem-xashak/);
      expect(added(await api.chat(body.id, '12 ming'))).toEqual([expect.objectContaining({ name: 'Yem-xashak', amount: 12_000 })]);
    });
  });

  describe('choosing the template', () => {
    it('asks a model when the name fits both making and reselling', async () => {
      api.fake.onExtract('pick_cost_template', () => ({ id: 'clothing_trade' }));
      const { body } = await api.send('POST', '/products', { name: "Erkaklar ko'ylagi" });
      expect(body.costTemplate).toBe('clothing_trade');
    });

    it('leaves a product no template fits on the general checklist', async () => {
      const { body } = await api.send('POST', '/products', { name: 'Qandaydir buyum' });
      expect(body.costTemplate).toBeNull();
      const questions = (await api.get(`/products/${body.id}/questions`)).body;
      expect(questions.template).toBeNull();
      expect(questions.current.key).toBe('raw_materials');
    });

    it('lets the seller correct it, and rejects a template that does not exist', async () => {
      const { body } = await api.send('POST', '/products', { name: "Erkaklar ko'ylagi", businessType: 'trade' });
      expect(body.costTemplate).toBe('clothing_trade');
      const changed = await api.send('PATCH', `/products/${body.id}`, { costTemplate: 'sewing' });
      expect(changed.status).toBe(200);
      expect(changed.body.costTemplate).toBe('sewing');
      expect((await api.get(`/products/${body.id}/questions`)).body.current.key).toBe('fabric');
      expect((await api.send('PATCH', `/products/${body.id}`, { costTemplate: '' })).status).toBe(400);
      const wrong = await api.send('PATCH', `/products/${body.id}`, { costTemplate: 'spaceship' });
      expect(wrong.status).toBe(400);
      expect(wrong.body.error.code).toBe('VALIDATION_ERROR');
      expect((await api.send('PATCH', `/products/${body.id}`, { costTemplate: null })).body.costTemplate).toBeNull();
    });

    it('lists the templates in the language asked for', async () => {
      const { status, body } = await api.get('/cost-templates', { 'accept-language': 'ru' });
      expect(status).toBe(200);
      expect(body.templates.length).toBeGreaterThanOrEqual(20);
      expect(body.templates).toContainEqual({ id: 'bakery', name: 'Хлеб и кондитерские изделия', businessType: 'production' });
    });

    it('keeps the questions of another seller\'s product private', async () => {
      const { body } = await api.send('POST', '/products', { name: 'Tandir non' });
      const other = await api.newUser();
      expect((await api.get(`/products/${body.id}/questions`, { authorization: `Bearer ${other}` })).status).toBe(404);
    });
  });
});

describe('free conversation stays as it was', () => {
  let api: TestClient;
  beforeAll(async () => {
    api = await createClient();
  });
  afterAll(() => api.close());

  it('does not attach a template or change the first question', async () => {
    const { body } = await api.send('POST', '/products', { name: 'Tandir non', unit: 'dona', monthlyVolume: 100 });
    expect(body.costTemplate).toBeNull();
    expect(body.firstMessage).toMatch(/xomashyo/i);
  });
});

describe('guided conversation with questions built from the items the model named', () => {
  let api: TestClient;
  const item = (name: string, extra: Record<string, unknown> = {}) => ({ name, category: 'material', per: 'unit', ...extra });

  beforeAll(async () => {
    api = await createClient();
    const config = api.app.get<AppConfig>(APP_CONFIG);
    config.CHAT_MODE = 'guided';
    config.AI_QUESTION_LOCALES = ['uz', 'ru'];
    api.fake.onExtract('generate_cost_questions', () => ({ items: [item('Asalari oilasi'), item('Shakar siropi'), item('Shisha banka', { category: 'packaging' })] }));
  });
  afterAll(() => api.close());

  it('asks about the model\'s items and records answers under their names', async () => {
    const { body } = await api.send('POST', '/products', { name: "Tog' asali", unit: 'kg', monthlyVolume: 200 });
    expect(body.firstMessage).toBe("«Asalari oilasi»: bir birlik mahsulotga necha so'm ketadi?");
    expect((await api.get(`/products/${body.id}/questions`)).body).toMatchObject({ generatedByAi: true, current: { key: 'q1', name: 'Asalari oilasi' } });

    const events = await api.chat(body.id, '20 ming');
    expect(events.find((e) => e.event === 'cost_added')!.data.cost).toMatchObject({ name: 'Asalari oilasi', amount: 20_000, category: 'material' });
    expect(events.filter((e) => e.event === 'token').map((e) => e.data.text).join('')).toMatch(/«Shakar siropi»: bir birlik mahsulotga/);
    const call = api.fake.extractCalls.find((c) => c.task === 'generate_cost_questions')!;
    expect(call.prompt).toContain("Tog' asali");
  });

  it('goes back to the template\'s questions when the seller picks a template by hand', async () => {
    const { body } = await api.send('POST', '/products', { name: "Tog' asali" });
    await api.send('PATCH', `/products/${body.id}`, { costTemplate: 'bakery' });
    expect((await api.get(`/products/${body.id}/questions`)).body).toMatchObject({ generatedByAi: false, current: { key: 'flour' } });
  });

  it('uses the hand-written template in a language the model is not trusted to write', async () => {
    const { body } = await api.send('POST', '/products', { name: 'Асал', unit: 'кг', monthlyVolume: 200 }, { 'accept-language': 'uz-Cyrl' });
    expect((await api.get(`/products/${body.id}/questions`)).body.generatedByAi).toBe(false);
  });
});

describe('the list of my products', () => {
  let api: TestClient;
  beforeAll(async () => {
    api = await createClient();
  });
  afterAll(() => api.close());

  it('shows the seller their own products, newest first, and nobody else\'s', async () => {
    const first = (await api.send('POST', '/products', { name: 'Tandir non' })).body;
    const second = (await api.send('POST', '/products', { name: 'Sement M400' })).body;
    const { status, body } = await api.get('/products');
    expect(status).toBe(200);
    expect(body.products.map((p: { id: string }) => p.id)).toEqual([second.id, first.id]);
    expect(body.products[0]).toMatchObject({ name: 'Sement M400', stage: 'collecting_costs' });
    const other = await api.newUser();
    expect((await api.get('/products', { authorization: `Bearer ${other}` })).body.products).toEqual([]);
    expect((await api.get('/products', { authorization: '' })).status).toBe(401);
  });
});
