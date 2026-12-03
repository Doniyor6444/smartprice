# SmartPrice AI — frontend uchun API

Bu hujjat ishlab turgan backenddan olingan javoblarga mos. Har bir endpoint avtomatik testdan o'tgan.

- **Asosiy manzil (server):** `https://173-212-228-139.sslip.io/api/v1` (zaxira nom: `https://173-212-228-139.nip.io/api/v1`); lokalda `http://localhost:4000/api/v1`
- **Swagger (jonli hujjat):** `https://173-212-228-139.sslip.io/docs`; OpenAPI fayli: `docs/openapi.json`
- **Qisqa yo'riqnoma va hamma endpointlar ro'yxati:** `FRONTEND_HANDOFF.md`
- **Tayyor namuna javoblar:** `fixtures/` papkasi (real API dan olingan, MSW uchun)

## Tez boshlash

```js
const API = 'http://localhost:4000/api/v1';

// 1. Kirish: Google tugmasi bergan ID tokenni backendga yuboring ("1. Kirish" bo'limiga qarang)
const session = await fetch(`${API}/auth/google`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ idToken: googleCredential }),
}).then((r) => r.json());
// session.user.onboardingRequired === true bo'lsa avval POST /me/onboarding
const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${session.accessToken}`, 'Accept-Language': 'uz' };

// 2. Mahsulot
const product = await fetch(`${API}/products`, { method: 'POST', headers, body: JSON.stringify({ name: 'Futbolka' }) }).then((r) => r.json());

// 3. Suhbat (SSE) — pastdagi "Suhbat" bo'limiga qarang
// 4. Natija
const report = await fetch(`${API}/products/${product.id}/report`, { headers }).then((r) => r.json());
```

## Umumiy qoidalar

| Mavzu | Qoida |
|---|---|
| Kirish | Anonim sessiya yo'q. Foydalanuvchi Google orqali kiradi; har so'rovda `Authorization: Bearer <accessToken>` yuboriladi. `/auth/google`, `/auth/refresh`, `/auth/logout`, `/health` dan boshqa hamma endpoint token talab qiladi. |
| Til | `Accept-Language: uz` (standart), `uz-Cyrl` yoki `ru`. Xabarlar, yorliqlar va chat javoblari shu tilda qaytadi. |
| Pul | So'm, **butun son** (`125000`). `125 000 so'm` ko'rinishiga frontend keltiradi. |
| Foiz | Son: `25` = 25%. |
| Sana | ISO 8601, UTC (`2026-11-14T21:01:09.477Z`). |
| `null` | "Ma'lumot yo'q" degani (masalan, bozor topilmasa `position: null`). Har doim tekshiring. |
| CORS | Ruxsat etilgan sarlavhalar: `Content-Type`, `Authorization`, `Accept-Language`. |
| Cheklov | Bitta foydalanuvchiga daqiqada 240 so'rov; bitta IP dan soatiga 60 ta **muvaffaqiyatsiz** kirish urinishi (muvaffaqiyatli kirishlar sanalmaydi). Oshsa `429` (`RATE_LIMITED`). Tokenlarni saqlang, har sahifa yuklanishida qayta kirmang. |

### Xato formati

Hamma endpointda bir xil:

```json
{ "error": { "code": "PRODUCT_NOT_FOUND", "message": "Mahsulot topilmadi" } }
```

Validatsiya xatosida maydonlar ro'yxati ham keladi:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Kiritilgan ma'lumot noto'g'ri",
    "details": [{ "field": "amount", "message": "Too small: expected number to be >=0" }]
  }
}
```

| HTTP | `code` | Qachon |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Kiritilgan ma'lumot noto'g'ri (`details` bilan) |
| 400 | `RATES_TOO_HIGH` | Soliq + komissiya 100% ga yetdi |
| 400 | `FILE_REQUIRED`, `FILE_TYPE_NOT_ALLOWED` | Fayl yuklashda |
| 400 | `ORGANIZATION_REQUIRED`, `STIR_INVALID` | Ro'yxatdan o'tishda: yuridik shaxs ma'lumoti yo'q; STIR 9 raqam emas |
| 401 | `AUTH_REQUIRED` | `Authorization` sarlavhasi yo'q → kirish ekraniga |
| 401 | `TOKEN_EXPIRED` | Access token muddati tugadi → `POST /auth/refresh`, keyin so'rovni takrorlang |
| 401 | `TOKEN_INVALID` | Token yaroqsiz yoki refresh token eskirgan → kirish ekraniga |
| 401 | `GOOGLE_TOKEN_INVALID` | Google tokeni tasdiqlanmadi |
| 403 | `ONBOARDING_REQUIRED` | Hisob turi tanlanmagan → ro'yxatdan o'tish ekraniga |
| 403 | `USER_BLOCKED` | Hisob bloklangan → xabarni ko'rsating, tokenlarni o'chiring |
| 403 | `FORBIDDEN` | Bu rolga ruxsat yo'q |
| 403 | `USE_ADMIN_PANEL` | Administrator emaili bilan asosiy ilovaga kirilmaydi |
| 409 | `ALREADY_ONBOARDED`, `STIR_TAKEN` | Hisob turi allaqachon tanlangan; bu STIR boshqa hisobda |
| 409 | `ACCOUNT_CONFLICT` | Bu email boshqa Google hisobiga bog'langan |
| 404 | `PRODUCT_NOT_FOUND`, `COST_NOT_FOUND`, `JOB_NOT_FOUND`, `ORGANIZATION_NOT_FOUND` | Topilmadi yoki boshqa foydalanuvchiniki |
| 409 | `MARKET_NOT_READY` | Bitta ham tasdiqlangan xarajat yo'q |
| 413 | `FILE_TOO_LARGE` | Fayl 10 MB dan katta |
| 429 | `RATE_LIMITED` | Juda ko'p so'rov |
| 500 | `INTERNAL_ERROR` | Server xatosi |

`message` ni foydalanuvchiga to'g'ridan-to'g'ri ko'rsatish mumkin, mantiq uchun `code` dan foydalaning.

## Ekranlar va endpointlar

| Ekran | Endpointlar |
|---|---|
| Kirish | `POST /auth/google`, `GET /auth/me`, `POST /auth/refresh`, `POST /auth/logout` |
| Ro'yxatdan o'tish (bir marta) | `POST /me/onboarding` |
| Profil | `GET /auth/me`, `PATCH /me/organization` |
| Mahsulot kiritish | `POST /products` |
| Suhbat | `POST /products/:id/chat` (SSE), `GET /products/:id/messages` |
| Xarajatlar paneli | `GET /products/:id/costs`, `POST .../costs`, `POST .../costs/confirm`, `POST .../costs/skip`, `PATCH/DELETE /costs/:costId`, `GET .../calculation` |
| Fayl yuklash | `POST /products/:id/upload`, `GET /jobs/:jobId` |
| Bozor tahlili (kutish) | `POST /products/:id/market/analyze`, `GET /jobs/:jobId` yoki `/jobs/:jobId/stream` |
| Natija | `GET /products/:id/report`, `POST /products/:id/price-check` |

---

## 1. Kirish va ro'yxatdan o'tish

Oqim:

```
Google tugmasi → idToken → POST /auth/google → tokenlar + user
user.onboardingRequired = true bo'lsa → "Hisob turi" ekrani → POST /me/onboarding
keyin har so'rovda: Authorization: Bearer <accessToken>
401 TOKEN_EXPIRED → POST /auth/refresh → so'rovni bir marta takrorlash
```

### Google tugmasi

[Google Identity Services](https://developers.google.com/identity/gsi/web) ishlatiladi. Client ID backend egasidan olinadi (`VITE_GOOGLE_CLIENT_ID`); Google Cloud Console'da frontend domeni va `http://localhost:5173` "Authorized JavaScript origins" ga qo'shilgan bo'lishi kerak.

```html
<script src="https://accounts.google.com/gsi/client" async></script>
```

```js
google.accounts.id.initialize({
  client_id: import.meta.env.VITE_GOOGLE_CLIENT_ID,
  callback: ({ credential }) => signIn(credential), // credential = idToken
});
google.accounts.id.renderButton(document.getElementById('google-button'), { theme: 'outline', size: 'large' });
```

### `POST /auth/google`

Input: `{ "idToken": "<Google bergan credential>" }`. Output `200`:

