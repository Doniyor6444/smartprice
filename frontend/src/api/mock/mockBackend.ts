/**
 * DEMO TRANSPORT — used only when the backend is unreachable (or VITE_API_MODE=mock).
 *
 * It never invents market data: the chat replays the conversation recorded from the real API
 * (fixtures/chat-stream.txt), and the market/report screens show the recorded "Futbolka" report
 * (fixtures/report.json, 54 real listings). Only bookkeeping that the backend normally does for the
 * user's own inputs (cost list, per-unit cost) is simulated here so the panels respond to edits.
 */
import productCreatedFixture from '@fixtures/product-created.json';
import reportFixture from '@fixtures/report.json';
import chatStream from '@fixtures/chat-stream.txt?raw';
import { ApiFailure } from '../errors';
import { getApiLocale } from '../locale';
import type { TokenStore } from '../tokens';
import type * as T from '../types';

/** The greeting the recorded demo session started with (fixtures/session.json before sign-in replaced it). */
const DEMO_GREETING = 'Assalomu alaykum! Men SmartPrice AI man. Qaysi mahsulot narxini hisoblaymiz?';
const DEMO_EXAMPLES = ['Uy sharoitida tort', 'Erkaklar futbolkasi', 'Somsa'];

const DB_KEY = 'smp.demo.db';
const USER_KEY = 'smp.demo.user';

interface DemoProduct {
  product: T.Product;
  messages: T.ChatMessage[];
  costs: T.Cost[];
  skipped: T.CostCategory[];
  turn: number;
}
interface DemoDb {
  products: Record<string, DemoProduct>;
  jobs: Record<string, { productId: string; startedAt: number; type: 'market' | 'upload' }>;
}

const report = reportFixture as unknown as T.Report;

// ---------- recorded chat ----------
type Turn = T.ChatEvent[];
const TURNS: Turn[] = chatStream
  .split(/^### USER:.*$/m)
  .map((chunk) =>
    chunk
      .split(/\n\s*\n/)
      .map((block) => {
        const event = /^event: (.*)$/m.exec(block)?.[1];
        const data = /^data: (.*)$/m.exec(block)?.[1];
        return event && data ? ({ event, data: JSON.parse(data) } as T.ChatEvent) : null;
      })
      .filter((e): e is T.ChatEvent => e !== null),
  )
  .filter((turn) => turn.length > 0);

const MANDATORY: T.CostCategory[] = ['material', 'packaging', 'labor', 'logistics', 'rent', 'utilities', 'marketing', 'tax'];

const LABELS: Record<T.CostCategory, Record<'uz' | 'ru', string>> = {
  material: { uz: 'Xomashyo', ru: 'Сырьё' },
  packaging: { uz: 'Qadoq', ru: 'Упаковка' },
  labor: { uz: 'Mehnat', ru: 'Труд' },
  logistics: { uz: 'Logistika', ru: 'Логистика' },
  rent: { uz: 'Ijara', ru: 'Аренда' },
  utilities: { uz: 'Kommunal', ru: 'Коммунальные' },
  marketing: { uz: 'Reklama', ru: 'Реклама' },
  equipment: { uz: 'Jihozlar', ru: 'Оборудование' },
  tax: { uz: 'Soliq', ru: 'Налог' },
  commission: { uz: 'Komissiya', ru: 'Комиссия' },
  other: { uz: 'Boshqa', ru: 'Прочее' },
};

const DEMO_END: Record<'uz' | 'ru' | 'en', string> = {
  uz: "Bu demo rejim: yozib olingan namunaviy suhbat shu yerda tugadi. Endi **Bozorni tahlil qilish** tugmasini bosib, haqiqiy API dan yozib olingan namunaviy hisobotni ko'rishingiz mumkin. Jonli AI uchun backendni ulang.",
  ru: 'Это демо-режим: записанный пример диалога закончился. Нажмите **Анализ рынка**, чтобы увидеть пример отчёта, записанный с реального API. Для живого AI подключите backend.',
  en: 'This is demo mode: the recorded sample conversation ends here. Press **Analyze market** to see a sample report recorded from the real API. Connect the backend for the live AI.',
};

const JOB_STEPS: Record<'uz' | 'ru' | 'en', string[]> = {
  uz: ["Navbatda", "E'lonlar qidirilmoqda", "E'lonlardan narxlar ajratilmoqda", 'Narxlar saralanmoqda', 'Tayyor'],
  ru: ['В очереди', 'Поиск объявлений', 'Извлечение цен из объявлений', 'Сортировка цен', 'Готово'],
  en: ['Queued', 'Searching listings', 'Extracting prices from listings', 'Sorting prices', 'Done'],
};

const lang = (): 'uz' | 'ru' | 'en' => {
  const l = getApiLocale();
  return l === 'ru' ? 'ru' : l === 'en' ? 'en' : 'uz';
};
const labelLang = (): 'uz' | 'ru' => (getApiLocale() === 'ru' ? 'ru' : 'uz');

const wait = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(new DOMException('aborted', 'AbortError'));
    });
  });

