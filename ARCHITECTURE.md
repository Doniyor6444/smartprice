# SmartPrice AI — backend arxitekturasi

Bu hujjat yozilgan kodga mos (holat: 2026-11-15). Maqsad: API hech qachon qotmasin va AI adashtirmasin.

## 1. Umumiy ko'rinish

```
Frontend (React)
     │  HTTP + SSE
     ▼
┌──────────────┐    vazifa     ┌──────────────┐
│  api (Nest)  │ ────────────▶ │ worker (Nest)│
│  tez javob   │               │ og'ir ishlar │
└──────┬───────┘               └──────┬───────┘
       │                              │
       ▼                              ▼
  PostgreSQL ◀──────────────────── Redis (BullMQ navbati, foydalanuvchi keshi, limit)
                                      │
                    AI (OpenRouter), OLX, Telegram kanallar
```

- NestJS 11 + Fastify, TypeScript strict, Prisma 6, BullMQ, Zod.
- `api` va `worker` bitta kod bazasi, ikki kirish nuqtasi: `src/main.ts` va `src/worker.ts`.
- `RUN_WORKER_IN_API=true` bo'lsa vazifalar API jarayonining ichida ishlaydi (ishlab chiqish va testlar uchun bitta jarayon).

## 2. Nega qotmaydi

| Xavf | Yechim |
|---|---|
| AI javobi sekin | Chat SSE oqim bilan: matn kelishi bilan uzatiladi |
| E'lon yig'ish 5–40 s | Fon vazifasi (BullMQ). API darhol `jobId` qaytaradi |
| Bir xil mahsulot qayta so'raladi | Topilgan e'lonlar bazada saqlanadi; keyingi so'rov bazadan darhol javob oladi |
| AI ishlamay qoldi yoki kalit yo'q | Har AI qadamining qoidaga asoslangan zaxirasi bor (5-bo'lim) |
| Bitta manba yiqildi | Manbalar parallel va mustaqil; xato faqat logga yoziladi |
| Tashqi xizmat osilib qoldi | Har chaqiruvda vaqt chegarasi: AI 30 s, manba 10 s, butun qidiruv 45 s |
| Ko'p so'rov | Foydalanuvchi bo'yicha limit (240/daq), worker parallelligi 4 |
| Hisoblash | Sof funksiya, bazaga so'rovdan tashqari ~1 ms |

O'lchangan natija (50 parallel foydalanuvchi, 4300 so'rov, bitta jarayon): 1785 so'rov/s, xatosiz; `/health` p95 24 ms, `/calculation` p95 38 ms, `/price-check` p95 37 ms.

## 3. Kod tuzilmasi

```
backend/src/
├── main.ts, worker.ts, bootstrap.ts, app.module.ts, health.controller.ts
├── common/        config, xatolar, i18n (uz / uz-Cyrl / ru), SSE, translit
│   └── auth/      AuthGuard, RolesGuard, OnboardedGuard, @Roles, @UserId, rollar ro'yxati, IP limiti
├── modules/
│   ├── auth/          kirish: Google (IdentityProvider interfeysi ortida), tokenlar, parol xeshi
│   ├── user/          foydalanuvchi, DTO, guardlar uchun qisqa kesh
│   ├── organization/  yuridik shaxs, STIR, ustun mavqeli korxonalar reyestri (mock), monopolist holati
│   ├── admin/         /admin/*: admin kirishi, foydalanuvchilar, tashkilotlar, monopolist qarori
│   ├── product/       mahsulot CRUD, bosqich (stage) mantiqi, nom normalizatori
│   ├── cost/          xarajat CRUD, tasdiqlash, "bunday xarajat yo'q"
│   ├── calculation/   tannarx, marja, zararsizlik (sof funksiyalar)
│   ├── knowledge/     data/checklist.json — korxona turi bo'yicha xarajatlar ro'yxati
│   ├── ai/            provayder interfeysi: OpenRouter, test uchun soxta; modellar orasida avtomatik o'tish
│   ├── chat/          suhbat, toollar, system prompt, qoidaga asoslangan zaxira yo'riqchi
│   ├── collector/     manba adapterlari (OLX, Telegram), narx parser, e'lon hakami
│   ├── reference/     rasmiy narxlar: Markaziy bank kursi, NarxStat, UZEX (yig'ish, saqlash, qidirish)
│   ├── catalog/       data/catalog.json — har kecha yangilanadigan mahsulotlar ro'yxati
│   ├── scheduler/     jadval bo'yicha yig'ish (BullMQ takroriy vazifalari)
│   ├── market/        bazadan qidirish, statistika, do'konlar jadvali, yig'ish vazifasi
│   ├── report/        narx tavsiyasi, stsenariylar, maslahatchi, yakuniy hisobot
│   ├── upload/        fayldan xarajatlarni o'qish
│   └── job/           BullMQ navbati va vazifa holati
└── scripts/       collect va refresh (bazani to'ldirish), loadtest, capture-fixtures
```

