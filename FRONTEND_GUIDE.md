# SmartPrice AI — frontend qo'llanmasi

> **Diqqat (2026-12-03):** bu qo'llanmadagi sessiya kodi (`POST /sessions`, `X-Session-Id`, `ensureSession`) eskirgan. Endi foydalanuvchi Google orqali kiradi va so'rovlar `Authorization: Bearer` bilan ketadi. To'g'ri oqim va tayyor `fetch` o'rami: `FRONTEND_API.md`, "1. Kirish va ro'yxatdan o'tish". Admin panel: `ADMIN_API.md`. Qolgan bo'limlar (chat, xarajatlar, hisobot) o'zgarmagan.

Frontendni boshidan oxirigacha qurish uchun: ekranlar, komponentlar, holat (state), tayyor API mijozi va har bir ekranda qaysi so'rov qachon yuboriladi.

| Hujjat | Nima uchun |
|---|---|
| `docs/VISUAL_GUIDE.md` | Ekranlar qanday ko'rinishi (chizmalar, real misollar) |
| **`FRONTEND_GUIDE.md`** (shu fayl) | Qanday qurish kerak |
| `FRONTEND_API.md` | Har bir endpointning to'liq input/outputi (shartnoma) |
| `fixtures/` | Real API javoblari, backend siz ishlash uchun |
| `http://localhost:4000/docs` | Swagger (jonli) |

Backend framework tanlamaydi: React, Vue, Svelte — farqi yo'q. Pastdagi kod oddiy TypeScript.

---

## 1. Boshlash

```
API manzili:   http://localhost:4000/api/v1
Tekshirish:    GET /health  →  { "status": "ok", "database": true, "redis": true, "ai": true }
```

`.env` (frontendda):

```
VITE_API_URL=http://localhost:4000/api/v1
```

Backend ishlamayotgan bo'lsa `fixtures/` dagi javoblar bilan ishlang (12-bo'lim).

### Har so'rovda yuboriladigan sarlavhalar