const rid = (prefix: string) => `${prefix}_demo${Math.random().toString(36).slice(2, 11)}`;
const now = () => new Date().toISOString();

function load(): DemoDb {
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (raw) return JSON.parse(raw) as DemoDb;
  } catch {
    /* corrupted demo storage: start over */
  }
  return { products: {}, jobs: {} };
}
function save(db: DemoDb) {
  localStorage.setItem(DB_KEY, JSON.stringify(db));
}

function demoOnly(): never {
  throw new ApiFailure(503, { code: 'DEMO_UNAVAILABLE', message: "Bu bo'lim faqat jonli backend bilan ishlaydi" });
}

function notFound(code = 'PRODUCT_NOT_FOUND', message = 'Not found'): never {
  throw new ApiFailure(404, { code, message });
}

function getEntry(db: DemoDb, id: string): DemoProduct {
  return db.products[id] ?? notFound();
}

function findCost(db: DemoDb, costId: string): { entry: DemoProduct; cost: T.Cost } {
  for (const entry of Object.values(db.products)) {
    const cost = entry.costs.find((c) => c.id === costId);
    if (cost) return { entry, cost };
  }
  return notFound('COST_NOT_FOUND');
}

function costList(entry: DemoProduct): T.CostList {
  const present = new Set(entry.costs.map((c) => c.category));
  return {
    confirmed: entry.costs.filter((c) => c.status === 'confirmed'),
    suggested: entry.costs.filter((c) => c.status === 'suggested'),
    missingCategories: MANDATORY.filter((c) => !present.has(c) && !entry.skipped.includes(c)),
  };
}

/** Mirrors the backend formula for the user's own inputs: unit, batch / size, month / volume. */
function calculate(entry: DemoProduct): T.Calculation {
  const { product } = entry;
  const volume = product.monthlyVolume;
  const perCategory = new Map<T.CostCategory, number>();
  let variable = 0;
  let fixedPerMonth = 0;
  for (const cost of entry.costs.filter((c) => c.status === 'confirmed')) {
    let perUnit = 0;
    if (cost.per === 'unit') perUnit = cost.amount;
    else if (cost.per === 'batch') perUnit = cost.batchSize ? cost.amount / cost.batchSize : 0;
    else {
      fixedPerMonth += cost.amount;
      perUnit = volume ? cost.amount / volume : 0;
    }
    if (cost.per !== 'month') variable += perUnit;
    perCategory.set(cost.category, (perCategory.get(cost.category) ?? 0) + perUnit);
  }
  const fixedPerUnit = volume ? fixedPerMonth / volume : 0;
  const unitCost = Math.round(variable + fixedPerUnit);
  const breakdown = [...perCategory.entries()]
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([category, amount]) => ({
      category,
      amountPerUnit: Math.round(amount),
      percent: unitCost ? Math.round((amount / unitCost) * 1000) / 10 : 0,
      label: LABELS[category][labelLang()],
    }));
  const warnings: T.Warning[] = [];
  const has = (c: T.CostCategory) => entry.costs.some((x) => x.category === c && x.status === 'confirmed');
  const msg = (uz: string, ru: string) => (labelLang() === 'ru' ? ru : uz);
  if (!entry.costs.some((c) => c.status === 'confirmed'))
    warnings.push({ code: 'NO_COSTS', message: msg('Hali xarajat kiritilmagan', 'Расходы ещё не введены') });
  else {
    if (!has('labor') && !entry.skipped.includes('labor'))
      warnings.push({ code: 'NO_LABOR_COST', message: msg("O'z mehnatingiz narxi kiritilmagan", 'Не указана стоимость вашего труда') });
    if (!has('logistics') && !entry.skipped.includes('logistics'))
      warnings.push({ code: 'NO_LOGISTICS_COST', message: msg('Logistika (yetkazib berish) xarajati kiritilmagan', 'Не указаны расходы на логистику') });
  }
  if (!volume)
    warnings.push({
      code: 'NO_MONTHLY_VOLUME',
      message: msg('Oylik hajm kiritilmagan, doimiy xarajatlar donaga bo\'linmadi', 'Не указан месячный объём, постоянные расходы не распределены'),
    });
  return {
    unitCost,
    variablePerUnit: Math.round(variable),
    fixedPerUnit: Math.round(fixedPerUnit),
    fixedPerMonth,
    monthlyVolume: volume,
    breakdown,
    rates: product.rates,
    warnings,
  };
}