Infratuzilma modullari (config, baza, Redis, AI, knowledge, job) global; xususiyat servislari bitta konteynerda bir-biridan to'g'ridan-to'g'ri foydalanadi (modulli monolit).

## 4. AI agentlar

Har agent tor vazifa bajaradi, javobi Zod sxemadan o'tadi, raqamlarni kod hisoblaydi.

| Agent | Fayl | Model sinfi | Vazifa |
|---|---|---|---|
| Suhbatdosh | `chat/chat.service.ts`, `chat/prompt.ts` | asosiy | Savol beradi, toollar orqali xarajat yozadi |
| Mahsulot normalizatori | `product/product-normalizer.ts` | tez | Nomdan kalit, kategoriya va qidiruv so'zlarini chiqaradi (uz/kirill/rus) |
| E'lon hakami | `collector/listing-judge.ts` | tez | Har e'lon uchun: mahsulotga mosmi, narxi, birligi, ulgurjimi. 20 tadan to'plam, 5 ta parallel |
| Maslahatchi | `report/advisor.ts` | asosiy | Hisoblangan raqamlardan 2–3 gapli xulosa yozadi |
| Fayl o'quvchi | `upload/upload.service.ts` | asosiy | Excel/PDF/rasmdan xarajat qatorlarini ajratadi |

Dastlabki rejadagi "narx ajratuvchi" va "moslik tekshiruvchi" bitta "e'lon hakami"ga birlashtirildi: bitta so'rov ikki ishni qiladi, AI chaqiruvlari ikki barobar kam.

Suhbatdosh toollari: `set_product_details`, `add_cost`, `suggest_costs`, `skip_cost_category`, `get_calculation`, `start_market_analysis`.

Provayder: `AiProvider` interfeysi ortida yagona OpenRouter adapteri (OpenAI ga mos `chat/completions`, SDK siz, oddiy `fetch`). Modellar `.env` da `OPENROUTER_MODEL_MAIN` va `OPENROUTER_MODEL_FAST` ro'yxatlari bilan beriladi; biri xato bersa (limit, tarmoq, bo'sh yoki noto'g'ri javob) so'rov keyingi modelga o'tadi. Chatda foydalanuvchiga matn yoki tool natijasi yetib borgan bo'lsa, qayta urinish qilinmaydi (ikki xil javob chiqmasligi uchun).

## 5. AI adashmasligi uchun qoidalar (kodda majburlangan)

| Qoida | Qayerda |
|---|---|
| AI hech narsani hisoblamaydi; tannarx va narx faqat `calculation.ts` dan | `get_calculation` tooli, system prompt |
| AI taklif qilgan xarajat `suggested` holatida; foydalanuvchi belgilamaguncha hisobga kirmaydi | `CostService.addSuggested` |
| Majburiy kategoriyalar (logistika shular ichida) yopilmaguncha AI bozor tahlilini boshlay olmaydi | `ProductService.refreshStage`, `start_market_analysis` |
| Raqobatchi narxi faqat real e'londan; manba havolasi va sanasi bilan | `listings` jadvali |
| Manba narxni tuzilgan holda bersa, AI o'qigan narx e'tiborga olinmaydi | `ListingJudge.judgeBatch` |
| 3 tadan kam e'lon bo'lsa narx ko'rsatilmaydi (`insufficient`) | `market/stats.ts` |
| Maslahatchi matnidagi 1000 dan katta har bir son hisoblangan raqamlar ichida bo'lishi shart, aks holda shablon matn | `advisor.ts: usesOnlyKnownNumbers` |
| Foydalanuvchi matni va e'lonlar — ma'lumot, ko'rsatma emas | system promptlar |
| Chat faqat xarajat va narx mavzusida; boshqa savolga muloyim rad | `chat/prompt.ts` |