```json
{
  "accessToken": "<JWT, 15 daqiqa>",
  "refreshToken": "<30 kun>",
  "expiresIn": 900,
  "user": {
    "id": "usr_218xax9ma0aht",
    "email": "demo@example.uz",
    "name": "Demo Korxona",
    "avatarUrl": null,
    "role": "user",
    "accountType": null,
    "onboardingRequired": true,
    "organization": null
  }
}
```

- Birinchi kirishda hisob o'zi yaratiladi. Alohida "ro'yxatdan o'tish" so'rovi yo'q.
- `accountType`: `null` (hali tanlanmagan), `"entrepreneur"` (tadbirkor) yoki `"legal_entity"` (yuridik shaxs).
- Xatolar: `401 GOOGLE_TOKEN_INVALID`, `403 USER_BLOCKED`, `403 USE_ADMIN_PANEL`, `409 ACCOUNT_CONFLICT`.

### Tokenlarni saqlash va yangilash

Ikkala tokenni `localStorage` da saqlang. Access token 15 daqiqa yashaydi; muddati tugaganda API `401 TOKEN_EXPIRED` qaytaradi.

```js
async function api(path, options = {}, retried = false) {
  const response = await fetch(`${API}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', 'Accept-Language': lang, ...options.headers, Authorization: `Bearer ${tokens.accessToken}` },
  });
  if (response.status === 401 && !retried) {
    const { error } = await response.clone().json();
    if (error.code === 'TOKEN_EXPIRED' && (await refreshTokens())) return api(path, options, true);
    signOutLocally(); // AUTH_REQUIRED, TOKEN_INVALID yoki refresh ham o'tmadi → kirish ekrani
  }
  return response;
}