function updateStage(entry: DemoProduct) {
  if (entry.product.stage === 'collecting_costs' || entry.product.stage === 'ready_for_market') {
    const list = costList(entry);
    const ready = list.confirmed.length > 0 && list.suggested.length === 0 && entry.turn >= TURNS.length;
    entry.product.stage = ready ? 'ready_for_market' : 'collecting_costs';
  }
}

// ---------- demo account (no Google in demo mode: any sign-in opens the same local account) ----------
function demoUser(): T.User {
  try {
    const raw = localStorage.getItem(USER_KEY);
    if (raw) return JSON.parse(raw) as T.User;
  } catch {
    /* corrupted: new account */
  }
  return {
    id: 'usr_demo',
    email: 'demo@smartprice.uz',
    name: 'Demo foydalanuvchi',
    avatarUrl: null,
    role: 'user',
    accountType: null,
    onboardingRequired: true,
    organization: null,
  };
}
const saveUser = (user: T.User) => localStorage.setItem(USER_KEY, JSON.stringify(user));

/** STIR 200000001…200000025 are in the (mock) dominant-entity registry, as on the test server. */
const inRegistry = (stir: string) => /^2000000(0[1-9]|1\d|2[0-5])$/.test(stir);

export function createMockBackend(tokens: TokenStore): T.Backend {
  const signIn = async (email?: string): Promise<T.AuthResult> => {
    await wait(500);
    const user = demoUser();
    if (email) user.email = email;
    saveUser(user);
    const result = { accessToken: 'demo-access', refreshToken: 'demo-refresh', expiresIn: 900, user };
    tokens.save(result);
    return result;
  };
  const requireUser = () => {
    if (!tokens.get()) throw new ApiFailure(401, { code: 'AUTH_REQUIRED', message: 'Tizimga kirish kerak' });
    return demoUser();
  };

  return {
    signInWithGoogle: () => signIn(),
    devLogin: (email) => signIn(email),
    async getMe() {
      await wait(150);
      return { user: requireUser(), greeting: DEMO_GREETING, examples: DEMO_EXAMPLES };
    },
    async onboard(input) {
      await wait(400);
      const user = requireUser();
      if (!user.onboardingRequired) throw new ApiFailure(409, { code: 'ALREADY_ONBOARDED', message: 'Hisob turi allaqachon tanlangan' });
      if (input.accountType === 'legal_entity') {
        const stir = input.organization.stir.replace(/[\s-]/g, '');
        if (!/^\d{9}$/.test(stir)) throw new ApiFailure(400, { code: 'STIR_INVALID', message: "STIR 9 ta raqamdan iborat bo'lishi kerak" });
        const match = inRegistry(stir);
        user.organization = {
          id: 'org_demo',
          name: input.organization.name,
          stir,
          region: input.organization.region ?? null,
          activity: input.organization.activity ?? null,
          monopolyStatus: match ? 'pending' : 'none',
          isMonopolist: false,
          registryMatch: match ? { name: input.organization.name, market: '—' } : null,
        };
      }
      user.accountType = input.accountType;
      user.onboardingRequired = false;
      saveUser(user);
      return { user };
    },
    async updateOrganization(patch) {
      const user = requireUser();
      if (!user.organization) notFound('ORGANIZATION_NOT_FOUND');
      user.organization = { ...user.organization, ...patch };
      saveUser(user);
      return user.organization;
    },
    async logout() {
      tokens.clear();
    },

    async listProducts() {
      await wait(120);
      requireUser();
      return { products: Object.values(load().products).map((e) => ({ ...e.product, updatedAt: e.messages.at(-1)?.createdAt })).reverse() };
    },
    async getCostTemplates() {
      return { templates: [] };
    },
    async getQuestions(id) {
      const list = costList(getEntry(load(), id));
      const total = MANDATORY.length;
      const next = list.missingCategories[0];
      return {
        template: null,
        generatedByAi: false,
        answered: total - list.missingCategories.length,
        total,
        current: next ? { key: next, name: LABELS[next][labelLang()], question: LABELS[next][labelLang()], hint: null } : null,
      };
    },
    // The demo has no opening conversation: it starts from the product name as before.
    async getIntro() {
      return { completed: true, profile: { activity: null, role: null, mainProduct: null, monthlyVolume: null, salesChannel: null, region: null }, productId: null, question: null, messages: [] };
    },
    async restartIntro() {
      return this.getIntro();
    },
    async sendIntro() {
      return demoOnly();
    },
    // Monitoring is not part of the recorded fixtures: the demo never invents prices.
    async getMonitoringCategories() {
      return demoOnly();
    },
    async getMonitoringProducts() {
      return demoOnly();
    },
    async getMonitoringProduct() {
      return demoOnly();
    },
    async getComparison() {
      return demoOnly();
    },
    async checkComparison() {
      return demoOnly();
    },
    async setBenchmark() {
      return demoOnly();
    },
    async resetBenchmark() {
      return demoOnly();
    },

    async createProduct(name) {
      await wait(400);
      if (name.trim().length < 2)
        throw new ApiFailure(400, { code: 'VALIDATION_ERROR', message: 'Name is too short' });
      const db = load();
      const { firstMessage, ...base } = productCreatedFixture as T.Product & { firstMessage: string };
      const product: T.Product = { ...base, id: rid('prd'), name: name.trim(), businessType: null };
      db.products[product.id] = {
        product,
        messages: [{ id: rid('msg'), role: 'assistant', content: firstMessage, createdAt: now() }],
        costs: [],
        skipped: [],
        turn: 0,
      };
      save(db);
      return { ...product, firstMessage };
    },
    async getProduct(id) {
      await wait(80);
      return getEntry(load(), id).product;
    },
    async updateProduct(id, patch) {
      const db = load();
      const entry = getEntry(db, id);
      const { rates, ...rest } = patch;
      entry.product = { ...entry.product, ...rest, rates: { ...entry.product.rates, ...rates } };
      save(db);
      return entry.product;
    },
    async getMessages(id) {
      await wait(80);
      return { messages: getEntry(load(), id).messages };
    },
    async getCosts(id) {
      return costList(getEntry(load(), id));
    },
    async addCost(id, input) {
      const db = load();
      const entry = getEntry(db, id);
      const cost: T.Cost = {
        id: rid('cst'),
        name: input.name,
        category: input.category,
        type: input.type,
        amount: input.amount,
        per: input.per,
        batchSize: input.batchSize ?? null,
        source: 'user',
        status: 'confirmed',
        hint: null,
      };
      entry.costs.push(cost);
      updateStage(entry);
      save(db);
      return cost;
    },
    async confirmCosts(id, items) {
      const db = load();
      const entry = getEntry(db, id);
      for (const item of items) {
        const cost = entry.costs.find((c) => c.id === item.id) ?? notFound('COST_NOT_FOUND');
        if (item.accepted) {
          cost.status = 'confirmed';
          if (item.amount !== undefined) cost.amount = item.amount;
        } else entry.costs = entry.costs.filter((c) => c.id !== cost.id);
      }
      updateStage(entry);
      save(db);
      return costList(entry);
    },
    async skipCategory(id, category) {
      const db = load();
      const entry = getEntry(db, id);
      if (!entry.skipped.includes(category)) entry.skipped.push(category);
      save(db);
      return costList(entry);
    },
    async updateCost(costId, patch) {
      const db = load();
      const { cost } = findCost(db, costId);
      Object.assign(cost, patch);
      save(db);
      return cost;
    },
    async deleteCost(costId) {
      const db = load();
      const { entry } = findCost(db, costId);
      entry.costs = entry.costs.filter((c) => c.id !== costId);
      updateStage(entry);
      save(db);
    },
    async getCalculation(id) {
      return calculate(getEntry(load(), id));
    },

    async analyzeMarket(id) {
      await wait(300);
      const db = load();
      const entry = getEntry(db, id);
      if (!entry.costs.some((c) => c.status === 'confirmed'))
        throw new ApiFailure(409, {
          code: 'MARKET_NOT_READY',
          message: lang() === 'ru' ? 'Сначала добавьте хотя бы один расход' : lang() === 'en' ? 'Add at least one cost first' : "Avval kamida bitta xarajat kiriting",
        });
      const jobId = rid('job');
      db.jobs[jobId] = { productId: id, startedAt: Date.now(), type: 'market' };
      entry.product.stage = 'analyzing_market';
      save(db);
      return { jobId, status: 'queued' };
    },
    async getJob(jobId) {
      await wait(60);
      const db = load();
      const job = db.jobs[jobId] ?? notFound('JOB_NOT_FOUND');
      const steps = JOB_STEPS[lang()];
      if (job.type === 'upload') {
        return {
          id: jobId,
          type: 'upload',
          status: 'failed',
          progress: 100,
          step: steps[4],
          found: 0,
          error:
            lang() === 'ru'
              ? 'Демо-режим: чтение файлов работает только с backend'
              : lang() === 'en'
                ? 'Demo mode: reading files needs the live backend'
                : "Demo rejim: fayl o'qish faqat backend bilan ishlaydi",
        };
      }
      const elapsed = Date.now() - job.startedAt;
      const progress = Math.min(100, Math.round((elapsed / 6000) * 100));
      const done = progress >= 100;
      if (done) {
        const entry = db.products[job.productId];
        if (entry && entry.product.stage === 'analyzing_market') {
          entry.product.stage = 'done';
          save(db);
        }
      }
      return {
        id: jobId,
        type: 'market',
        status: done ? 'done' : progress < 8 ? 'queued' : 'running',
        progress,
        step: steps[Math.min(4, Math.floor(progress / 25))],
        found: Math.round((report.market.stats?.count ?? 0) * (progress / 100)),
      };
    },
    async getMarket() {
      return report.market;
    },
    async getReport(id) {
      await wait(250);
      getEntry(load(), id);
      return report; // recorded sample report, shown with a demo banner
    },
    async priceCheck(_id, price) {
      // Same arithmetic the backend applies, on the recorded report's numbers.
      const calc = report.calculation;
      const profitPerUnit = price - calc.unitCost;
      const shops = report.market.shops.filter((s) => !s.isYou);
      const cheaper = shops.filter((s) => s.price > price).length;
      const stats = report.market.stats;
      const position: T.Position | null = !stats
        ? null
        : price < stats.min
          ? 'below_min'
          : price > stats.max
            ? 'above_max'
            : price < stats.median * 0.95
              ? 'below_average'
              : price > stats.median * 1.05
                ? 'above_average'
                : 'average';
      const contribution = price - calc.variablePerUnit;
      return {
        price,
        marginPercent: Math.round((profitPerUnit / price) * 1000) / 10,
        profitPerUnit,
        profitPerMonth: calc.monthlyVolume ? profitPerUnit * calc.monthlyVolume : null,
        breakEvenVolume: contribution > 0 ? Math.ceil(calc.fixedPerMonth / contribution) : null,
        isLoss: profitPerUnit < 0,
        position,
        cheaperThanPercent: shops.length ? Math.round((cheaper / shops.length) * 100) : null,
        rank: shops.filter((s) => s.price <= price).length + 1,
      };
    },
    async upload(id) {
      const db = load();
      getEntry(db, id);
      const jobId = rid('job');
      db.jobs[jobId] = { productId: id, startedAt: Date.now(), type: 'upload' };
      save(db);
      return { jobId, status: 'queued' };
    },

    async sendChat(productId, body, onEvent, signal) {
      const db = load();
      const entry = getEntry(db, productId);
      if ('message' in body) entry.messages.push({ id: rid('msg'), role: 'user', content: body.message, createdAt: now() });
      save(db);
      await wait(900, signal);

      const turn = TURNS[entry.turn];
      const events: T.ChatEvent[] = turn
        ? turn.map((e) => {
            if (e.event === 'cost_added') return { event: 'cost_added', data: { cost: { ...e.data.cost, id: rid('cst') } } };
            if (e.event === 'product_updated')
              return { event: 'product_updated', data: { product: { ...e.data.product, id: productId, name: entry.product.name } } };
            return e;
          })
        : [
            { event: 'token', data: { text: DEMO_END[lang()] } },
            { event: 'done', data: { messageId: rid('msg') } },
          ];
      entry.turn += 1;

      let text = '';
      let messageId = rid('msg');
      for (const event of events) {
        if (signal?.aborted) throw new DOMException('aborted', 'AbortError');
        if (event.event === 'token') {
          // Stream word by word so the UI behaves like the real SSE stream.
          const words = event.data.text.split(/(\s+)/);
          for (let i = 0; i < words.length; i += 4) {
            const chunk = words.slice(i, i + 4).join('');
            text += chunk;
            onEvent({ event: 'token', data: { text: chunk } });
            await wait(35, signal);
          }
          continue;
        }
        if (event.event === 'cost_added') entry.costs.push(event.data.cost);
        if (event.event === 'product_updated') entry.product = { ...event.data.product, stage: entry.product.stage };
        if (event.event === 'done') {
          messageId = event.data.messageId;
          entry.messages.push({ id: messageId, role: 'assistant', content: text, createdAt: now() });
          const before = entry.product.stage;
          updateStage(entry);
          save(db);
          if (before !== entry.product.stage) onEvent({ event: 'stage', data: { stage: entry.product.stage } });
        }
        onEvent(event);
      }
    },
  };
}