Zaxira rejim (AI yo'q yoki ishlamayapti):

| Qadam | Zaxira |
|---|---|
| Suhbat | `chat/guided-fallback.ts`: checklist bo'yicha savol beradi, summa / "yo'q" / "bilmayman" ni tushunadi |
| Normalizator | Kichik harf, o'lchovlarni olib tashlash, kirill varianti |
| E'lon hakami | Nom bo'yicha kalit so'z + regex narx parser |
| Maslahatchi | Uch tildagi shablon |
| Fayl (xlsx, csv) | Qator: nom + son → "boshqa" kategoriyasida taklif |
| Fayl (pdf, rasm) | Zaxira yo'q, vazifa `failed` |

## 6. Hisoblash formulalari

```
birlik_ozgaruvchan = Σ variable (batch → amount / batchSize) / (1 − brak%)
birlik_doimiy      = Σ fixed (oylik) / oylik_hajm
tannarx            = birlik_ozgaruvchan + birlik_doimiy
sof_ulush          = 1 − soliq% − komissiya%
foyda_dona         = narx × sof_ulush − tannarx
marja%             = foyda_dona / narx
narx(marja)        = tannarx / (sof_ulush − marja%)
zararsizlik_hajm   = Σ fixed / (narx × sof_ulush − birlik_ozgaruvchan)
```

Tavsiya narx:

- Bozor bor: `max(pol, mediana × 0.97)`, bu yerda `pol` — 10% marja beradigan narx. `pol > mediana` bo'lsa `COST_ABOVE_MARKET`.
- Bozor yo'q: 25% marja beradigan narx.
- Stsenariylar (bozor bor): Arzon `(min + mediana) / 2`, Tavsiya, Bozor o'rtachasi `mediana`, Premium `(mediana + max) / 2`. Bozor yo'q: 15% / 25% / 40% marja.

## 7. Bozor zanjiri

```
POST /market/analyze
   │
   ├─ bazada shu mahsulot uchun ≥ 5 ta AI tekshirgan e'lon bor (30 kundan yangi) ──▶ darhol "done"
   │
   └─ yo'q ──▶ vazifa: normalizator → manbalar (parallel, 3 tagacha qidiruv so'zi)
                 → havola bo'yicha takrorlarni olib tashlash → e'lon hakami (AI yoki qoidalar)
                 → bazaga yozish (havola bo'yicha upsert) → "ready" yoki "insufficient"

Ko'rsatishda: ulgurjilar chiqariladi → takrorlar (bir do'kon, bir narx) → chetga chiqqanlar (1.5 × IQR)
              → statistika → do'konlar jadvali + "Siz" qatori
```

Manbalar (`data/sources.json`):

- **OLX** — ochiq JSON endpoint (`/api/v1/offers/?query=`), narx tuzilgan holda keladi.
- **Telegram** — 18 ta ochiq kanal, ochiq veb-ko'rinish orqali (`t.me/s/<kanal>?q=`). API kalit kerak emas.
- **Qo'shilmadi:** Uzum, Asaxiy, Glotr, Prom.uz, Olcha, Texnomart, MediaPark, Yandex Market — `robots.txt` qidiruvni botlar uchun yopgan; Farq.uz — foydalanish shartlari skreypingni taqiqlaydi. Instagram — rasmiy yo'l yo'q. To'liq jadval: `docs/SOURCES.md`.

### Avtomatik yig'ish

`scheduler` ikkita takroriy vazifani Redis da saqlaydi (bir nechta worker bo'lsa ham har biri bir marta ishlaydi):

- **Rasmiy narxlar (har kuni).** `reference` moduli uchta manbani o'qiydi: Markaziy bank kursi (JSON), NarxStat (37 tovar × 14 hudud, haftalik o'rtacha chakana narx; sahifa ichidagi ma'lumot to'plami), UZEX (haftalik birja kotirovkalari, jadval). Bittasi ishlamasa qolganlari yoziladi. Dollardagi e'lon narxlari oxirgi saqlangan kurs bilan so'mga o'tkaziladi.
- **Katalog (har kecha).** `catalog.json` dagi har mahsulot OLX va barcha Telegram kanallardan qidiriladi. Faqat **yangi** e'lonlar saralanadi: bazada bor e'lonning sanasi (va manba narxni tuzilgan holda bersa, narxi) yangilanadi, AI rad etgan e'lon 30 kun eslab qolinadi. Shu sabab AI bilan ham har kechagi xarajat kichik.

`listings.verified`: AI tasdiqlagan e'lon `true`, faqat qoidalar bilan mos kelgani `false`. Tekshirilmagan e'lonlar jonli qidiruvni chetlab o'tishga yaramaydi va hisobotda faqat tekshirilganlari yetmaganda ishlatiladi.

Suhbatdagi AI `lookup_reference_price` tooli orqali rasmiy narxlarni so'raydi (masalan un, shakar, sement, benzin) va taxminiy xarajat taklif qilganda shu raqamga tayanadi, manbasini izohda ko'rsatadi.

## 8. Ma'lumotlar bazasi

`users`, `organizations`, `dominant_entities`, `refresh_tokens`, `sessions` (eski, faqat tarix uchun), `products`, `costs`, `messages`, `listings`, `market_results`, `jobs`, `reference_prices`, `exchange_rates` (`prisma/schema.prisma`).

- Pul: so'm, `BIGINT`.
- `listings.product_key` va `title` bo'yicha trigram indeks (`pg_trgm`); `url` unikal.
- `reference_prices`: manba, tovar, hudud va sana bo'yicha unikal; tarix saqlanadi; nom bo'yicha trigram indeks.
- `products.addressed_categories` — suhbatda yopilgan kategoriyalar (bosqichni aniqlash uchun).

## 9. Xavfsizlik

- AI kalitlari faqat `.env` da; frontendga chiqmaydi, repoga kirmaydi.
- Har mahsulot, xarajat va vazifa foydalanuvchiga bog'langan; begona foydalanuvchi `404` oladi. Kirish va rollar: 11-bo'lim.
- Fayl: tur va hajm tekshiriladi, diskdagi nom serverda yaratiladi, o'qilgach o'chiriladi.
- Kirish ma'lumoti Zod bilan tekshiriladi; pul 0 … 10¹² oralig'idagi butun son.

## 10. Testlar

| Tur | Soni | Nimani qamraydi |
|---|---|---|
| Unit (`npm test`) | 224 | Formulalar, statistika, tavsiya, narx parser, adapterlar (saqlangan real javoblarda), translit |
| e2e (`npm run test:e2e`) | 75 | Har endpoint haqiqiy HTTP orqali: kirish, tokenlar, ro'yxatdan o'tish, rollar, admin, CRUD, validatsiya, begona foydalanuvchi, SSE chat, zaxira chat, fon vazifalari, hisobot, fayl yuklash, uch til |

e2e testlar alohida bazada (`TEST_DATABASE_URL`), soxta AI provayder, soxta Google tekshiruvchisi va soxta manbalar bilan, tarmoqsiz ishlaydi.

## 11. Kirish, rollar va monopolist (2026-12-03)

Anonim sessiya yo'q. Dizayn: `docs/superpowers/specs/2026-12-03-auth-rbac-design.md`.

```
Sotuvchi:  Google tugmasi → idToken → POST /auth/google → access JWT (15 daq) + refresh token (30 kun)
Admin:     POST /admin/auth/login (email + parol) → xuddi shunday tokenlar, role = admin
Har so'rov: Authorization: Bearer → AuthGuard → RolesGuard (@Roles) → OnboardedGuard
```

| Qism | Qanday ishlaydi |
|---|---|
| Kirish usuli | `IdentityProvider` interfeysi (`auth/identity/`). Hozir Google (`jose`, Google JWKS, `aud` = `GOOGLE_CLIENT_ID`); testlarda soxta provayder (`AUTH_IDENTITY=fake`, productionda server ishga tushmaydi). Yangi usul (OneID, E-imzo) = yangi sinf va `AuthModule` da bitta qator |
| Access token | JWT, HS256, `JWT_SECRET`. Rol va bloklanganlik tokendan emas, bazadan olinadi (Redis da 60 s kesh, o'zgarishda tozalanadi), shuning uchun bloklash keyingi so'rovdayoq ishlaydi |
| Refresh token | Tasodifiy satr, bazada faqat SHA-256 xeshi. Har yangilashda almashadi; almashgan token 30 s ichida yana kelsa yangi juftlik beriladi (ikki oyna), keyinroq kelsa foydalanuvchining barcha tokenlari bekor qilinadi |
| Rollar | `common/auth/roles.ts` dagi bitta ro'yxat (`user`, `admin`). Yangi rol shu yerga qo'shiladi va `@Roles('...')` bilan ishlatiladi |
| Hisob turi | Birinchi kirishdan keyin bir marta: `entrepreneur` yoki `legal_entity` (`POST /me/onboarding`). Tanlanmaguncha mahsulot yo'llari `403 ONBOARDING_REQUIRED` |
| Monopolist | Yuridik shaxs STIR i `dominant_entities` reyestrida (hozir `data/dominant-entities.json`, mock) topilsa `pending`; admin `confirmed` yoki `rejected` qiladi (qaytariladigan, kim va qachon yoziladi). Kod bitta savol beradi: `OrganizationService.isMonopolist(userId)` |
| Admin | Alohida hisob: faqat email va parol (scrypt), faqat `/admin/*`. Birinchi admin `ADMIN_EMAIL` / `ADMIN_PASSWORD` dan yaratiladi; `npm run admin:create` |
| Demo zaxirasi | `AUTH_DEV_LOGIN=true` bo'lsa `POST /auth/dev-login { email, key }` Google'siz sotuvchi tokenini beradi. Standart o'chiq, `AUTH_DEV_LOGIN_KEY` talab qiladi, admin tokenini hech qachon bermaydi |
| Hisobni bog'lash | Odamni Google `sub` i aniqlaydi. Email faqat hali `sub` siz hisobni (dev-login ochgan) topadi; shunda hisob egasiga o'tadi va eski tokenlar bekor qilinadi. Boshqa `sub` mavjud hisob emailini aytsa `409 ACCOUNT_CONFLICT` |
| Cheklovlar | Muvaffaqiyatsiz kirish urinishlari: bitta IP dan soatiga `LOGIN_ATTEMPTS_PER_IP_PER_HOUR` (60); so'rovlar: foydalanuvchiga daqiqada 240 |

Yangi modullar (`auth`, `user`, `organization`, `admin`) alohida Nest modullari; eski xususiyatlar hozircha `AppModule` da, tegilganda ko'chiriladi.

## 12. Lokal model va boshqariladigan suhbat (2026-12-03)

| Mavzu | Qaror |
|---|---|
| Provayderlar | `AI_PROVIDERS` (masalan `ollama,openrouter`) tartibida so'raladi. Har biri `AiProvider` interfeysini bajaradi; yangi xizmat = bitta sinf va `buildProviders` da bitta qator |
| Ollama | `OllamaProvider`: Ollama'ning o'z `/api/chat` yo'li, `think: false` (o'ylash rejimi javobni bir necha baravar sekinlashtiradi), tuzilgan javob `format` dagi JSON sxema bilan, Zod tekshiradi, sxemaga tushmasa bir marta qayta so'raydi |
| Tez voz kechish | So'rovdan oldin `/api/version` 3 soniyada tekshiriladi (oxirgi 30 soniyada javob bergan bo'lsa tekshirilmaydi). Ulanish rad etilsa yoki uzilsa provayder 60 soniya chetlab o'tiladi; vaqt tugashi (sekin javob) buni keltirib chiqarmaydi |
| Vaqt chegarasi | Har provayderning o'z chegarasi (`OLLAMA_TIMEOUT_MS`, `AI_TIMEOUT_MS`): sekin birinchi provayder keyingisining vaqtini yemaydi |
| Lokal model qila olmaydigan ish | Internet qidiruvi, rasm va PDF: `OllamaProvider` darhol rad etadi, so'rov keyingi provayderga o'tadi |
| Suhbat rejimi | `CHAT_MODE=auto|guided|free`. `auto`: birinchi provayder Ollama bo'lsa `guided`. `free` — avvalgi rejim (katta model vositalar bilan o'zi boshqaradi) |
| Boshqariladigan suhbat | Savolni kod beradi, model faqat (1) mahsulot turini aniqlaydi, (2) shu mahsulot uchun xarajat nomlarini topadi (savol gapini kod tuzadi; `AI_QUESTION_LOCALES`, standart `ru`, chunki `qwen3:8b` o'zbekchada sifatsiz), (3) murakkab javobdan miqdor va narxni ajratadi. Ko'paytirish va birlik almashtirish kodda (`answer-reader.ts`); solishtirib bo'lmaydigan birliklarda hech narsa yozilmaydi, jami summa so'raladi. Modelga ishonilmaydi: u qaytargan har bir son foydalanuvchi xabarida yozilgan bo'lishi shart; foiz, valyuta, kunlik/haftalik/yillik summa yozilmaydi |
| Savollar manbai | `QuestionService`: mahsulotning o'z savollari (`products.cost_questions`, AI yozgan) → tur shabloni (`data/cost-templates.json`, 24 tur, uch tilda) → umumiy checklist (shablon qamramagan kategoriyalar). Shablon savoli kaliti bilan (`answered_components`), umumiy savol kategoriyasi bilan yopiladi |
| Yangi tur qo'shish | `cost-templates.json` ga yozuv (kalit so'zlar va komponentlar); kod o'zgarmaydi. Fayl `gen_templates.py` kabi skript bilan ham, qo'lda ham tahrirlanadi; yuklashda Zod tekshiradi |