| Sarlavha | Qiymat |
|---|---|
| `X-Session-Id` | `POST /sessions` dan olingan `sessionId` (bu so'rovning o'zidan tashqari hammasida) |
| `Accept-Language` | `uz` (standart), `uz-Cyrl` yoki `ru` |
| `Content-Type` | `application/json` (fayl yuklashda qo'ymang) |

---

## 2. Ekranlar va marshrutlar

| Marshrut | Ekran | Qachon ochiladi |
|---|---|---|
| `/` | Kirish: salomlashuv, input, tezkor tugmalar | Boshlanishda |
| `/p/:productId` | Suhbat + xarajatlar paneli | Mahsulot yaratilgach; `stage` = `collecting_costs` yoki `ready_for_market` |
| `/p/:productId/market` | Kutish (progress bar) | `stage` = `analyzing_market` |
| `/p/:productId/report` | Natija | `stage` = `done` |

`productId` ni URL da saqlang: sahifa yangilanganda hammasi shu id orqali tiklanadi (9-bo'lim).

```
        POST /sessions            POST /products              stage: ready_for_market
  ┌────────┐         ┌──────────┐          ┌───────────────┐   tugma yoki chatda "ha"   ┌─────────┐       ┌─────────┐
  │ Kirish │────────▶│ Mahsulot │─────────▶│ Suhbat +      │───────────────────────────▶│ Kutish  │──────▶│ Natija  │
  └────────┘         │ nomi     │          │ xarajatlar    │                            └─────────┘ done  └─────────┘
                     └──────────┘          └───────────────┘◀──────────────────────────────────────────────────┘
                                                              "Xarajatlarni tuzatish" (ixtiyoriy)
```

---

## 3. Turlar (TypeScript)

Bularni `src/api/types.ts` ga ko'chiring. Maydonlar `FRONTEND_API.md` bilan bir xil.

```ts
export type Locale = 'uz' | 'uz-Cyrl' | 'ru';
export type Stage = 'collecting_costs' | 'ready_for_market' | 'analyzing_market' | 'done';
export type BusinessType = 'production' | 'trade' | 'service' | 'contract';
export type CostCategory =
  | 'material' | 'packaging' | 'labor' | 'logistics' | 'rent' | 'utilities'
  | 'marketing' | 'equipment' | 'tax' | 'commission' | 'other';

export interface Session { sessionId: string; greeting: string; examples: string[] }

export interface Rates { taxPercent: number; commissionPercent: number; defectPercent: number }

export interface Product {
  id: string;
  name: string;
  category: string | null;
  businessType: BusinessType | null;
  unit: string | null;
  monthlyVolume: number | null;
  region: string | null;
  stage: Stage;
  rates: Rates;
}

export interface Cost {
  id: string;
  name: string;
  category: CostCategory;
  type: 'variable' | 'fixed';          // fixed faqat per: 'month' bilan
  amount: number;                      // so'm, butun son
  per: 'unit' | 'batch' | 'month';     // batch bo'lsa batchSize majburiy
  batchSize: number | null;
  source: 'user' | 'ai' | 'file';
  status: 'suggested' | 'confirmed';   // suggested hisobga kirmaydi
  hint: string | null;                 // taklif sababi, checkbox ostida ko'rsatiladi
}

export interface CostList { confirmed: Cost[]; suggested: Cost[]; missingCategories: CostCategory[] }

export interface Warning { code: string; message: string }

export interface Calculation {
  unitCost: number;
  variablePerUnit: number;
  fixedPerUnit: number;
  fixedPerMonth: number;
  monthlyVolume: number | null;
  breakdown: { category: CostCategory; amountPerUnit: number; percent: number; label: string }[];
  rates: Rates;
  warnings: Warning[];   // NO_COSTS, NO_LABOR_COST, NO_LOGISTICS_COST, NO_MONTHLY_VOLUME
}

export interface ChatMessage { id: string; role: 'user' | 'assistant'; content: string; createdAt: string }

export interface Job {
  id: string;
  type: 'market' | 'upload';
  status: 'queued' | 'running' | 'done' | 'failed';
  progress: number;        // 0-100
  step: string;            // foydalanuvchiga ko'rsatiladigan matn
  found: number;
  error?: string;          // faqat failed holatida
}

export type Position = 'below_min' | 'below_average' | 'average' | 'above_average' | 'above_max';

export interface Shop {
  rank: number;
  name: string;
  price: number;
  isYou: boolean;          // true bo'lsa pastdagi maydonlar yo'q
  title?: string | null;
  unit?: string | null;
  source?: 'telegram' | 'site';
  sourceName?: string;     // "@kanal" yoki "OLX"
  url?: string;
  collectedAt?: string;
}

export interface Market {
  status: 'not_started' | 'collecting' | 'ready' | 'insufficient';
  stats: { min: number; median: number; average: number; max: number; count: number } | null;
  shops: Shop[];
  collectedFrom: string | null;
  collectedTo: string | null;
}

export interface PriceOutcome {
  price: number;
  marginPercent: number;
  profitPerUnit: number;
  profitPerMonth: number | null;     // oylik hajm noma'lum bo'lsa null
  breakEvenVolume: number | null;    // bu narxda qoplab bo'lmasa null
  cheaperThanPercent: number | null; // bozor yo'q bo'lsa null
}

export interface Recommendation extends PriceOutcome { position: Position | null; summary: string }
export interface Scenario extends PriceOutcome { label: string; isLoss: boolean }
export interface PriceCheck extends PriceOutcome { isLoss: boolean; position: Position | null; rank: number | null }

export interface Report {
  product: Product;
  calculation: Calculation;
  market: Market;
  recommendation: Recommendation | null;   // xarajat kiritilmagan bo'lsa null
  scenarios: Scenario[];                   // 0 yoki 2-4 ta
  warnings: Warning[];                     // MARKET_INSUFFICIENT, COST_ABOVE_MARKET
}

export interface ApiError { code: string; message: string; details?: { field: string; message: string }[] }

/** POST /products/:id/chat oqimidagi hodisalar. */
export type ChatEvent =
  | { event: 'token'; data: { text: string } }
  | { event: 'cost_added'; data: { cost: Cost } }
  | { event: 'suggestions'; data: { items: Cost[] } }
  | { event: 'product_updated'; data: { product: Product } }
  | { event: 'stage'; data: { stage: Stage } }
  | { event: 'market_started'; data: { jobId: string } }
  | { event: 'done'; data: { messageId: string } }
  | { event: 'error'; data: { code: string; message: string } };
```

---

## 4. API mijozi (tayyor kod)

`src/api/client.ts`:

```ts
import type * as T from './types';

const API = import.meta.env.VITE_API_URL ?? 'http://localhost:4000/api/v1';
const SESSION_KEY = 'smp.session';
const LOCALE_KEY = 'smp.locale';

export const getLocale = (): T.Locale => (localStorage.getItem(LOCALE_KEY) as T.Locale) ?? 'uz';
export const setLocale = (locale: T.Locale) => localStorage.setItem(LOCALE_KEY, locale);

export class ApiFailure extends Error {
  constructor(readonly status: number, readonly error: T.ApiError) {
    super(error.message);
  }
}

/** Sessiya bir marta ochiladi va localStorage da saqlanadi. Har sahifa yuklanishida yangisini ochmang (IP limiti bor). */
export async function ensureSession(): Promise<T.Session> {
  const saved = localStorage.getItem(SESSION_KEY);
  if (saved) return JSON.parse(saved) as T.Session;
  const response = await fetch(`${API}/sessions`, { method: 'POST', headers: { 'Accept-Language': getLocale() } });
  if (!response.ok) throw new ApiFailure(response.status, (await response.json()).error);
  const session = (await response.json()) as T.Session;
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  return session;
}

async function headers(json = true): Promise<Record<string, string>> {
  const { sessionId } = await ensureSession();
  return { 'X-Session-Id': sessionId, 'Accept-Language': getLocale(), ...(json ? { 'Content-Type': 'application/json' } : {}) };
}

/** JSON so'rov. Sessiya eskirgan bo'lsa (401) yangisini ochib, bir marta qayta urinadi. */
async function request<R>(method: string, path: string, body?: unknown, retried = false): Promise<R> {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: await headers(body !== undefined),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (response.status === 401 && !retried) {
    localStorage.removeItem(SESSION_KEY);
    return request<R>(method, path, body, true);
  }
  if (response.status === 204) return undefined as R;
  const payload = await response.json();
  if (!response.ok) throw new ApiFailure(response.status, payload.error);
  return payload as R;
}

export const api = {
  createProduct: (name: string) => request<T.Product & { firstMessage: string }>('POST', '/products', { name }),
  getProduct: (id: string) => request<T.Product>('GET', `/products/${id}`),
  updateProduct: (id: string, patch: Partial<Pick<T.Product, 'unit' | 'monthlyVolume' | 'region' | 'businessType'>> & { rates?: Partial<T.Rates> }) =>
    request<T.Product>('PATCH', `/products/${id}`, patch),

  getMessages: (id: string) => request<{ messages: T.ChatMessage[] }>('GET', `/products/${id}/messages`),

  getCosts: (id: string) => request<T.CostList>('GET', `/products/${id}/costs`),
  addCost: (id: string, cost: Pick<T.Cost, 'name' | 'category' | 'type' | 'amount' | 'per'> & { batchSize?: number }) =>
    request<T.Cost>('POST', `/products/${id}/costs`, cost),
  confirmCosts: (id: string, items: { id: string; accepted: boolean; amount?: number }[]) =>
    request<T.CostList>('POST', `/products/${id}/costs/confirm`, { items }),
  skipCategory: (id: string, category: T.CostCategory) => request<T.CostList>('POST', `/products/${id}/costs/skip`, { category }),
  updateCost: (costId: string, patch: Partial<Pick<T.Cost, 'name' | 'category' | 'type' | 'amount' | 'per' | 'batchSize'>>) =>
    request<T.Cost>('PATCH', `/costs/${costId}`, patch),
  deleteCost: (costId: string) => request<void>('DELETE', `/costs/${costId}`),

  getCalculation: (id: string) => request<T.Calculation>('GET', `/products/${id}/calculation`),

  analyzeMarket: (id: string) => request<{ jobId: string; status: 'queued' | 'done' }>('POST', `/products/${id}/market/analyze`),
  getJob: (jobId: string) => request<T.Job>('GET', `/jobs/${jobId}`),
  getMarket: (id: string) => request<T.Market>('GET', `/products/${id}/market`),

  getReport: (id: string) => request<T.Report>('GET', `/products/${id}/report`),
  priceCheck: (id: string, price: number) => request<T.PriceCheck>('POST', `/products/${id}/price-check`, { price }),

  async upload(id: string, file: File): Promise<{ jobId: string; status: string }> {
    const form = new FormData();
    form.append('file', file);
    // Content-Type qo'yilmaydi: brauzer boundary bilan o'zi belgilaydi.
    const response = await fetch(`${API}/products/${id}/upload`, { method: 'POST', headers: await headers(false), body: form });
    const payload = await response.json();
    if (!response.ok) throw new ApiFailure(response.status, payload.error);
    return payload;
  },
};

/**
 * Suhbat oqimi. EventSource POST ni va sarlavhalarni qo'llamaydi, shuning uchun fetch.
 * `signal` bilan to'xtatish mumkin (foydalanuvchi sahifadan chiqsa).
 */
export async function sendChat(productId: string, message: string, onEvent: (e: T.ChatEvent) => void, signal?: AbortSignal): Promise<void> {
  const response = await fetch(`${API}/products/${productId}/chat`, {
    method: 'POST',
    headers: await headers(),
    body: JSON.stringify({ message }),
    signal,
  });
  if (!response.ok || !response.body) throw new ApiFailure(response.status, (await response.json()).error);

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const blocks = buffer.split('\n\n');
    buffer = blocks.pop() ?? '';
    for (const block of blocks) {
      const event = /^event: (.*)$/m.exec(block)?.[1];
      const data = /^data: (.*)$/m.exec(block)?.[1];
      if (event && data) onEvent({ event, data: JSON.parse(data) } as T.ChatEvent);
    }
  }
}

/** Fon vazifasini tugaguncha kuzatadi (har 1,2 soniyada). `done` yoki `failed` holatidagi vazifani qaytaradi. */
export async function watchJob(jobId: string, onProgress: (job: T.Job) => void, signal?: AbortSignal): Promise<T.Job> {
  for (;;) {
    const job = await api.getJob(jobId);
    onProgress(job);
    if (job.status === 'done' || job.status === 'failed') return job;
    await new Promise((resolve) => setTimeout(resolve, 1200));
    if (signal?.aborted) throw new DOMException('aborted', 'AbortError');
  }
}
```

So'rab turish o'rniga `GET /jobs/:jobId/stream` (SSE: `progress`, oxirida `done` yoki `failed`) ham bor. U ham `X-Session-Id` talab qiladi, shuning uchun `EventSource` emas, `sendChat` dagi kabi `fetch` bilan o'qiladi. So'rab turish soddaroq va yetarli.

---

## 5. Holat (state)

Bitta mahsulot uchun saqlanadigan holat:

```ts
interface ProductState {
  product: Product;
  messages: UiMessage[];          // suhbat
  streaming: boolean;             // AI javob yozyapti: input yopiq
  costs: CostList;                // confirmed, suggested, missingCategories
  calculation: Calculation | null;
  job: Job | null;                // bozor yoki fayl vazifasi
  report: Report | null;
}

interface UiMessage {
  id: string;                     // vaqtinchalik id, `done` kelganda messageId bilan almashtiriladi
  role: 'user' | 'assistant';
  content: string;
  suggestions?: Cost[];           // shu xabarga biriktirilgan checkbox kartasi
  failed?: boolean;               // `error` kelgan: "Qayta yuborish" tugmasi
}
```

Qoidalar:

- **Tannarxni frontendda hisoblamang.** Har doim `GET /calculation` dan oling. Formulalar backendda (partiya, oylik hajm, brak, soliq), frontendda takrorlansa raqamlar farq qiladi.
- **Xarajatlar o'zgarganda** (`cost_added`, tasdiqlash, qo'lda qo'shish, tahrirlash, o'chirish) `GET /costs` va `GET /calculation` ni qayta oling. Ikkalasi tez (o'nlab millisekund).
- **`stage` backendniki.** Uni `product_updated` va `stage` hodisalaridan yoki `GET /products/:id` dan oling, o'zingiz o'zgartirmang.

---

## 6. Ekranlar bo'yicha: qachon qaysi so'rov

### 6.1 Kirish (`/`)

| Hodisa | Amal |
|---|---|
| Sahifa ochildi | `ensureSession()` → `greeting` va `examples` ni ko'rsatish |
| Nom yozildi yoki tezkor tugma bosildi | `api.createProduct(name)` → `/p/:id` ga o'tish, `firstMessage` ni birinchi assistent xabari qilib qo'yish |
| Til o'zgartirildi | `setLocale()`. Sessiya tilga bog'liq emas: keyingi so'rovlar yangi `Accept-Language` bilan ketadi va javoblar yangi tilda keladi |

`greeting` va `examples` faqat `POST /sessions` javobida keladi. Kirish ekranida til almashtirilsa, ularni yangi tilda olish uchun sessiyani qayta ochish mumkin (`localStorage` dagi sessiyani o'chirib, `ensureSession()`), chunki hali mahsulot yo'q. Mahsulot ochilgandan keyin sessiyani almashtirmang: eski mahsulotlar yangi sessiyada ko'rinmaydi.

Nom 2–120 belgi. Qisqa bo'lsa `400 VALIDATION_ERROR` keladi; tugmani 2 belgidan kam bo'lsa o'chirib qo'ying.

### 6.2 Suhbat (`/p/:id`)

Sahifa ochilganda parallel: `getProduct`, `getMessages`, `getCosts`, `getCalculation`.

Xabar yuborish:

```ts
async function send(text: string) {
  addMessage({ id: tmpId(), role: 'user', content: text });
  const reply = addMessage({ id: tmpId(), role: 'assistant', content: '' });
  setStreaming(true);
  let costsChanged = false;
  try {
    await sendChat(productId, text, ({ event, data }) => {
      switch (event) {
        case 'token':           appendTo(reply.id, data.text); break;
        case 'cost_added':      costsChanged = true; pushConfirmed(data.cost); break;
        case 'suggestions':     attachSuggestions(reply.id, data.items); break;
        case 'product_updated': setProduct(data.product); break;
        case 'stage':           setStage(data.stage); break;
        case 'market_started':  navigate(`/p/${productId}/market?job=${data.jobId}`); break;
        case 'done':            setMessageId(reply.id, data.messageId); break;
        case 'error':           markFailed(reply.id, data.message); break;   // bundan keyin `done` kelmaydi
      }
    });
  } catch (error) {
    markFailed(reply.id, error instanceof ApiFailure ? error.message : networkErrorText);
  } finally {
    setStreaming(false);
    if (costsChanged) await refreshCostsAndCalculation();
  }
}
```

Hodisalar tartibi kafolatlanmagan: `cost_added` matndan oldin ham, keyin ham kelishi mumkin. Bitta javobda bir nechta `cost_added` bo'lishi mumkin.

| UI qismi | Xatti-harakat |
|---|---|
| Input | `streaming` paytida yopiq. 1–2000 belgi. Enter — yuborish, Shift+Enter — yangi qator |
| Xabarlar ro'yxati | Yangi `token` kelganda pastga aylantirish (foydalanuvchi yuqoriga chiqib o'qiyotgan bo'lsa aylantirmang) |
| Bo'sh assistent pufagi | Birinchi `token` kelguncha "yozmoqda..." animatsiyasi (odatda 2–4 soniya) |
| Xato | Pufak ostida xabar va "Qayta yuborish" tugmasi (shu matnni yana `send` qiladi) |
| "Bozorni tahlil qilish" tugmasi | Kamida bitta tasdiqlangan xarajat bo'lsa faol; `stage === 'ready_for_market'` bo'lganda ajratib ko'rsatiladi |

### 6.3 Xarajatlar paneli

| Amal | So'rov | Keyin |
|---|---|---|
| Ro'yxatni ko'rsatish | `getCosts` → `confirmed` | |
| Qo'lda qo'shish (forma) | `addCost` | `getCosts` + `getCalculation` |
| Summani tahrirlash | `updateCost(costId, { amount })` | `getCalculation` |
| O'chirish | `deleteCost(costId)` | `getCosts` + `getCalculation` |
| "Bunday xarajatim yo'q" | `skipCategory(category)` | javobning o'zi yangi `CostList` |
| Soliq/komissiya/brak foizi | `updateProduct(id, { rates })` | `getCalculation` |

Qo'lda qo'shish formasi:

| Maydon | Nazorat |
|---|---|
| Nomi | matn |
| Toifa | tanlov: 11 ta `CostCategory` (yorliqlar 8-bo'limda) |
| Summa | son, ≥ 0 |
| Nimaga | `1 donaga` → `variable` + `unit`; `partiyaga` → `variable` + `batch` + partiya hajmi; `oyiga` → `fixed` + `month` |

`type` ni foydalanuvchidan so'ramang: "nimaga" tanlovidan kelib chiqadi. Noto'g'ri juftlik (`fixed` + `unit`) `400` qaytaradi.

Xarajat qatorini ko'rsatish:

```
per: 'unit'   →  45 000 so'm / dona            (dona o'rniga product.unit)
per: 'batch'  →  600 000 so'm / 200 dona
per: 'month'  →  2 000 000 so'm / oy
```

Tannarx bloki: `calculation.unitCost` katta raqam bilan, ostida `breakdown` (gorizontal ustunlar, `percent` bo'yicha, tayyor `label` bilan) va `warnings[].message`.

### 6.4 Checkbox kartasi (takliflar)

Ikki manbadan keladi: chatdagi `suggestions` hodisasi va fayl yuklashdan keyingi `getCosts().suggested`. Ikkalasi bir xil komponent.

| Element | Izoh |
|---|---|
| Checkbox | Boshlang'ich holat: belgilangan |
| Summa maydoni | `amount` bilan to'ldirilgan, tahrirlanadi |
| `hint` | Bo'lsa, qator ostida kichik matn |
| "Tasdiqlash" | `confirmCosts(id, items)` |

```ts
await api.confirmCosts(productId, rows.map((row) => ({
  id: row.id,
  accepted: row.checked,
  ...(row.checked && row.amount !== row.originalAmount ? { amount: row.amount } : {}),
})));
```

Javob — yangi `CostList`. Keyin `getCalculation` va `getProduct` (bosqich `ready_for_market` ga o'tgan bo'lishi mumkin). Tasdiqlangach karta yopiladi yoki "tasdiqlandi" holatiga o'tadi.

Sahifa yangilansa `suggested` bo'sh emasligini tekshiring va kartani qayta ko'rsating: kutilayotgan taklif bo'lsa mahsulot `ready_for_market` ga o'tmaydi.

### 6.5 Fayl yuklash

```ts
const { jobId } = await api.upload(productId, file);
const job = await watchJob(jobId, setJob);
if (job.status === 'done') setCosts(await api.getCosts(productId));   // suggested da source: 'file' qatorlar
else showError(job.error);
```

Yuborishdan oldin tekshiring: kengaytma `xlsx`, `csv`, `pdf`, `jpg`, `png`; hajm ≤ 10 MB. `job.found === 0` bo'lsa "fayldan xarajat topilmadi" deb yozing.

### 6.6 Kutish (`/p/:id/market`)

```ts
const started = jobIdFromUrl ?? (await api.analyzeMarket(productId));   // chatdan kelgan bo'lsa jobId tayyor
const jobId = typeof started === 'string' ? started : started.jobId;
if (typeof started !== 'string' && started.status === 'done') return navigate(`/p/${productId}/report`);
const job = await watchJob(jobId, setJob);
navigate(`/p/${productId}/report`);   // failed bo'lsa ham: hisobot bozorsiz chiqadi
```

Ko'rsatiladi: `job.progress` (progress bar), `job.step` (matn), `job.found` ("Topildi: 61 ta e'lon"). Odatda 5–40 soniya; baza tayyor bo'lsa darhol `done`.

`409 MARKET_NOT_READY` — bitta ham tasdiqlangan xarajat yo'q: suhbatga qaytaring.

### 6.7 Natija (`/p/:id/report`)

Bitta so'rov: `api.getReport(productId)`.

| Blok | Manba | Izoh |
|---|---|---|
| Tannarx kartasi | `calculation.unitCost`, `variablePerUnit`, `fixedPerUnit` | |
| Bozor kartasi | `market.stats` (`min`, `median`, `max`, `count`) | "O'rtacha" sifatida `median` ni ko'rsating. `stats === null` bo'lsa karta o'rniga ogohlantirish |
| Tavsiya kartasi | `recommendation.price`, `marginPercent`, `profitPerUnit`, `profitPerMonth` | `recommendation === null` → "avval xarajat kiriting" |
| Xulosa | `recommendation.summary` | Tayyor matn, o'zgartirmang |
| Tannarx tarkibi | `calculation.breakdown` | Ustunli yoki doira diagramma |
| Stsenariylar | `scenarios` | 2–4 ta. Tavsiya qatorini `price === recommendation.price` bo'yicha ajrating (yorliq tarjima qilinadi, matn bo'yicha solishtirmang). `isLoss: true` — qizil |
| Slayder | `priceCheck` | Pastga qarang |
| Do'konlar jadvali | `market.shops` | `isYou: true` qatorini ajratib ko'rsating va ochilganda unga aylantiring. `url` — yangi oynada (`target="_blank" rel="noopener noreferrer"`) |
| Ogohlantirishlar | `warnings`, `calculation.warnings` | `message` ni ko'rsating |

Slayder:

- Oraliq: `min = calculation.unitCost`, `max = market.stats?.max ?? unitCost * 3`. Boshlang'ich qiymat: `recommendation.price`.
- Surilganda 150–200 ms debounce bilan `api.priceCheck(id, price)`. Eski javob yangisini bosib ketmasligi uchun oxirgi so'rovnigina qabul qiling.
- Ko'rsatiladi: `marginPercent`, `profitPerUnit`, `profitPerMonth`, `breakEvenVolume`, `position` (8-bo'limdagi yorliq), `cheaperThanPercent`, `rank`.
- `isLoss: true` bo'lsa qizil rang va "Bu narxda zararga ishlaysiz".

Do'konlar jadvali 55 qatorgacha bo'ladi: hammasini chizish mumkin, virtual ro'yxat shart emas.

---

## 7. Maxsus holatlar

| Holat | Qanday aniqlanadi | UI |
|---|---|---|
| Xarajat yo'q | `report.recommendation === null`, `scenarios: []` | "Avval xarajatlarni kiriting" va suhbatga qaytish tugmasi |
| Bozor topilmadi | `market.status === 'insufficient'`, `warnings` da `MARKET_INSUFFICIENT` | Bozor kartasi, do'konlar jadvali va "o'rningiz" yashiriladi; narx tannarx asosida. Stsenariylar 3 ta |
| Tannarx bozordan yuqori | `warnings` da `COST_ABOVE_MARKET` | Ogohlantirish banneri; `isLoss` stsenariylar qizil |
| Oylik hajm yo'q | `profitPerMonth === null`, `NO_MONTHLY_VOLUME` | Oylik foyda o'rniga "—" |
| Zararsizlik yo'q | `breakEvenVolume === null` | "—" |
| AI ishlamayapti | Hech narsa o'zgarmaydi: backend zaxira rejimga o'tadi | Maxsus UI kerak emas. Faqat pdf/rasm yuklash `failed` bo'ladi |
| Chat xatosi | `error` hodisasi (`AI_UNAVAILABLE`) | Xabar + "Qayta yuborish" |
| Sessiya eskirgan | `401 SESSION_REQUIRED` / `SESSION_INVALID` | `request()` o'zi yangi sessiya ochadi. Eski mahsulotlar yangi sessiyada ko'rinmaydi (`404`) → kirish ekraniga qaytaring |
| Mahsulot topilmadi | `404 PRODUCT_NOT_FOUND` | Kirish ekraniga qaytarish |
| Juda ko'p so'rov | `429 RATE_LIMITED` | `message` ni ko'rsatish, bir necha soniyadan keyin qayta urinish |
| Tarmoq yo'q | `fetch` xato tashlaydi | "Internet aloqasini tekshiring" + qayta urinish |

Har qanday xatoda `error.message` foydalanuvchi tilida keladi va to'g'ridan-to'g'ri ko'rsatilishi mumkin. Mantiq uchun `error.code` dan foydalaning.

---

## 8. Formatlash va yorliqlar

```ts
/** 125000 → "125 000 so'm" */
export function money(value: number, locale: Locale): string {
  const currency = { uz: "so'm", 'uz-Cyrl': 'сўм', ru: 'сум' }[locale];
  return `${Math.round(value).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} ${currency}`;
}

/** 33.7 → "33.7%" */
export const percent = (value: number) => `${value}%`;
```

- Pul har doim butun so'm keladi; tiyin yo'q.
- Manfiy foyda (`profitPerUnit < 0`) qizil bilan, minus belgisi bilan.
- Sanalar ISO 8601 UTC; ko'rsatishda mahalliy vaqtga o'tkazing.

Backend tayyor matn beradigan joylar (o'zingiz tarjima qilmang): `greeting`, `examples`, `firstMessage`, chat javoblari, `breakdown[].label`, `scenarios[].label`, `warnings[].message`, `job.step`, `recommendation.summary`, `error.message`.

Frontend o'zi tarjima qiladigan yorliqlar:

| Kalit | uz | ru |
|---|---|---|
| `material` | Xomashyo | Сырьё |
| `packaging` | Qadoq | Упаковка |
| `labor` | Mehnat | Труд |
| `logistics` | Logistika | Логистика |
| `rent` | Ijara | Аренда |
| `utilities` | Kommunal | Коммунальные |
| `marketing` | Reklama | Реклама |
| `equipment` | Jihozlar | Оборудование |
| `tax` | Soliq | Налог |
| `commission` | Komissiya | Комиссия |
| `other` | Boshqa | Прочее |
| `below_min` | Bozordagi eng arzonidan past | Ниже самой низкой цены |
| `below_average` | O'rtachadan past | Ниже средней |
| `average` | O'rtacha | Средняя |
| `above_average` | O'rtachadan yuqori | Выше средней |
| `above_max` | Bozordagi eng qimmatidan yuqori | Выше самой высокой цены |
| `production` | Ishlab chiqarish | Производство |
| `trade` | Savdo | Торговля |
| `service` | Xizmat | Услуги |
| `contract` | Shartnoma asosida | По договору |

Bu jadvaldagi so'zlar tavsiya; backendda qayd etilmagan, xohlagancha o'zgartirish mumkin. Kirill o'zbekcha uchun ham shunday jadval kerak.

---

## 9. Sahifa yangilanganda tiklash

`/p/:id` yoki uning ichki sahifalari ochilganda:

```ts
const product = await api.getProduct(id);          // 404 → kirish ekraniga
switch (product.stage) {
  case 'collecting_costs':
  case 'ready_for_market':  // suhbat ekrani: getMessages, getCosts, getCalculation
  case 'analyzing_market':  // kutish ekrani; jobId URL da bo'lmasa getMarket ni har 1,5 s so'rang, status 'collecting' dan chiqqach hisobotga o'ting
  case 'done':              // natija ekrani: getReport
}
```

`localStorage` da faqat sessiya va til saqlanadi. Suhbat, xarajatlar va hisobot har doim backenddan olinadi.

---

## 10. Komponentlar ro'yxati

| Komponent | Vazifasi |
|---|---|
| `LanguageSwitch` | `uz` / `uz-Cyrl` / `ru` |
| `ProductInput` | Kirish ekranidagi input va tezkor tugmalar |
| `ChatWindow` | Xabarlar ro'yxati, avtomatik aylantirish |
| `MessageBubble` | Bitta xabar; oqim paytida matn o'sadi; xato holati |
| `TypingIndicator` | Birinchi `token` gacha |
| `ChatInput` | Matn maydoni, yuborish, `streaming` paytida yopiq |
| `SuggestionCard` | Checkbox ro'yxati, summa tahriri, "Tasdiqlash" |
| `CostPanel` | Tasdiqlangan xarajatlar, tahrirlash, o'chirish |
| `CostForm` | Qo'lda qo'shish |
| `UnitCostCard` | Tannarx, tarkib ustunlari, ogohlantirishlar |
| `FileUpload` | Fayl tanlash, progress |
| `MarketButton` | "Bozorni tahlil qilish" |
| `JobProgress` | Progress bar, `step`, `found` |
| `ReportSummary` | Uchta karta va xulosa matni |
| `BreakdownChart` | Tannarx tarkibi |
| `ScenarioTable` | Stsenariylar, tavsiya va zarar qatorlari |
| `PriceSlider` | Slayder va jonli natija |
| `ShopsTable` | Do'konlar, "Siz" qatori, havolalar |
| `WarningBanner` | `warnings` |
| `ErrorState` | Xato va qayta urinish |

---

## 11. Mobil ko'rinish

Foydalanuvchilarning ko'pi telefondan kiradi.

- Suhbat ekrani: xarajatlar paneli yon tomonda emas, pastdan ochiladigan varaq (bottom sheet). Yuqorida doim ko'rinadigan qisqa satr: "Tannarx: 58 000 so'm · 3 ta xarajat".
- Do'konlar jadvali: ustunlar o'rniga kartalar (do'kon, narx, manba), "Siz" kartasi ajratilgan.
- Stsenariylar: gorizontal aylanadigan kartalar.
- Input klaviatura ustida qolishi kerak; summa maydonlarida `inputmode="numeric"`.

---

## 12. Backend siz ishlash (`fixtures/`)

`fixtures/` dagi fayllar real API javoblari (mahsulot: "Futbolka", 54 ta real e'lon). MSW bilan:

```ts
import { http, HttpResponse } from 'msw';
import session from '../../fixtures/session.json';
import productCreated from '../../fixtures/product-created.json';
import costs from '../../fixtures/costs.json';
import calculation from '../../fixtures/calculation.json';
import report from '../../fixtures/report.json';
import priceCheck from '../../fixtures/price-check.json';
import job from '../../fixtures/job.json';

const API = 'http://localhost:4000/api/v1';

export const handlers = [
  http.post(`${API}/sessions`, () => HttpResponse.json(session, { status: 201 })),
  http.post(`${API}/products`, () => HttpResponse.json(productCreated, { status: 201 })),
  http.get(`${API}/products/:id/costs`, () => HttpResponse.json(costs)),
  http.get(`${API}/products/:id/calculation`, () => HttpResponse.json(calculation)),
  http.get(`${API}/products/:id/report`, () => HttpResponse.json(report)),
  http.post(`${API}/products/:id/price-check`, () => HttpResponse.json(priceCheck)),
  http.get(`${API}/jobs/:jobId`, () => HttpResponse.json(job)),
];
```

| Fayl | Endpoint |
|---|---|
| `session.json` | `POST /sessions` |
| `product-created.json`, `product.json` | `POST /products`, `GET /products/:id` |
| `chat-stream.txt` | `POST /chat` — 5 ta xabarning SSE oqimi (`### USER:` qatorlari izoh, oqimning o'zida yo'q) |
| `messages.json` | `GET /messages` |
| `cost-created.json`, `costs.json` | `POST /costs`, `GET /costs` |
| `calculation.json` | `GET /calculation` |
| `market-analyze.json`, `job.json` | `POST /market/analyze`, `GET /jobs/:id` |
| `market.json` | `GET /market` |
| `report.json` | `GET /report` |
| `price-check.json` | `POST /price-check` |
| `error-validation.json`, `error-not-found.json` | Xato namunalari |

`fixtures/` da `suggestions` hodisasi va fayl yuklash namunasi yo'q: ularni real backend bilan sinang.

---

## 13. Tayyorlik ro'yxati

Asosiy oqim:

- [ ] Sessiya bir marta ochiladi, `localStorage` da saqlanadi, `401` da yangilanadi
- [ ] Mahsulot yaratiladi, `firstMessage` chatda chiqadi
- [ ] Chat javobi harfma-harf chiqadi; oqim paytida input yopiq
- [ ] `cost_added` kelganda xarajat va tannarx yangilanadi
- [ ] Checkbox kartasi: belgilash, summani tuzatish, tasdiqlash
- [ ] Qo'lda xarajat qo'shish, tahrirlash, o'chirish
- [ ] Fayl yuklash va undan kelgan takliflar
- [ ] Bozor tahlili: tugma orqali va chat orqali (`market_started`)
- [ ] Kutish ekrani: progress, `step`, `found`
- [ ] Natija: uchta karta, xulosa, tarkib, stsenariylar, slayder, do'konlar jadvali

Chekka holatlar:

- [ ] Bozor topilmagan (`insufficient`) hisobot buzilmay chiqadi
- [ ] `recommendation === null` (xarajat yo'q)
- [ ] `isLoss` qizil bilan
- [ ] `null` maydonlar "—" bilan (`profitPerMonth`, `breakEvenVolume`, `position`, `rank`)
- [ ] Chat xatosida "Qayta yuborish"
- [ ] Sahifa yangilanganda holat tiklanadi (har to'rt `stage` uchun)
- [ ] Uch til: `uz`, `uz-Cyrl`, `ru`
- [ ] Telefon ekranida ishlaydi

Savol tug'ilsa: maydonning aniq ma'nosi `FRONTEND_API.md` da, jonli sinash `http://localhost:4000/docs` da.
