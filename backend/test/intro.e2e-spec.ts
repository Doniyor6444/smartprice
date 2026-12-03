import { APP_CONFIG, AppConfig } from '../src/common/config';
import { MonitoringService } from '../src/modules/monitoring/monitoring.service';
import { createClient, parseSse, SseEvent, TestClient } from './helpers';

const text = (events: SseEvent[]) => events.filter((e) => e.event === 'token').map((e) => e.data.text).join('');
const one = (events: SseEvent[], name: string) => events.find((e) => e.event === name)?.data;

describe('the opening conversation: the assistant gets to know the entrepreneur', () => {
  let api: TestClient;
  let me: Record<string, string>;

  const say = async (message: string, headers: Record<string, string> = me): Promise<SseEvent[]> => {
    const response = await fetch(`${api.baseUrl}/me/intro/chat`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ message }) });
    expect(response.status).toBe(200);
    return parseSse(await response.text());
  };
  /** The model reads each answer; here it "reads" what the test says it should. */
  const reads = (profile: Record<string, unknown>, volumeQuestion?: string) =>
    api.fake.onExtract('intro_profile', () => ({
      profile: { activity: null, role: null, mainProduct: null, monthlyVolume: null, salesChannel: null, region: null, ...profile },
      ...(volumeQuestion ? { questions: { activity: 'Чем вы занимаетесь?', mainProduct: 'Какой товар оцениваем?', role: 'Делаете сами или перепродаёте?', monthlyVolume: volumeQuestion, salesChannel: 'Где продаёте?' } } : {}),
    }));

  beforeAll(async () => {
    api = await createClient();
    api.app.get<AppConfig>(APP_CONFIG).CHAT_MODE = 'guided';
    await api.app.get(MonitoringService).seed({ until: '2026-12', months: 12 });
  });
  afterAll(() => api.close());
  beforeEach(async () => {
    api.fake.reset();
    me = { authorization: `Bearer ${await api.newUser()}` };
  });

  it('greets a new entrepreneur with one short question and says the introduction is still to do', async () => {
    expect((await api.get('/auth/me', me)).body.user.introRequired).toBe(true);
    const { status, body } = await api.get('/me/intro', me);
    expect(status).toBe(200);
    expect(body).toMatchObject({ completed: false, productId: null, profile: { activity: null, mainProduct: null }, question: { slot: 'activity', quickReplies: [] } });
    expect(body.messages).toHaveLength(1);
    expect(body.messages[0]).toMatchObject({ role: 'assistant' });
    expect(body.messages[0].content).toContain(body.question.text);
    // Opening the screen twice does not greet twice.
    expect((await api.get('/me/intro', me)).body.messages).toHaveLength(1);
  });

  it('asks only what it does not know yet, in a few short steps, then looks the product up and opens it', async () => {
    await api.get('/me/intro', me);

    reads({ activity: 'nonvoyxona', role: 'producer' });
    let events = await say('Nonvoyxonam bor, o\'zimiz pishiramiz');
    expect(one(events, 'profile')).toMatchObject({ activity: 'nonvoyxona', role: 'producer', mainProduct: null });
    expect(one(events, 'question')).toMatchObject({ slot: 'mainProduct' });
    expect(text(events)).toMatch(/mahsulot/);

    reads({ activity: 'nonvoyxona', role: 'producer', mainProduct: 'tandir non' });
    events = await say('Tandir non');
    // The role is known already, so the next question is about the volume, and about this very product.
    expect(one(events, 'question')).toMatchObject({ slot: 'monthlyVolume' });
    expect(text(events)).toContain('tandir non');

    reads({ activity: 'nonvoyxona', role: 'producer', mainProduct: 'tandir non', monthlyVolume: 12000 });
    events = await say('Kuniga 400 ta');
    expect(text(events)).toContain('12 000');
    expect(one(events, 'question')).toMatchObject({ slot: 'salesChannel' });
    expect(one(events, 'question').quickReplies.length).toBeGreaterThan(2);
    for (const message of (await api.get('/me/intro', me)).body.messages.filter((m: any) => m.role === 'assistant')) expect(message.content.length).toBeLessThan(200);

    reads({ activity: 'nonvoyxona', role: 'producer', mainProduct: 'tandir non', monthlyVolume: 12000, salesChannel: "o'z do'konim" });
    api.fake.onExtract('web_prices', () => ({ offers: [4000, 4500, 5000, 975000].map((price, i) => ({ title: 'Tandir non', shop: `Do'kon ${i}`, price, currency: 'UZS', url: `https://shop${i}.uz/non` })) }));
    events = await say("O'z do'konimda");
    const closing = text(events);
    // Who they are, what the market says (our monitoring and the web), and the first question about costs.
    for (const part of ['nonvoyxona', 'tandir non', '12 000', '4 340', '4 000', '5 000']) expect(closing).toContain(part);
    expect(closing).not.toContain('975 000'); // a tandoor oven found by the same search is not a bread price
    expect(events.some((e) => e.event === 'activity' && e.data.kind === 'web_search')).toBe(true);
    const product = one(events, 'product');
    expect(product).toMatchObject({ id: expect.any(String), name: 'Tandir non' });
    expect(events.at(-1)!.event).toBe('done');

    const created = (await api.get(`/products/${product.id}`, me)).body;
    expect(created).toMatchObject({ name: 'Tandir non', monthlyVolume: 12000, costTemplate: 'bakery' });
    const first = (await api.get(`/products/${product.id}/messages`, me)).body;
    expect(closing).toContain((first.messages ?? first)[0].content);

    const after = (await api.get('/me/intro', me)).body;
    expect(after).toMatchObject({ completed: true, productId: product.id, question: null, profile: { mainProduct: 'tandir non', monthlyVolume: 12000, salesChannel: "o'z do'konim" } });
    expect((await api.get('/auth/me', me)).body.user).toMatchObject({ introRequired: false, businessProfile: { activity: 'nonvoyxona' } });
    // Another message after the end does not create a second product.
    await say('rahmat');
    expect((await api.get('/products', me)).body.products ?? (await api.get('/products', me)).body).toHaveLength(1);
  });

  it('still works when no model answers: plain answers are read by rule and nothing is looked up', async () => {
    await api.get('/me/intro', me);
    expect(one(await say('Salom'), 'question')).toMatchObject({ slot: 'activity' });
    expect(one(await say('Tikuvchilik sexi'), 'question')).toMatchObject({ slot: 'mainProduct' });
    expect(one(await say('Maktab formasi'), 'question')).toMatchObject({ slot: 'role' });
    expect(one(await say("O'zim tayyorlayman"), 'question')).toMatchObject({ slot: 'monthlyVolume' });
    // An answer that says nothing is asked once more, then let go.
    expect(one(await say('bilmayman'), 'question')).toMatchObject({ slot: 'monthlyVolume' });
    expect(one(await say('aniq emas'), 'question')).toMatchObject({ slot: 'salesChannel' });
    const events = await say('Bozorda');
    expect(one(events, 'product')).toMatchObject({ name: 'Maktab formasi' });
    expect((await api.get('/me/intro', me)).body.profile).toMatchObject({ activity: 'Tikuvchilik sexi', role: 'producer', monthlyVolume: null, salesChannel: 'Bozorda' });
  });

  it('lets a model word the question in a language it writes well, and refuses a wording that is not one short question', async () => {
    const config = api.app.get<AppConfig>(APP_CONFIG);
    const before = config.AI_INTRO_WORDING_LOCALES;
    config.AI_INTRO_WORDING_LOCALES = ['ru'];
    try {
      const ru = { ...me, 'accept-language': 'ru' };
      await api.get('/me/intro', ru);
      reads({ activity: 'пекарня', mainProduct: 'лепёшка', role: 'producer' }, 'Сколько лепёшек продаёте за месяц?');
      expect(text(await say('У меня пекарня, пеку лепёшки', ru))).toContain('Сколько лепёшек продаёте за месяц?');
      reads({ activity: 'пекарня', mainProduct: 'лепёшка', role: 'producer' }, 'Расскажите всё о себе. И ещё: где вы живёте? Сколько вам лет?');
      const fallback = text(await say('не знаю', ru));
      expect(fallback).not.toContain('Сколько вам лет');
      expect(fallback).toContain('лепёшка');
      // In Uzbek the model's wording is never used: its Uzbek is not good enough to show.
      const uz = { authorization: `Bearer ${await api.newUser()}` };
      await api.get('/me/intro', uz);
      reads({ activity: 'nonvoyxona', mainProduct: 'non', role: 'producer' }, 'Siz nechta nonni sifatida sotadiganingizni aytaring?');
      expect(text(await say('Nonvoyxonam bor', uz))).not.toContain('sifatida');
    } finally {
      config.AI_INTRO_WORDING_LOCALES = before;
    }
  });

  it('keeps what it knows when the model later reads it differently, and hears a role or volume said in passing', async () => {
    await api.get('/me/intro', me);
    // The model misses both the role and the volume; the entrepreneur's own words still count.
    reads({ activity: 'telefon savdosi', mainProduct: 'Samsung A55' });
    let events = await say('Telefon sotaman, Samsung A55, optomdan olib sotaman, oyiga 30 ta');
    expect(one(events, 'profile')).toMatchObject({ role: 'reseller', monthlyVolume: 30 });
    expect(one(events, 'question')).toMatchObject({ slot: 'salesChannel' });
    // On the next turn the model calls the trader a "service" selling 999: neither sticks.
    expect(one(events, 'profile').salesChannel).toBeNull(); // buying wholesale is not where one sells
    reads({ activity: 'xizmat', mainProduct: 'telefon', role: 'service', monthlyVolume: 999, salesChannel: 'Malika bozori' });
    events = await say('Malika bozorida');
    expect(one(events, 'profile')).toMatchObject({ activity: 'telefon savdosi', mainProduct: 'Samsung A55', role: 'reseller', monthlyVolume: 30, salesChannel: 'Malika bozori' });
    const product = (await api.get(`/products/${one(events, 'product').id}`, me)).body;
    expect(product).toMatchObject({ name: 'Samsung A55', monthlyVolume: 30, businessType: 'trade' });
  });

  it('does not let a later remark overwrite what is known, nor a double tap open two products', async () => {
    await api.get('/me/intro', me);
    await say('Telefon sotaman, Samsung A55, optomdan olib sotaman, oyiga 30 ta');
    // Both requests of a double tap on the last answer are served; only one product results.
    const twice = await Promise.all([say("O'zimning do'konimda sotaman, haftada 2 kun"), say("O'zimning do'konimda sotaman, haftada 2 kun")]);
    expect(twice.flat().filter((e) => e.event === 'error')).toHaveLength(0);
    const products = (await api.get('/products', me)).body;
    expect(products.products ?? products).toHaveLength(1);
    expect((await api.get('/me/intro', me)).body).toMatchObject({ completed: true, profile: { role: 'reseller', monthlyVolume: 30 } });
  });

  it('greets once when the screen is opened twice at the same moment, and asks again after "I do not know"', async () => {
    const [first] = await Promise.all([api.get('/me/intro', me), api.get('/me/intro', me)]);
    expect(first.status).toBe(200);
    expect((await api.get('/me/intro', me)).body.messages).toHaveLength(1);
    expect(one(await say('Assalomu alaykum'), 'question')).toMatchObject({ slot: 'activity' });
    await say('Savdo');
    expect(one(await say('bilmayman'), 'question')).toMatchObject({ slot: 'mainProduct' });
    expect((await api.get('/me/intro', me)).body.profile.mainProduct).toBeNull();
  });

  it('shows the administrator the same "introduction needed" as the seller sees', async () => {
    const config = api.app.get<AppConfig>(APP_CONFIG);
    const login = await api.send('POST', '/admin/auth/login', { email: config.ADMIN_EMAIL, password: config.ADMIN_PASSWORD }, { authorization: '' });
    const admin = { authorization: `Bearer ${login.body.accessToken}` };
    const mine = (await api.get('/auth/me', me)).body.user;
    await api.send('POST', '/products', { name: 'Somsa' }, me);
    expect((await api.get('/auth/me', me)).body.user.introRequired).toBe(false);
    const row = (await api.get(`/admin/users?q=${encodeURIComponent(mine.email)}`, admin)).body.items.find((u: any) => u.id === mine.id);
    expect(row.introRequired).toBe(false);
  });

  it('can be started over, and is closed without a token', async () => {
    await api.get('/me/intro', me);
    await say('Tikuvchilik sexi');
    const restarted = await api.send('POST', '/me/intro/restart', {}, me);
    expect(restarted.status).toBe(201);
    expect(restarted.body).toMatchObject({ completed: false, profile: { activity: null }, question: { slot: 'activity' } });
    expect(restarted.body.messages).toHaveLength(1);
    expect((await api.get('/me/intro', { authorization: '' })).status).toBe(401);
    expect((await api.send('POST', '/me/intro/chat', { message: '' }, me)).status).toBe(400);
  });
});