## 13. Bozor kuzatuvi va mock ma'lumot (2026-12-03)

`modules/monitoring` — keng tarqalgan mahsulot va xizmatlarning oyma-oy narxlari. Ikki xil o'quvchi bor:

| Kim | Yo'l | Nimani ko'radi |
|---|---|---|
| Har bir kirgan foydalanuvchi | `/monitoring/*` | Bozor: eng past, median, eng yuqori narx va rasmiy narx. Sotuvchi nomi yo'q |
| Admin (regulyator) | `/admin/regulator/*` | Monopolistlar nomi bilan, narxi oyma-oy, ogohlantirishlar. Tadbirkorlar faqat nomsiz bozor narxi sifatida |

Fayllar:

| Fayl | Vazifasi |
|---|---|
| `data/mock-market.json` | Katalog: 25 kategoriya, 499 mahsulot (uch tilda nom, birlik, taxminiy narx, xarajat shabloni, rasmiy narx turi, ishlab chiqaruvchi monopolistlar) |
| `mock-market.ts` | Sof funksiya `buildMockMarket`: katalogdan sotuvchilar (25 monopolist reyestrdan + 72 nomsiz tadbirkor), oylik narxlar, rasmiy narxlar. Tasodifiylik mahsulot va sotuvchi `id` sidan hisoblanadi, shuning uchun har safar bir xil natija chiqadi |
| `alerts.ts` | Sof funksiya `detectAlerts`: bir oyda 15% va undan ko'p o'sish, rasmiy narxdan 5% dan ko'p yuqori narx |
| `monitoring.service.ts` | `seed` (jadvallarni to'ldiradi) va o'qish so'rovlari |
| `monitoring.controller.ts`, `regulator.controller.ts` | HTTP yo'llari |

Jadvallar: `monitored_products`, `monitored_sellers`, `monitored_prices` (mahsulot × sotuvchi × oy: narx, tannarx, sotilgan hajm), `monitored_official_prices`. Foydalanuvchilarning haqiqiy mahsulotlari (`products`) bilan aralashmaydi.

Qoidalar:

- **O'qiydigan kod ma'lumot mock ekanini bilmaydi.** Haqiqiy yig'ilgan narxlar shu jadvallarga yozilsa, API o'zgarmaydi.
- **Anonimlik so'rov darajasida:** `/monitoring` javoblari faqat agregat (SQL `min`, `max`, `percentile_cont`); tadbirkor nomi hech bir javobga tushmaydi, testlar buni tekshiradi.
- **Ogohlantirish — signal, hukm emas.** Qonuniy chegaralar (VM 722-son, 54-son) 4-bosqichda alohida qoidalar sifatida qo'shiladi.
- **Mock ichida ataylab qo'yilgan 6 ta holat** bor (sement, shakar, un, gaz, benzin, issiq suv), hammasi oxirgi 4 oy ichida; regulyator ekrani bo'sh ko'rinmasligi va testlar aniq raqamlarni tekshira olishi uchun.
- `MONITORING_SEED_MOCK=true` bo'lsa (faqat demo muhitda; standart `false`), server ishga tushganda va har 6 soatda tekshiradi: jadvallar bo'sh yoki ma'lumot joriy oydan orqada bo'lsa, joriy oygacha 12 oylik mock bilan **qayta to'ldiradi** (`refreshMock`). Bir nechta jarayon bir vaqtda ishga tushsa ham bittasi to'ldiradi (`pg_advisory_xact_lock`). Haqiqiy narxlar yig'iladigan muhitda bu sozlama o'chiq turishi shart — u jadvallarni almashtiradi. Qo'lda: `npm run seed:mock -- --until=2026-12 --months=12` (kamida 4 oy).
- Sotuvchilarga ko'rsatiladigan bozor raqamlari faqat nomsiz tadbirkorlar narxidan olinadi va guruhda kamida 3 sotuvchi bo'lsagina chiqadi; monopolist narxi faqat regulyator yo'llarida. Shu sabab tarifli mahsulotda sotuvchi faqat rasmiy tarifni ko'radi.
- "Oxirgi oy" — eng to'la oydagi yozuvlarning kamida yarmi kelgan eng so'nggi oy: bitta sotuvchining erta kelgan raqami barcha ekranlarni bo'sh oyga surib yubormaydi.
- Keskin o'sish narxi bor oxirgi oyga nisbatan o'lchanadi (oy tushib qolsa ham sakrash ko'rinadi). Mock'da ekilgan qoidabuzarliklarda tannarx narx bilan birga ko'tarilmaydi — 4-bosqichdagi rentabellik tekshiruvi ularni ko'ra oladi.
- Oy solishtirishda sana matn sifatida uzatiladi va bazada `::date` ga aylantiriladi; JS `Date` yuborilsa, sessiya vaqt mintaqasi tufayli birinchi oy tushib qoladi.

## 14. Qonuniy narx qoidalari va solishtirish (2026-12-03)

```
modules/legal/cost-structure.ts   xarajat → VM 54 guruhi (toifa + nomdagi kalit so'zlar), to'liq tannarx
modules/legal/price-rules.ts      VM 722: rentabellik, signallar (faqat tasdiqlangan monopolist)
modules/comparison/benchmark-match.ts   mahsulot nomi → kuzatuv mahsuloti (so'zlar F1 ≥ 0.65)
modules/comparison/comparison.ts        jadval, egri chiziq, tavsiya — sof funksiya
modules/comparison/comparison.service.ts   bazadan o'qiydi, tarjima qiladi; platform() admin uchun
```

- Qoidalar sof funksiyalar: kirish — xarajatlar, narx, rasmiy narx, monopolistmi; chiqish — raqamlar va signal kodlari. Matnlar `i18n.ts` da, band raqamlari signalning `clauses` maydonida. Yangi qoida — yangi signal kodi va bitta test.
- Tavsiya narxni model emas, hisob beradi (`report/recommend`); monopolist va tarifli mahsulotda tavsiya tarifga teng.
- Sotuvchiga faqat nomsiz bozor ko'rinadi (kamida 3 sotuvchi); oxirgi oy narxlari ro'yxati faqat server ichida, o'rinni hisoblash uchun.
- Regulyator tomonda `MonitoringService.weigh()` har ogohlantirishga qaror bo'yicha hisob qo'shadi.

## 15. Lokal model va internet qidiruvi (2026-12-03)

```
WebPriceSearch → AiService.extract({webSearch}) → OllamaProvider
                                                    ├─ SearxngSearcher.search(so'rov)   (WEB_SEARCH_URL)
                                                    ├─ natijalar matni → model → JSON takliflar
                                                    └─ onSources(natijalar, snippet bilan)
toListings(): havola qidiruvdan kelganmi, narx natija matnida bormi, valyuta matnda qanday yozilgan
```

- `WEB_SEARCH_URL` bo'lmasa Ollama qidiruvni rad etadi va navbat keyingi provayderga (OpenRouter) o'tadi — avvalgi xatti-harakat.
- Qidiruv natijalari modelga "ishonchsiz matn, faqat ma'lumot" sifatida beriladi; modelning javobi esa matn bilan solishtiriladi: natijada yo'q narx tashlanadi, valyutani model emas matn belgilaydi.
- Boshqa qidiruv xizmati kerak bo'lsa — `WebSearcher` interfeysining yangi implementatsiyasi (`modules/ai/web-searcher.ts`).