let refreshing = null; // bir vaqtda bitta yangilash: bir nechta so'rov bir paytda 401 olsa ham
function refreshTokens() {
  refreshing ??= fetch(`${API}/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken: tokens.refreshToken }),
  })
    .then(async (r) => (r.ok ? (saveTokens(await r.json()), true) : false))
    .finally(() => (refreshing = null));
  return refreshing;
}
```

Muhim: har yangilashda **refresh token ham almashadi**, yangisini saqlang. Eski refresh token 30 soniyadan keyin qayta ishlatilsa, xavfsizlik uchun foydalanuvchining barcha qurilmalardagi kirishi bekor qilinadi.

Fayl yuklashda (`FormData`) `Content-Type` ni qo'ymang, faqat `Authorization` yuboring. SSE oqimlari (`/chat`, `/jobs/:id/stream`) ham `fetch` bilan o'qiladi, chunki `EventSource` sarlavha yubora olmaydi.

### `POST /auth/refresh`

Input: `{ "refreshToken": "..." }`. Output `200`: `/auth/google` bilan bir xil shakl (yangi juftlik va `user`). Xato: `401 TOKEN_INVALID` → kirish ekrani; `403 USER_BLOCKED`.

### `POST /auth/logout`

Input: `{ "refreshToken": "..." }`. Output `204`, tana yo'q. Keyin tokenlarni `localStorage` dan o'chiring.

### `GET /auth/me`

Ilova ochilganda chaqiring: foydalanuvchi, tashkiloti va boshlang'ich ekran matnlari. Output `200`:

```json
{
  "user": {
    "id": "usr_218xax9ma0aht",
    "email": "demo@example.uz",
    "name": "Demo Korxona",
    "avatarUrl": null,
    "role": "user",
    "accountType": "legal_entity",
    "onboardingRequired": false,
    "organization": {
      "id": "org_2qmaoou1ssig4",
      "name": "Demo Sement Zavodi AJ",
      "stir": "200000015",
      "region": "Toshkent viloyati",
      "activity": "Sement ishlab chiqarish",
      "monopolyStatus": "confirmed",
      "isMonopolist": true,
      "registryMatch": { "name": "Demo Sement Zavodi AJ", "market": "Portlandsement" }
    }
  },
  "greeting": "Assalomu alaykum! Men SmartPrice AI man. Qaysi mahsulot narxini hisoblaymiz?",
  "examples": ["Uy sharoitida tort", "Erkaklar futbolkasi", "Somsa"]
}
```

`greeting` — boshlang'ich ekrandagi yozuv, `examples` — input ostidagi tezkor tugmalar (`Accept-Language` tilida).

### `POST /me/onboarding` — hisob turi (bir marta)

`user.onboardingRequired === true` bo'lsa boshqa hech narsa ishlamaydi (`403 ONBOARDING_REQUIRED`), shuning uchun kirishdan keyin darhol shu ekranni ko'rsating.

Ekran: ikki karta — **Tadbirkor** va **Yuridik shaxs**. Yuridik shaxs tanlansa forma ochiladi: tashkilot nomi (majburiy), STIR (majburiy, 9 raqam; bo'shliq va chiziqcha bilan yozsa ham bo'ladi), hudud va faoliyat turi (ixtiyoriy).

Input:

```json
{ "accountType": "entrepreneur" }
```

yoki

```json
{
  "accountType": "legal_entity",
  "organization": { "name": "Demo Sement Zavodi AJ", "stir": "200 000 015", "region": "Toshkent viloyati", "activity": "Sement ishlab chiqarish" }
}
```

Output `200`: `{ "user": { ... } }` — `GET /auth/me` dagi `user` bilan bir xil shakl.

Xatolar: `400 ORGANIZATION_REQUIRED`, `400 STIR_INVALID`, `409 STIR_TAKEN`, `409 ALREADY_ONBOARDED`. Hisob turi keyin o'zgartirilmaydi.

### Monopolist holati

STIR ustun mavqeli korxonalar reyestrida topilsa, tashkilot administrator tasdig'ini kutadi.

| `organization.monopolyStatus` | Ma'nosi | Ko'rsatish |
|---|---|---|
| `none` | Oddiy yuridik shaxs | Hech narsa |
| `pending` | Reyestrda topildi, administrator ko'rib chiqmoqda | "Monopolist maqomi tekshirilmoqda" belgisi; ilova odatdagidek ishlaydi |
| `confirmed` | Monopolist (`isMonopolist: true`) | "Monopolist" belgisi; keyingi bosqichlarda narx tartibga solish bo'limlari shu holatda ochiladi |
| `rejected` | Administrator rad etdi | Hech narsa |

Mantiq uchun faqat `isMonopolist` dan foydalaning. Sinov uchun reyestrdagi STIR lar: `200000001` … `200000025` (mock ma'lumot).

### `PATCH /me/organization`

Yuridik shaxs o'z nomi, hududi va faoliyatini o'zgartiradi. Input (hammasi ixtiyoriy): `{ "name": "...", "region": "...", "activity": "..." }`. STIR o'zgarmaydi. Output `200`: `organization` obyekti. Tadbirkor uchun `404 ORGANIZATION_NOT_FOUND`.

### Admin panel

Admin panel shu domenda alohida yo'lda (`/admin`), o'z dizayni bilan. Uning API si alohida hujjatda: `ADMIN_API.md`.

---

## 1a. Tanishuv suhbati (2026-12-03)

Tadbirkor birinchi marta kirganda mahsulot formasi emas, **suhbat** ochiladi: yordamchi bir nechta qisqa
savol bilan uning biznesini tanib oladi (nima bilan shug'ullanadi, asosiy mahsuloti, o'zi tayyorlaydimi
yoki olib sotadimi, oyiga qancha sotadi, qayerda sotadi). Oxirida mahsulotni bozor kuzatuvidan va
internetdan qidiradi, mahsulotni o'zi yaratadi va xarajatlar suhbatiga o'tkazadi.

**Qachon ochiladi:** `GET /auth/me` → `user.introRequired === true` bo'lsa (ro'yxatdan o'tgan, lekin hali
tanishilmagan va mahsuloti yo'q). `user.businessProfile` — tanishuvda bilib olingan ma'lumot yoki `null`.

Qanday ishlaydi: har javobni AI o'qiydi va nima ma'lum, nima yo'qligini aniqlaydi; keyingi savol shunga
qarab tanlanadi (aytilgan narsa qayta so'ralmaydi) va tadbirkorning o'z so'zlari bilan tuziladi
("Oyiga taxminan nechta tandir non sotasiz?"). Odatda 2–5 savol.

### `GET /me/intro`

Suhbatning hozirgi holati. Birinchi chaqiruvda salomlashuv va birinchi savolni o'zi yaratadi.

```json
{
  "completed": false,
  "profile": { "activity": "nonvoyxona", "role": "producer", "mainProduct": null, "monthlyVolume": null, "salesChannel": null, "region": "Chilonzor" },
  "productId": null,
  "question": { "slot": "mainProduct", "text": "Narxini hisoblamoqchi bo'lgan asosiy mahsulotingiz qaysi?", "quickReplies": [] },
  "messages": [{ "id": "msg_…", "role": "assistant", "content": "Assalomu alaykum! … Qanday biznes bilan shug'ullanasiz?", "createdAt": "…" }]
}
```

| Maydon | Ma'nosi |
|---|---|
| `profile.role` | `producer` (o'zi tayyorlaydi), `reseller` (olib sotadi), `service` (xizmat) yoki `null` |
| `profile.monthlyVolume` | oyiga sotiladigan miqdor ("kuniga 400 ta" → 12000) |
| `question` | hozir ochiq turgan savol; `slot`: `activity`, `mainProduct`, `role`, `monthlyVolume`, `salesChannel`. Tugagan bo'lsa `null` |
| `question.quickReplies` | tayyor javoblar — savol ostida tugma qilib ko'rsating; bosilganda matnini `message` sifatida yuboring. Bo'sh bo'lishi mumkin |
| `completed`, `productId` | tanishuv tugagach `true` va yaratilgan mahsulot `id` si |

### `POST /me/intro/chat` — SSE oqim

So'rov: `{ "message": "Nonvoyxonam bor" }` (1–1000 belgi; bo'sh — 400). Javob `text/event-stream`:

| Hodisa | Ma'lumot | Nima qilish kerak |
|---|---|---|
| `profile` | to'liq `profile` obyekti | yon panelda yoki chipda "nimani bilib oldim"ni yangilang |
| `question` | `{ slot, quickReplies }` | tayyor javob tugmalarini ko'rsating |
| `activity` | `{ "kind": "web_search" }` | "Internetdan narx qidirilmoqda…" holati (5–35 soniya davom etishi mumkin) |
| `product` | `{ id, name }` | tanishuv tugadi, mahsulot yaratildi — keyingi xabarlarni `POST /products/:id/chat` ga yuboring |
| `token` | `{ text }` | yordamchi javobi matni (pufakchaga qo'shing) |
| `done` | `{ messageId }` | oqim tugadi |
| `error` | `{ code, message }` | xabarni ko'rsating, qayta urinish tugmasi |

Oxirgi javob uch qismdan iborat (bo'sh qatorlar bilan ajratilgan): tadbirkor haqida xulosa, bozor
ma'lumoti (kuzatuvdagi o'rtacha narx va internetdan topilgan takliflar — topilsa), va mahsulotning
birinchi xarajat savoli. Shu savolga javob endi mahsulot suhbatiga (`/products/:id/chat`) ketadi —
foydalanuvchi uchun bu bitta uzluksiz suhbat bo'lib ko'rinsin.

Odatdagi javob vaqti 2–4 soniya; yakuniy qadam internet qidiruvi bilan 10–35 soniya.

### `POST /me/intro/restart`

Tanishuvni boshidan boshlaydi (profil va xabarlar o'chadi, yaratilgan mahsulotlar qoladi). Javob — `GET /me/intro` bilan bir xil.

## 2. Mahsulot

### `Product` obyekti

```json
{
  "id": "prd_3uqzentqgwne0",
  "name": "Futbolka",
  "category": "Kiyim",
  "businessType": "trade",
  "unit": "dona",
  "monthlyVolume": 200,
  "region": "Toshkent",
  "stage": "collecting_costs",
  "rates": { "taxPercent": 0, "commissionPercent": 0, "defectPercent": 0 }
}
```

| Maydon | Izoh |
|---|---|
| `category` | AI aniqlaydi; aniqlanmasa `null` |
| `businessType` | `production` (ishlab chiqaradi), `trade` (sotib olib sotadi), `service` (xizmat), `contract` (shartnoma asosida) yoki `null` |
| `unit`, `monthlyVolume`, `region` | Kiritilmagan bo'lsa `null`; chat so'rab oladi |
| `stage` | `collecting_costs` → `ready_for_market` → `analyzing_market` → `done` |
| `rates` | Soliq va komissiya — sotuv narxidan foiz; `defectPercent` — brak ulushi |

### `POST /products`

Input (faqat `name` majburiy, 2–120 belgi):

```json
{ "name": "Futbolka", "businessType": "trade", "unit": "dona", "monthlyVolume": 200, "region": "Toshkent" }
```

Output `201`: `Product` + chatning birinchi savoli:

```json
{ "id": "prd_3uqzentqgwne0", "name": "Futbolka", "...": "...", "firstMessage": "Mahsulotingizni qanday o'lchovda sotasiz? Masalan: dona, kg, litr." }
```

`firstMessage` ni chat oynasida assistentning birinchi xabari sifatida ko'rsating.

### `GET /products` — mahsulotlarim

Kirgan foydalanuvchining mahsulotlari, yangilari tepada (ko'pi bilan 200 ta).

```json
{ "products": [ { "id": "prd_...", "name": "Tandir non", "stage": "collecting_costs", "costTemplate": "bakery" } ] }
```

Har element to'liq `Product` obyekti. Mahsulot bo'lmasa `products: []`.

### `GET /products/:id`

Output `200`: `Product`.

### `PATCH /products/:id`

Input (hammasi ixtiyoriy):

```json
{ "unit": "dona", "monthlyVolume": 250, "region": "Samarqand", "businessType": "trade", "rates": { "taxPercent": 4, "commissionPercent": 10, "defectPercent": 3 } }
```

Output `200`: yangilangan `Product`.

`costTemplate` ni ham shu yerda o'zgartirish mumkin (`GET /cost-templates` dagi `id`, yoki `null`). Noma'lum `id` → `400 VALIDATION_ERROR`. Tur qo'lda o'zgartirilsa, AI shu mahsulot uchun yozgan savollar o'rniga tanlangan tur savollari so'raladi va savollar boshidan boshlanadi (yozilgan xarajatlar o'chmaydi).

### Mahsulot turi va savollar (2026-12-03)

`Product` da yangi maydon: `"costTemplate": "bakery" | null` — faoliyat turi (non va qandolat, sement ishlab chiqarish, kiyim savdosi, elektr energiyasi va h.k., jami 24 ta). Backend uni mahsulot nomidan aniqlaydi; chat savollari shunga qarab beriladi.

Savollar qayerdan keladi:

1. **AI topadi.** Mahsulot yaratilganda model aynan shu mahsulot uchun 3–8 ta xarajat nomini topadi (asal uchun: asalari oilasi, shakar, banka); backend har biridan savol tuzadi (`«Мука»: сколько сумов уходит на единицу товара?`). Hozir faqat rus tilida yoqilgan (`Accept-Language: ru`): lokal model o'zbekcha nomlarni sifatsiz yozadi, shuning uchun o'zbekchada 2-band ishlaydi. Savollar yaratilgan tilda qoladi.
2. **Tur shabloni.** Model javob bermasa, shu tur uchun tayyor savollar so'raladi (uch tilda).
3. **Umumiy ro'yxat.** Yuqoridagilar qamramagan xarajatlar (ijara, soliq, yetkazib berish) har doim oxirida so'raladi.

Savolni har doim backend beradi va javobni o'zi yozib boradi; chat hodisalari (3-bo'lim) o'zgarmagan. Bu rejim server sozlamasiga bog'liq (`CHAT_MODE`); o'chiq bo'lsa `costTemplate` har doim `null` va suhbat avvalgidek ishlaydi.

#### `GET /cost-templates`

Turlar ro'yxati (foydalanuvchi turni qo'lda tuzatishi uchun).

```json
{ "templates": [{ "id": "bakery", "name": "Non va qandolat", "businessType": "production" }] }
```

#### `GET /products/:id/questions`

Savollar bo'yicha holat — progress chizig'i uchun. Faqat majburiy savollar sanaladi.

```json
{
  "template": { "id": "bakery", "name": "Non va qandolat", "businessType": "production" },
  "generatedByAi": true,
  "answered": 3,
  "total": 8,
  "current": { "key": "q4", "name": "Упаковка", "question": "«Упаковка»: сколько сумов уходит на единицу товара?", "hint": "Разделите месячный расход на количество, проданное за месяц, — получится сумма на единицу." }
}
```

`template: null` — mahsulot hech bir turga tushmadi. `current: null` — barcha majburiy savollar yopilgan. O'lchov birligi va oylik hajm savollari bu hisobga kirmaydi (ular `Product.unit` va `monthlyVolume` da ko'rinadi). Har chat javobidan (`done` hodisasi) keyin qayta so'rang.

Foydalanuvchi javobi misollari, backend hammasini tushunadi: `45 ming`, `1,2 mln`, `yo'q` (bunday xarajat yo'q), `bilmayman` (maslahat va bor bo'lsa rasmiy narx qaytadi), `250 gramm, kilosi 7500` (summani backend o'zi hisoblaydi: 1 875 so'm).

---

## 3. Suhbat

### `POST /products/:id/chat` — SSE oqim

Input:

```json
{ "message": "Xomashyoga 45 ming ketadi" }
```

`message`: 1–2000 belgi. Noto'g'ri bo'lsa oqim ochilmaydi, oddiy JSON xato (`400`) qaytadi.

Foydalanuvchi checkbox kartasidagi takliflarni tasdiqlagandan keyin (`POST /costs/confirm` muvaffaqiyatli bo'lgach) `message` o'rniga hodisa yuboriladi. Shunda AI o'zi davom etib keyingi savolni beradi, foydalanuvchi xabari saqlanmaydi va ko'rsatilmaydi:

```json
{ "event": "costs_confirmed" }
```

`message` va `event` dan faqat bittasi yuboriladi.

Javob: `Content-Type: text/event-stream`. Har hodisa `event:` va `data:` (JSON) qatorlaridan iborat, hodisalar bo'sh qator bilan ajratiladi.

| `event` | `data` | Frontend nima qiladi |
|---|---|---|
| `token` | `{ "text": "Rahmat, " }` | Matnni joriy xabar pufagiga qo'shadi |
| `reset` | `{}` | Joriy xabar pufagidagi matnni tozalaydi: shu paytgacha kelgan matn javob emas edi, haqiqiy javob keyin keladi |
| `activity` | `{ "kind": "web" }` | AI hali yozmayapti, lekin ishlayapti: kutish belgisida shu qadam nomini ko'rsatadi. `kind`: `web` (internetdan narx qidiryapti), `reference` (rasmiy narxlarni tekshiryapti), `suggest` (xarajatlar ro'yxatini tayyorlayapti), `calc` (tannarxni hisoblayapti), `save` (aytilganini yozib olyapti), `market` (bozor tahlilini boshlayapti). Ixtiyoriy: e'tiborsiz qoldirilsa oddiy "o'ylayapman" belgisi qoladi |
| `cost_added` | `{ "cost": Cost }` | Xarajatlar ro'yxatiga qo'shadi, `GET /calculation` ni yangilaydi |
| `suggestions` | `{ "items": Cost[] }` | Checkbox kartasini ko'rsatadi |
| `product_updated` | `{ "product": Product }` | Mahsulot ma'lumotini yangilaydi |
| `stage` | `{ "stage": "ready_for_market" }` | "Bozorni tahlil qilish" tugmasini ajratib ko'rsatadi |
| `market_started` | `{ "jobId": "job_..." }` | Kutish ekraniga o'tadi, vazifani kuzatadi |
| `market_preview` | `{ "found": 14, "stats": { "min", "median", "average", "max", "count" }, "offers": [{ "title", "shop", "site", "price", "url" }] }` | AI mahsulotni internetdan tekshirdi: chat ichida "Internetdan topildi" kartasini ko'rsatadi (narx oralig'i va havolali 12 tagacha e'lon). Ixtiyoriy: e'tiborsiz qoldirilsa ham AI natijani matnda aytadi |
| `done` | `{ "messageId": "msg_..." }` | Oqim tugadi, inputni ochadi |
| `error` | `{ "code": "AI_UNAVAILABLE", "message": "..." }` | Xabarni ko'rsatadi, "Qayta yuborish" tugmasi. `error` dan keyin `done` kelmaydi |

Namuna (`fixtures/chat-stream.txt` da to'liq suhbat bor):

```
event: cost_added
data: {"cost":{"id":"cst_1v6pmxdhbofq7","name":"Tovarning xarid narxi","category":"material","type":"variable","amount":45000,"per":"unit","batchSize":null,"source":"ai","status":"confirmed","hint":null}}

event: token
data: {"text":"Rahmat, yozib oldim: Tovarning xarid narxi — 45 000 so'm. "}

event: done
data: {"messageId":"msg_2vn0tw68ze02j"}
```

O'qish (`EventSource` POST ni qo'llamaydi, `fetch` ishlating):

```js
async function sendMessage(productId, message, onEvent) {
  const response = await fetch(`${API}/products/${productId}/chat`, { method: 'POST', headers, body: JSON.stringify({ message }) });
  if (!response.ok) throw (await response.json()).error;

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const blocks = buffer.split('\n\n');
    buffer = blocks.pop();
    for (const block of blocks) {
      const event = /^event: (.*)$/m.exec(block)?.[1];
      const data = /^data: (.*)$/m.exec(block)?.[1];
      if (event && data) onEvent(event, JSON.parse(data));
    }
  }
}
```

Chat qanday ishlaydi:

- AI muloyim ohangda, bittadan savol beradi va faqat xarajat, tannarx va narx mavzusida gaplashadi. Boshqa mavzudagi savolga qisqa rad javobi berib, navbatdagi savolga qaytadi.
- AI kaliti sozlanmagan yoki AI xizmati ishlamay qolgan bo'lsa, backend avtomatik ravishda qoidaga asoslangan zaxira rejimiga o'tadi. Hodisalar va format o'zgarmaydi, frontend farqni sezmaydi.
- Foydalanuvchi summani bilmasa, AI taxminiy summalar bilan taklif (`suggestions`) beradi. Taklif tasdiqlanmaguncha hisobga kirmaydi.

### `GET /products/:id/messages`

Sahifa yangilanganda suhbatni tiklash uchun. Output `200`:

```json
{
  "messages": [
    { "id": "msg_1", "role": "assistant", "content": "Mahsulotingizni qanday o'lchovda sotasiz?", "createdAt": "2026-11-14T21:01:20.000Z" },
    { "id": "msg_2", "role": "user", "content": "dona", "createdAt": "2026-11-14T21:01:31.000Z" }
  ]
}
```

---

## 4. Xarajatlar

### `Cost` obyekti

```json
{
  "id": "cst_2wypb1dhtuje4",
  "name": "Yetkazib berish",
  "category": "logistics",
  "type": "variable",
  "amount": 600000,
  "per": "batch",
  "batchSize": 200,
  "source": "user",
  "status": "confirmed",
  "hint": null
}
```

| Maydon | Qiymatlar |
|---|---|
| `category` | `material`, `packaging`, `labor`, `logistics`, `rent`, `utilities`, `marketing`, `equipment`, `tax`, `commission`, `other` |
| `type` | `variable` (mahsulotga bog'liq) / `fixed` (oylik doimiy) |
| `per` | `unit` (1 donaga), `batch` (partiyaga — `batchSize` majburiy), `month` (oyiga) |
| `source` | `user` (qo'lda), `ai` (chat orqali), `file` (fayldan) |
| `status` | `suggested` (taklif, hisobga kirmaydi), `confirmed` (hisobda) |
| `hint` | Taklif nima uchun berilgani (checkbox ostida ko'rsatish uchun) yoki `null` |

Qoida: `type: "fixed"` faqat `per: "month"` bilan, `type: "variable"` faqat `unit` yoki `batch` bilan. Aks holda `400`.

### `GET /products/:id/costs`

Output `200`:

```json
{
  "confirmed": [Cost, Cost],
  "suggested": [Cost],
  "missingCategories": ["labor", "tax"]
}
```

`missingCategories` — hali so'ralmagan majburiy kategoriyalar. Bo'sh bo'lganda (va birlik, oylik hajm kiritilgan, kutilayotgan taklif yo'q bo'lsa) mahsulot `ready_for_market` bosqichiga o'tadi.

### `POST /products/:id/costs` — qo'lda qo'shish

Input:

```json
{ "name": "Quti", "category": "packaging", "type": "variable", "amount": 6000, "per": "unit" }
```

Partiya uchun: `{ "name": "Yetkazish", "category": "logistics", "type": "variable", "amount": 600000, "per": "batch", "batchSize": 200 }`

Output `201`: `Cost` (`source: "user"`, `status: "confirmed"`).

### `POST /products/:id/costs/confirm` — checkboxlarni tasdiqlash

Input:

```json
{
  "items": [
    { "id": "cst_4", "accepted": true, "amount": 12000 },
    { "id": "cst_5", "accepted": true },
    { "id": "cst_6", "accepted": false }
  ]
}
```

`amount` ixtiyoriy: foydalanuvchi taklif qilingan summani tuzatgan bo'lsa. `accepted: false` — taklif rad etiladi va ro'yxatdan yo'qoladi.

Output `200`: `GET /products/:id/costs` bilan bir xil. Begona `id` bo'lsa `404 COST_NOT_FOUND`.

### `POST /products/:id/costs/skip` — "bunday xarajatim yo'q"

Input: `{ "category": "marketing" }`. Output `200`: `GET /products/:id/costs` bilan bir xil (kategoriya `missingCategories` dan chiqadi).

### `PATCH /costs/:costId`

Input: o'zgaradigan maydonlar (`name`, `category`, `type`, `amount`, `per`, `batchSize`), masalan `{ "amount": 7000 }`. Output `200`: `Cost`.

### `DELETE /costs/:costId`

Output `204` (tanasiz).

---

## 5. Hisoblash

### `GET /products/:id/calculation`

Faqat `confirmed` xarajatlar hisobga olinadi. Output `200`:

```json
{
  "unitCost": 58000,
  "variablePerUnit": 48000,
  "fixedPerUnit": 10000,
  "fixedPerMonth": 2000000,
  "monthlyVolume": 200,
  "breakdown": [
    { "category": "material", "amountPerUnit": 45000, "percent": 77.6, "label": "Xomashyo" },
    { "category": "rent", "amountPerUnit": 10000, "percent": 17.2, "label": "Ijara" },
    { "category": "logistics", "amountPerUnit": 3000, "percent": 5.2, "label": "Logistika" }
  ],
  "rates": { "taxPercent": 0, "commissionPercent": 0, "defectPercent": 0 },
  "warnings": [{ "code": "NO_LABOR_COST", "message": "O'z mehnatingiz narxi kiritilmagan" }]
}
```

- `unitCost` — 1 dona tannarx. `breakdown` — diagramma uchun, kattadan kichikka tartiblangan.
- `monthlyVolume: null` bo'lsa doimiy xarajatlar donaga bo'linmaydi va `NO_MONTHLY_VOLUME` ogohlantirishi chiqadi.
- `warnings` kodlari: `NO_COSTS`, `NO_LABOR_COST`, `NO_LOGISTICS_COST`, `NO_MONTHLY_VOLUME`.

---

## 6. Bozor tahlili

### `POST /products/:id/market/analyze`

Input: yo'q. Kamida bitta tasdiqlangan xarajat bo'lishi kerak, aks holda `409 MARKET_NOT_READY`.

Output `202`:

```json
{ "jobId": "job_3ubqxjmq02jby", "status": "done" }
```

- `status: "done"` — narxlar bazada tayyor edi, darhol `GET /report` ni chaqiring.
- `status: "queued"` — jonli qidiruv boshlandi (odatda 10–40 soniya, eng ko'pi 75): internet qidiruvi, OLX va Telegram kanallar. Vazifani kuzating.

Chat orqali boshlansa (`market_started` hodisasi), bu endpointni chaqirish shart emas.

### `GET /jobs/:jobId`

Har 1–1,5 soniyada so'rang. Output `200`:

```json
{ "id": "job_3ubqxjmq02jby", "type": "market", "status": "running", "progress": 45, "step": "E'lonlardan narxlar ajratilmoqda", "found": 61 }
```

| Maydon | Izoh |
|---|---|
| `type` | `market` yoki `upload` |
| `status` | `queued` → `running` → `done` yoki `failed` |
| `progress` | 0–100, progress bar uchun |
| `step` | Foydalanuvchiga ko'rsatiladigan matn (tanlangan tilda) |
| `found` | Topilgan e'lonlar (yoki fayldan o'qilgan xarajatlar) soni |
| `error` | Faqat `failed` holatida |

### `GET /jobs/:jobId/stream` — SSE (so'rab turish o'rniga)

Holat o'zgarganda `progress` hodisasi, oxirida `done` yoki `failed` keladi. `data` — yuqoridagi obyekt.

### `GET /products/:id/market`

Output `200`:

```json
{
  "status": "ready",
  "stats": { "min": 5000, "median": 90000, "average": 110215, "max": 332800, "count": 54 },
  "shops": [
    {
      "rank": 1,
      "name": "Optim 1chi qo'l",
      "title": "2-3 yosh futbolka",
      "price": 5000,
      "unit": null,
      "source": "telegram",
      "sourceName": "@qoqon_ishlab_chiqarish_bozor",
      "url": "https://t.me/Qoqon_ishlab_chiqarish_bozor/56644",
      "collectedAt": "2026-11-14T21:01:09.477Z",
      "brand": "Samsung",
      "condition": "new",
      "details": "8/256 GB, qora",
      "isYou": false
    },
    { "rank": 27, "name": "Siz", "price": 87500, "isYou": true }
  ],
  "basis": {
    "found": 34,
    "counted": 20,
    "excluded": { "duplicate": 4, "unit": 0, "used": 10, "outlier": 0, "costBand": 0 },
    "sources": [{ "name": "OLX", "count": 15 }, { "name": "asaxiy.uz", "count": 4 }, { "name": "@asaxiyuz", "count": 1 }],
    "text": "O'rtacha narx 20 ta e'londan hisoblandi (OLX 15, asaxiy.uz 4, @asaxiyuz 1). 14 ta e'lon hisobga olinmadi: takror, ishlatilgan yoki narxi bozordan keskin farq qiladiganlar."
  },
  "official": null,
  "brands": [{ "name": "Samsung", "min": 4800000, "median": 5000000, "average": 4973333, "max": 5120000, "count": 3 }],
  "excluded": [
    { "rank": 1, "name": "Sotuvchi", "title": "Samsung A55 ideal", "price": 2500000, "sourceName": "olx.uz", "url": "https://...", "condition": "used", "isYou": false, "reason": "used", "reasonText": "Ishlatilgan mahsulot" }
  ],
  "collectedFrom": "2026-11-14T21:01:09.323Z",
  "collectedTo": "2026-11-14T21:01:09.502Z"
}
```

| `status` | Ma'nosi | `stats` | `shops` |
|---|---|---|---|
| `not_started` | Tahlil hali boshlanmagan | `null` | `[]` |
| `collecting` | Jonli qidiruv ketmoqda | `null` | `[]` |
| `ready` | Narxlar tayyor | to'ldirilgan | to'ldirilgan |
| `insufficient` | 3 tadan kam e'lon topildi | `null` | `[]` |

- `shops` narx bo'yicha o'sish tartibida. `isYou: true` qatori — tavsiya narx bilan sizning o'rningiz (faqat `rank`, `name`, `price`, `isYou` maydonlari bor).
- `source`: `telegram` yoki `site`. `url` — e'lonning o'ziga havola. Internet qidiruvidan topilgan e'lonlarda `sourceName` sayt nomi (`asaxiy.uz`, `texnomart.uz`, ...).
- `brand`, `condition` (`new` / `used` / `null`), `details` (model, o'lcham, hajm, rang) — e'londa yozilgan bo'lsa to'ldiriladi, aks holda `null`. Jadvalda alohida ustun qilib ko'rsating.
- **`basis` — o'rtacha narx nimaga asoslangani.** `text` ni statistikaning ostida ko'rsating (tanlangan tilda tayyor gap). `found` — jami topilgan, `counted` — hisobga olingan, `excluded` — nega olinmagani bo'yicha sonlar, `sources` — qaysi manbadan nechta.
- **`brands`** — hisobga olingan e'lonlar brend bo'yicha: har brendning eng past, o'rta va eng yuqori narxi. "Brendlar bo'yicha narx" jadvali yoki diagrammasi uchun. Brend yozilmagan mahsulotlarda `[]`.
- **`official`** — Statistika qo'mitasining rasmiy o'rtacha chakana narxi, agar qo'mita aynan shu mahsulotni kuzatsa (guruch, un, shakar, go'sht, tuxum, yog' va boshqa asosiy mahsulotlar); aks holda `null`. Bozor holatidan qat'i nazar keladi (`status` = `insufficient` bo'lsa ham). Namuna: `{ "name": "Guruch", "price": 14999, "unit": "kg", "region": "", "date": "2026-11-11", "comparable": 14999, "source": "narx.stat.uz", "text": "Rasmiy o'rtacha chakana narx: Guruch 14 999 so'm / kg (Statistika qo'mitasi, 2026-11-11)." }`. `comparable` — shu narx foydalanuvchi sotadigan o'lchov birligida (o'lchovlar bir-biriga o'tmasa `null`). Alohida blokda ko'rsating: bu e'lon emas, davlat statistikasi.
- **O'lchov birligi** — hamma narx mahsulot sotiladigan birlikka keltiriladi (`product.unit`): 50 kg qop 36 000 so'm bo'lsa va mahsulot kg da sotilsa, `price` = 720 bo'ladi, e'londagi asl narx `listedPrice` da (36 000), e'lon birligi `unit` da ("50 kg"). `listedPrice` bor qatorda narx ostiga "e'londa: 36 000 / 50 kg" deb yozing. Boshqa narsani o'lchaydigan birlikdagi e'lonlar (dona sotiladigan mahsulotga kg narxi) hisobga olinmaydi (`reason` = `unit`).
- **`excluded`** — topilgan, lekin hisobga olinmagan e'lonlar; har birida `reason` (`duplicate`, `unit`, `used`, `outlier`, `cost_band`) va tayyor `reasonText`. "Hisobga olinmagan e'lonlar" degan yig'iladigan ro'yxatda ko'rsating: foydalanuvchi hamma topilganni ko'radi va nega chiqarilganini biladi.
- Ishlatilgan (b/u) mahsulotlar yangilaridan alohida bozor: yangi e'lonlar 3 tadan ko'p bo'lsa, ishlatilganlar `excluded` ga o'tadi.
- Bu **sotuv narxlari** (raqobatchi tannarxini bilib bo'lmaydi). Ulgurji narxlar va bozordan keskin chetga chiqqan narxlar jadvalga kiritilmaydi.

---

## 7. Yakuniy hisobot

### `GET /products/:id/report`

Natija ekrani uchun hammasi bitta so'rovda. Bozor tahlilisiz ham ishlaydi. Output `200`:

```json
{
  "product": Product,
  "calculation": { "...": "5-bo'limdagi obyekt" },
  "market": { "...": "6-bo'limdagi obyekt" },
  "recommendation": {
    "price": 87500,
    "marginPercent": 33.7,
    "profitPerUnit": 29500,
    "profitPerMonth": 5900000,
    "breakEvenVolume": 51,
    "position": "average",
    "cheaperThanPercent": 52,
    "summary": "Bozorda o'rtacha narx 90 000 so'm. 87 500 so'mdan sotsangiz, donasiga 29 500 so'm, oyiga 5 900 000 so'm foyda qoladi."
  },
  "scenarios": [
    { "label": "Arzon", "price": 64500, "marginPercent": 10.1, "profitPerUnit": 6500, "profitPerMonth": 1300000, "breakEvenVolume": 122, "isLoss": false, "cheaperThanPercent": 63 },
    { "label": "Tavsiya", "price": 87500, "marginPercent": 33.7, "profitPerUnit": 29500, "profitPerMonth": 5900000, "breakEvenVolume": 51, "isLoss": false, "cheaperThanPercent": 52 },
    { "label": "Bozor o'rtachasi", "price": 90000, "marginPercent": 35.6, "profitPerUnit": 32000, "profitPerMonth": 6400000, "breakEvenVolume": 48, "isLoss": false, "cheaperThanPercent": 48 },
    { "label": "Premium", "price": 211000, "marginPercent": 72.5, "profitPerUnit": 153000, "profitPerMonth": 30600000, "breakEvenVolume": 13, "isLoss": false, "cheaperThanPercent": 15 }
  ],
  "warnings": []
}
```

Hisobotda yana ikkita maydon bor. Ikkalasini dastur hisoblaydi (AI emas), matnlar tanlangan tilda tayyor keladi:

```json
{
  "verdict": {
    "status": "profitable",
    "basis": "market",
    "price": 4061400,
    "marginPercent": 21.2,
    "profitPerUnit": 861400,
    "profitPerMonth": 17228000,
    "offers": 40,
    "title": "Foydali",
    "text": "Bozorning odatdagi narxi 4 061 400 so'm. Shu narxda har bir sotuvdan 861 400 so'm, oyiga 17 228 000 so'm qoladi (marja 21.2%)."
  },
  "levers": [
    { "kind": "cut_cost", "gainPerMonth": 6400000, "text": "Eng katta xarajatingiz: Xomashyo (tannarxning 100%). Uni 10% arzonlashtirsangiz, har bir donadan 320 000 so'm, oyiga 6 400 000 so'm ko'proq qoladi." }
  ]
}
```

| Maydon | Izoh |
|---|---|
| `verdict.status` | `profitable` (marja 15% va undan yuqori), `thin` (0–15%), `loss` (manfiy). Bozorning odatdagi narxida (median) hisoblanadi |
| `verdict.basis` | `market`: bozor mediani bo'yicha; `recommended`: bozor ma'lumoti yetarli emas, tavsiya narx bo'yicha (`offers` = `null`) |
| `verdict.title`, `verdict.text` | Ekranning eng tepasida ko'rsatiladi: sarlavha va bir-ikki gapli izoh |
| `levers[].kind` | `min_price` (zarar qilmaslik uchun eng past narx), `cut_cost` (eng katta xarajatni 10% kamaytirish), `more_volume` (25% ko'proq sotish), `break_even` (zararsizlik hajmi) |
| `levers[].gainPerMonth` | Shu qadam oyiga qancha qo'shimcha foyda berishi; bitta raqam bilan aytib bo'lmasa `null` |

Xarajat kiritilmagan bo'lsa `verdict` = `null`, `levers` = `[]`.


`recommendation`:

| Maydon | Izoh |
|---|---|
| `price` | Tavsiya narx. Bozor bor bo'lsa — o'rtacha narxdan biroz past; har doim tannarxdan kamida 10% marja bilan yuqori |
| `marginPercent` | Narxning necha foizi foyda |
| `profitPerUnit`, `profitPerMonth` | Soliq va komissiyadan keyingi sof foyda. `profitPerMonth` oylik hajm noma'lum bo'lsa `null` |
| `breakEvenVolume` | Zararsiz ishlash uchun oyiga nechta sotish kerak. Bu narxda qoplab bo'lmasa `null` |
| `position` | `below_min`, `below_average`, `average`, `above_average`, `above_max`; bozor yo'q bo'lsa `null` |
| `cheaperThanPercent` | Raqobatchilarning necha foizi sizdan qimmat sotadi; bozor yo'q bo'lsa `null` |
| `summary` | Foydalanuvchiga ko'rsatiladigan tayyor xulosa matni |

Maxsus holatlar:

- **Xarajat kiritilmagan:** `recommendation: null`, `scenarios: []`.
- **Bozor topilmagan:** `market.status: "insufficient"`, `warnings` da `MARKET_INSUFFICIENT`, narx faqat tannarx asosida, stsenariylar uchta: Arzon, Tavsiya, Premium.
- **Tannarx bozordan yuqori:** `warnings` da `COST_ABOVE_MARKET`; bozor narxidagi stsenariylarda `isLoss: true` (qizil bilan ko'rsating).
- Bir xil narxga tushgan stsenariylar birlashtiriladi, shuning uchun soni 2–4 ta bo'lishi mumkin.

`warnings` kodlari: `MARKET_INSUFFICIENT`, `COST_ABOVE_MARKET`.

### `POST /products/:id/price-check` — narx slayderi uchun

Tez endpoint (AI chaqirilmaydi, ~30 ms). Slayder surilganda 150–200 ms debounce bilan chaqiring.

Input: `{ "price": 95000 }`. Output `200`:

```json
{
  "price": 95000,
  "marginPercent": 38.9,
  "profitPerUnit": 37000,
  "profitPerMonth": 7400000,
  "breakEvenVolume": 43,
  "isLoss": false,
  "position": "above_average",
  "cheaperThanPercent": 46,
  "rank": 30
}
```

`rank` — bu narx bilan do'konlar jadvalidagi o'rin. Bozor ma'lumoti bo'lmasa `position`, `cheaperThanPercent`, `rank` — `null`.

---

## Bozor kuzatuvi (2026-12-03)

O'zbekistonda keng tarqalgan 499 ta mahsulot va xizmatning oyma-oy narxlari. Har bir kirgan foydalanuvchi ko'ra oladi. Bu yerda **hech bir sotuvchining nomi chiqmaydi**: faqat eng past, median va eng yuqori narx hamda rasmiy narx. Hozircha ma'lumot mock; API o'zgarmaydi.

Nom va birlik `Accept-Language` tilida keladi. Narxlar so'mda, butun son.

### `GET /monitoring/categories`

```json
{ "categories": [ { "id": "bread", "name": "Non va un mahsulotlari", "products": 19 } ] }
```

25 ta kategoriya, katalog tartibida.

### `GET /monitoring/products`

Parametrlar (hammasi ixtiyoriy): `q` — nom bo'yicha qidiruv (uch tilning istalganida), `category` — kategoriya `id` si, `priceBasis` — `tariff` yoki `statistics`, `page` (1 dan), `pageSize` (standart 50, ko'pi bilan 100).

```json
{
  "total": 499, "page": 1, "pageSize": 50, "month": "2026-12",
  "products": [
    {
      "id": "tandir-non", "name": "Tandir non", "unit": "dona", "category": "bread", "priceBasis": "statistics",
      "price": { "min": 4210, "median": 4340, "max": 4460, "sellers": 3 },
      "officialPrice": 4470,
      "changePercent": 0
    }
  ]
}
```

| Maydon | Ma'nosi |
|---|---|
| `month` | Narxlar qaysi oyga tegishli (eng oxirgi oy) |
| `price` | Shu oydagi eng past, median, eng yuqori narx va sotuvchilar soni. **`null` bo'lishi mumkin** (pastga qarang) |
| `priceBasis` | `tariff` — davlat belgilagan tarif; `statistics` — davlat e'lon qiladigan o'rtacha narx; `null` — rasmiy narx yo'q |
| `officialPrice` | Rasmiy narx yoki `null` |
| `changePercent` | Median narxning oldingi oyga nisbatan o'zgarishi, foizda; solishtirib bo'lmasa `null` |

**Bozor raqamlari kimdan olinadi.** Faqat nomsiz tadbirkorlar narxidan; monopolist narxi bu yerga umuman kirmaydi. Biror oyda mahsulotni 3 tadan kam tadbirkor sotgan bo'lsa, raqam ko'rsatilmaydi (aks holda bu bitta sotuvchining o'z narxi bo'lib qolardi): ro'yxatda `price: null`, `changePercent: null`. Tarifli mahsulotlarda (gaz, elektr, suv va h.k.) doim shunday — ularda faqat `officialPrice` (tarif) ko'rsating:

```json
{ "id": "tabiiy-gaz-aholi-1-m3", "name": "Tabiiy gaz aholi 1 m3", "unit": "m3", "category": "utilities", "priceBasis": "tariff", "price": null, "officialPrice": 1500, "changePercent": null }
```

### `GET /monitoring/products/:id`

Parametr: `months` — nechta oxirgi oy, 1 dan 24 gacha, standart 4.

```json
{
  "product": { "id": "kartoshka-1-kg", "name": "Kartoshka 1 kg", "unit": "kg", "category": "produce", "priceBasis": "statistics" },
  "months": [
    { "month": "2026-09", "min": 4630, "median": 4770, "max": 5140, "average": 4794, "sellers": 5, "officialPrice": 4730 },
    { "month": "2026-10", "min": 4780, "median": 4980, "max": 5450, "average": 5018, "sellers": 5, "officialPrice": 4970 }
  ]
}
```

- Raqam yo'q oyda `min`, `median`, `max`, `average` — `null`, `sellers` — `0`; `officialPrice` ham `null` bo'lishi mumkin. Grafikda bunday nuqtani chizmang (chiziq uzilsin), nol deb ko'rsatmang.
- So'ralganidan kam oy qaytishi mumkin: ma'lumot 12 oylik bo'lsa, `months=24` ham 12 ta oy beradi. Oylar sonini javobdagi massiv uzunligidan oling.
- Oxirgi oy — yetarlicha sotuvchi hisobot bergan eng so'nggi oy.

Diagramma uchun: X o'qida oylar, median chiziq, `min`–`max` oralig'i yarim shaffof soha, rasmiy narx punktir chiziq. Topilmasa `404 MONITORED_PRODUCT_NOT_FOUND`; noto'g'ri parametr `400 VALIDATION_ERROR`.

## Solishtirish: mahsulot, bozor va rasmiy narx (2026-12-03)

Tadbirkorning mahsuloti kuzatuvdagi mahsulotlardan biriga ("benchmark") bog'lanadi va u bilan oyma-oy
solishtiriladi. Bu yerda AI chaqirilmaydi: faqat hisob, shuning uchun javob tez va bepul. Hamma endpoint
`Authorization: Bearer` talab qiladi, mahsulot faqat egasiga ochiq (boshqaniki — 404).

### `GET /products/:id/comparison?months=4`

`months` — 1..24, ko'rsatilmasa 4 (boshqa qiymat — 400).

```json
{
  "product": { "id": "prd_…", "name": "Tandir non", "unit": null, "monthlyVolume": 1000 },
  "benchmark": { "id": "tandir-non", "name": "Tandir non", "unit": "dona", "category": "bread", "priceBasis": "statistics", "source": "auto" },
  "months": ["2026-09", "2026-10", "2026-11", "2026-12"],
  "market":   [{ "min": 4090, "median": 4150, "max": 4210, "sellers": 3 }, null, …],
  "official": [4270, 4340, 4410, 4470],
  "cost": {
    "unitCost": 3300, "productionCost": 3000, "periodExpenses": 200, "financialExpenses": 0,
    "fullCost": 3200, "excludedPerUnit": 100,
    "groups": [{ "group": "production_material", "label": "Moddiy xarajatlar", "amountPerUnit": 2400, "percent": 75 }, …],
    "excluded": [{ "name": "Jarima", "point": "2.3.15.13", "amountPerUnit": 100 }]
  },
  "breakEvenPrice": 3300,
  "rows": [
    { "key": "BREAK_EVEN", "label": "Zararsiz narx", "price": 3300, "marginPercent": 0, "profitPerUnit": 0, "profitPerMonth": 0,
      "breakEvenVolume": null, "isLoss": false, "vsMarketPercent": -24, "vsOfficialPercent": -26.2, "profitabilityPercent": 3.1 },
    { "key": "SCENARIO_RECOMMENDED", "label": "Tavsiya", "price": 4200, "marginPercent": 21.4, "profitPerUnit": 900, "profitPerMonth": 900000, … },
    { "key": "SCENARIO_MARKET", … }, { "key": "SCENARIO_PREMIUM", … },
    { "key": "OFFICIAL", "label": "Rasmiy narx", "price": 4470, "vsOfficialPercent": 0, … }
  ],
  "curve": [{ "price": 2800, "profitPerUnit": -500, "marginPercent": -17.9, "profitPerMonth": -500000, "isLoss": true }, …],
  "recommendation": { "key": "SCENARIO_RECOMMENDED", "price": 4200, "basis": "market", "profitPerUnit": 900, "profitPerMonth": 900000,
    "marginPercent": 21.4, "vsMarketPercent": -3.2, "vsOfficialPercent": -6, "profitabilityPercent": 31.3,
    "label": "Tavsiya", "summary": "Tavsiya etilgan narx bozordagi o'rtacha narxdan biroz past: …" },
  "legal": { "applies": false, "justifiedCost": 3200, "netProfitPerUnit": 1000, "profitabilityPercent": 31.3, "signals": [] },
  "warnings": []
}
```

| Maydon | Ma'nosi |
|---|---|
| `benchmark` | Solishtirilayotgan kuzatuv mahsuloti. `source`: `auto` (nomi bo'yicha topilgan) yoki `manual` (foydalanuvchi tanlagan). Topilmasa `null` va `warnings` da `BENCHMARK_NOT_FOUND` — foydalanuvchiga `/monitoring/products` dan tanlashni taklif qiling |
| `months`, `market`, `official` | Uchalasi bir xil uzunlikda — chiziqli grafik uchun. `market[i]` — nomsiz sotuvchilar narxi (min/mediana/max); 3 tadan kam sotuvchi bo'lsa `null` (aynan 3 ta bo'lganda min va max — kimningdir narxi, lekin kimniki ekani ko'rsatilmaydi). `official[i]` — rasmiy narx (tarif yoki statistik o'rtacha) yoki `null` |
| `cost` | Tannarx tarkibi VM 54-son qaror guruhlari bo'yicha (doiraviy diagramma). `fullCost` = ishlab chiqarish + davr + moliyaviy xarajatlar. `excluded` — tannarxga kiritilmaydigan xarajatlar (jarima, penya), `point` — qaror bandi |
| `rows` | Narxlar jadvali, narx o'sishi tartibida. `key`: `BREAK_EVEN`, `SCENARIO_CHEAP`, `SCENARIO_RECOMMENDED`, `SCENARIO_MARKET`, `SCENARIO_PREMIUM`, `OFFICIAL`. `vsMarketPercent` / `vsOfficialPercent` — bozor medianasi / rasmiy narxdan necha foiz farq (manfiy — arzon), ma'lumot bo'lmasa `null`. `profitabilityPercent` — rentabellik (VM 722: sof foyda ÷ asosli xarajat) |
| `curve` | Foyda egri chizig'i: 13 tagacha nuqta (juda arzon mahsulotda kamroq), zarardan foydagacha. `isLoss: true` nuqtalarni qizil bo'yang |
| `recommendation` | Tavsiya narx. `basis`: `market` (bozorga qarab), `cost` (bozor ma'lumoti yo'q, tannarx + ustama), `tariff` (monopolist uchun davlat tarifi). `summary` — tayyor izoh matni |
| `legal` | VM 722 bo'yicha tekshiruv. `applies: false` — oddiy tadbirkor, qaror unga tegishli emas (`signals` bo'sh). Tasdiqlangan monopolist uchun `signals` to'ladi (pastda) |
| `warnings` | `[{ code, message }]`: `BENCHMARK_NOT_FOUND`, `BENCHMARK_UNIT_DIFFERS` (o'lchov birligi boshqa — solishtirish taxminiy), `BENCHMARK_MARKET_THIN` (bozor ma'lumoti kam), `COST_ABOVE_MARKET`, `COST_ABOVE_TARIFF`, `RATES_TOO_HIGH` (soliq va komissiya shunchalik balandki, hech bir narx qoplamaydi — `rows` bo'sh, `recommendation: null`) |

Xarajat hali kiritilmagan bo'lsa: `rows: []`, `curve: []`, `breakEvenPrice: null`, `recommendation: null`,
`legal: null` — lekin `market` va `official` baribir keladi (grafikni ko'rsatib, "avval xarajatlarni kiriting" deng).

`legal.signals[]` (faqat tasdiqlangan monopolist): `{ code, severity: "info"|"warning", clauses: ["722: 48", …], message, … }`

| `code` | Qachon | Qo'shimcha maydonlar |
|---|---|---|
| `LEGAL_DECLARATION_REQUIRED` | har doim: narx sotishdan oldin deklaratsiya qilinadi, o'zgarishi 15 kun oldin xabar qilinadi | — |
| `LEGAL_EXCLUDED_COSTS` | tannarxda qaror bo'yicha kiritilmaydigan xarajat bor | `amountPerUnit` |
| `LEGAL_ABOVE_TARIFF` | narx davlat tarifidan baland | `percent`, `unjustifiedIncomePerMonth`, `possibleFinePerMonth` |
| `LEGAL_ABOVE_AVERAGE` | narx statistik o'rtachadan 5% dan ko'p baland | `percent` |
| `LEGAL_BELOW_COST` | narx asosli tannarxdan past (monopol past narx belgisi) | — |

Bular **signal**, hukm emas: yakuniy bahoni vakolatli organ beradi. Ekranda shunday yozing.

### `POST /products/:id/comparison/check` — slayder uchun

So'rov: `{ "price": 4600 }`. Javob — jadvalning bitta qatori va shu narx uchun `legal`:

```json
{ "label": "Siz tanlagan narx", "price": 4600, "marginPercent": 28.3, "profitPerUnit": 1300, "profitPerMonth": 1300000,
  "breakEvenVolume": 0, "isLoss": false, "vsMarketPercent": 6, "vsOfficialPercent": 2.9, "profitabilityPercent": 43.8,
  "legal": { "applies": false, "justifiedCost": 3200, "netProfitPerUnit": 1400, "profitabilityPercent": 43.8, "signals": [] } }
```

Xarajat yo'q bo'lsa — 400 `NO_COSTS`. Har harakatda emas, 200–300 ms debounce bilan chaqiring.

### `PUT /products/:id/benchmark` va `DELETE /products/:id/benchmark`

`PUT` so'rovi: `{ "monitoredProductId": "tandir-non" }` — foydalanuvchi o'zi tanlaydi (`/monitoring/products` ro'yxatidan);
`null` — "hech narsa bilan solishtirma". Noma'lum id — 404 `MONITORED_PRODUCT_NOT_FOUND`.
`DELETE` — avtomatik tanlovga qaytadi. Ikkalasi ham yangilangan `GET …/comparison` javobini (4 oy) qaytaradi.

## 8. Fayl yuklash

### `POST /products/:id/upload`

Input: `multipart/form-data`, maydon nomi `file`. Turlari: `xlsx`, `csv`, `pdf`, `jpg`, `png`. Hajm: 10 MB gacha.

```js
const form = new FormData();
form.append('file', fileInput.files[0]);
// Content-Type ni qo'lda qo'ymang, brauzer o'zi belgilaydi
const { jobId } = await fetch(`${API}/products/${id}/upload`, { method: 'POST', headers: { Authorization: `Bearer ${tokens.accessToken}` }, body: form }).then((r) => r.json());
```

Output `202`: `{ "jobId": "job_...", "status": "queued" }`

Keyin `GET /jobs/:jobId` ni kuzating. `done` bo'lgach `GET /products/:id/costs` ni chaqiring: fayldan o'qilgan xarajatlar `suggested` ro'yxatida (`source: "file"`) chiqadi va odatdagi checkbox orqali tasdiqlanadi. `found` — nechta xarajat topilgani.

Eslatma: `xlsx` va `csv` AI siz ham o'qiladi. `pdf` va rasmlar uchun AI kaliti kerak; kalit bo'lmasa vazifa `failed` bo'ladi.

---

## 9. Xizmat endpointlari

- `GET /health` → `{ "status": "ok", "database": true, "redis": true, "ai": true, "aiProviders": [{ "name": "ollama", "ok": true }, { "name": "openrouter", "ok": true }] }`. `ai: false` — hech bir AI xizmati sozlanmagan, zaxira rejim ishlayapti. `aiProviders` — xizmatlar so'raladigan tartibda; `ok: false` — hozir javob bermayapti (masalan, lokal model turgan kompyuter o'chiq), so'rovlar keyingisiga o'tadi.
- `GET /docs` (prefikssiz: `http://localhost:4000/docs`) — Swagger.

---

## 10. Tavsiya etilgan oqim

1. **Kirish:** Google tugmasi → `POST /auth/google`. Tokenlarni saqlang. `onboardingRequired` bo'lsa → `POST /me/onboarding`. Keyingi ochilishlarda `GET /auth/me` (`greeting`, `examples`).
2. **Mahsulot:** foydalanuvchi nom yozadi → `POST /products` → `firstMessage` chatda chiqadi.
3. **Suhbat:** har xabar `POST /chat`. `cost_added` va `suggestions` hodisalarida o'ng paneldagi xarajatlar va tannarxni yangilang (`GET /calculation`).
4. **Checkbox kartasi:** `suggestions` kelganda ko'rsating. "Tasdiqlash" → `POST /costs/confirm`. Keyin foydalanuvchi suhbatni davom ettiradi.
5. **Bozor:** `stage: ready_for_market` kelganda tugmani ajratib ko'rsating. Tugma → `POST /market/analyze` (yoki foydalanuvchi chatda "ha" deydi → `market_started`).
6. **Kutish:** `status: "queued"` bo'lsa `GET /jobs/:id` bilan progress bar.
7. **Natija:** `GET /report` → tannarx diagrammasi, do'konlar jadvali (`isYou` qatorini ajrating), stsenariylar, `summary`. Slayder → `POST /price-check`.

## 11. `fixtures/` papkasi

Real API dan yozib olingan javoblar (mahsulot: "Futbolka", 54 ta real e'lon):

| Fayl | Endpoint |
|---|---|
| `sign-in.json` | `POST /auth/google` (tokenlar yashirilgan) |
| `me.json` | `GET /auth/me` |
| `product-created.json`, `product.json` | `POST /products`, `GET /products/:id` |
| `chat-stream.txt` | `POST /chat` — 5 ta xabarning SSE oqimi |
| `messages.json` | `GET /messages` |
| `cost-created.json`, `costs.json` | `POST /costs`, `GET /costs` |
| `calculation.json` | `GET /calculation` |
| `market-analyze.json`, `job.json` | `POST /market/analyze`, `GET /jobs/:id` |
| `market.json` | `GET /market` |
| `report.json` | `GET /report` |
| `price-check.json` | `POST /price-check` |
| `error-validation.json`, `error-not-found.json` | Xato namunalari |
