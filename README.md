# SmartPrice AI (SMP)

Tadbirkorga mahsulot tannarxini to'liq hisoblab, bozor narxlariga qarab sotuv narxini tanlashga yordam beradigan xizmat.

| Papka | Ichida |
|---|---|
| `backend/` | API va worker (NestJS, PostgreSQL, Redis) |
| `frontend/` | Veb-interfeys (React JS), hozircha bo'sh |

| Hujjat | Kim uchun |
|---|---|
| `docs/VISUAL_GUIDE.md` | Mahsulot ekranma-ekran: chizmalar va real misollar |
| `FRONTEND_GUIDE.md` | Frontend jamoasi: ekranlar, komponentlar, holat, tayyor API mijozi |
| `FRONTEND_API.md` | Frontend jamoasi: har endpointning input/output namunasi |
| `ARCHITECTURE.md` | Backend: tuzilma, AI agentlar, formulalar |
| `docs/SOURCES.md` | Narx manbalari: qaysi biri yig'iladi, qaysi biri taqiqlangan va nega |
| `PROGRESS.md` | Joriy holat, tekshiruv natijalari, ochiq ishlar |
| `DEPLOY.md` | Serverga qo'yish (Docker Compose yoki systemd) |
| `fixtures/` | Real API dan yozib olingan namuna javoblar |

## Talablar

Node.js 22+, PostgreSQL 14+ (`pg_trgm` kengaytmasi bilan), Redis 6+.

## Ishga tushirish (Docker siz)

```bash
cd backend
cp .env.example .env          # DATABASE_URL, TEST_DATABASE_URL, OPENROUTER_API_KEY, GOOGLE_CLIENT_ID, JWT_SECRET, ADMIN_EMAIL/ADMIN_PASSWORD
npm install
npm run migrate               # jadvallarni yaratadi
npm run build
npm start                     # http://localhost:4000/api/v1, Swagger: http://localhost:4000/docs
```

Bazada bir marta (superuser yoki baza egasi sifatida): `CREATE EXTENSION IF NOT EXISTS pg_trgm;`

Ishlab chiqish rejimi (kod o'zgarsa qayta yuklanadi): `npm run start:dev`.

`RUN_WORKER_IN_API=true` bo'lsa bitta jarayon yetadi. `false` bo'lsa alohida terminalda `npm run start:worker`.

## Ishga tushirish (Docker)

```bash
cp .env.example .env                    # POSTGRES_PASSWORD ni yozing
cp backend/.env.example backend/.env    # OPENROUTER_API_KEY ni to'ldiring
docker compose up -d --build            # db, redis, api, worker
```

Serverga qo'yish va HTTPS: `DEPLOY.md`.

## AI kaliti (OpenRouter)

Barcha AI so'rovlari faqat OpenRouter orqali ketadi. `backend/.env`:

```
OPENROUTER_API_KEY=sk-or-v1-...
OPENROUTER_MODEL_MAIN=anthropic/claude-sonnet-5.5,google/gemini-3.8-flash,openai/gpt-6.1-terra
OPENROUTER_MODEL_FAST=anthropic/claude-haiku-5.5,google/gemini-3.5-flash-lite,openai/gpt-6-luna
```

Kalit: https://openrouter.ai/keys. Model nomlari OpenRouter katalogidagi id (https://openrouter.ai/models), istalgan modelni yozish mumkin. Ro'yxat vergul bilan ajratiladi: birinchi model band, limitda yoki topilmasa keyingisi sinaladi. `MAIN` suhbat va maslahat uchun, `FAST` ommaviy ishlar (e'lonlarni o'qish, nomni normallashtirish) uchun. Kalit umuman bo'lmasa tizim zaxira rejimida ishlaydi: chat checklist bo'yicha savol beradi, e'lonlardagi narxlar qoidalar bilan o'qiladi. `GET /api/v1/health` javobidagi `ai` maydoni kalit sozlanganini ko'rsatadi.

## Narxlarni yig'ish

Server o'zi yig'adi, qo'lda hech narsa ishga tushirish shart emas. Worker (yoki `RUN_WORKER_IN_API=true` bo'lsa API jarayoni) jadval bo'yicha ikki ish qiladi:

| Qachon | Nima | Qayerdan |
|---|---|---|
| Har kuni 07:00 | Valyuta kursi, rasmiy o'rtacha narxlar, birja kotirovkalari | Markaziy bank, NarxStat, UZEX |
| Har kecha 02:00 | `backend/data/catalog.json` dagi 413 ta mahsulot (14 toifa) bo'yicha e'lonlar | OLX va `sources.json` dagi 20 ta Telegram kanal |

Katalogda yo'q mahsulot (brend va modelli tovarlar ham) foydalanuvchi so'raganda jonli qidiriladi: internet qidiruvi, OLX va Telegram kanallar. Natija bazada qoladi. Vaqtlar va boshqa sozlamalar `.env` da (`REFERENCE_CRON`, `CATALOG_CRON`, `CATALOG_USE_AI`).

Qo'lda bir marta ishga tushirish:

```bash
npm run refresh                          # rasmiy narxlar va kurs
npm run refresh -- catalog               # butun katalog
npm run refresh -- catalog tort sement   # faqat shu mahsulotlar
npm run refresh -- catalog --category=food,sport   # faqat shu toifalar
npm run refresh -- catalog --ai-max=2000  # shu yig'ishda AI ko'pi bilan 2000 e'lon o'qiydi (standart: CATALOG_AI_MAX_OFFERS)
npm run refresh -- catalog --rejudge      # bazadagi e'lonlarni ham qayta o'qiydi (saralash qoidalari o'zgarganda)
npm run refresh -- catalog --web tort     # har mahsulotni internetdan ham qidiradi (har qidiruv pullik)
npm run collect -- "tort" "somsa"        # katalogda yo'q istalgan mahsulot (AI bilan)
```

Katalog yig'ishda AI xarajati cheklangan: `CATALOG_USE_AI=true` bo'lsa ham bitta yig'ishda model `CATALOG_AI_MAX_OFFERS` tadan ortiq e'lon o'qimaydi (o'lchov: 1000 e'lon taxminan 0.25 USD). Limit tugagach yig'ish qoidalar bilan davom etadi; mahsulotlar toifalar bo'yicha navbatma-navbat olinadi, shuning uchun limit hamma toifaga teng taqsimlanadi. Modelga faqat mahsulot nomi sarlavhada yoki birinchi qatorlarda uchraydigan e'lonlar beriladi.

Mahsulot qo'shish: `backend/data/catalog.json` ga `"nom|русское название"` qatori. Telegram kanal qo'shish: `backend/data/sources.json` ga `{ "channel": "kanal_nomi", "title": "Ko'rinadigan nom" }`. Qaysi manbalardan yig'ish mumkin va qaysilaridan mumkin emasligi: `docs/SOURCES.md`.

## Buyruqlar

| Buyruq | Vazifa |
|---|---|
| `npm run lint` | ESLint |
| `npm test` | Unit testlar |
| `npm run test:e2e` | API testlari (alohida test bazasida) |
| `npm run loadtest` | Ishlab turgan API ga 50 parallel foydalanuvchi. AI kalitisiz ishga tushiring: aks holda OpenRouter balansini sarflaydi |
| `npm run fixtures` | `fixtures/` ni ishlab turgan API dan qayta yozib oladi |
| `npm run refresh` | Jadvaldagi yig'ishni qo'lda bir marta bajaradi (rasmiy narxlar yoki katalog) |
| `npm run collect` | Berilgan mahsulotlar bo'yicha e'lonlarni AI bilan yig'adi |
| `npm run enrich` | Bazadagi e'lonlarga marka, holat (yangi/ishlatilgan) va variantni AI bilan to'ldiradi (bir marta; AI balansidan sarflaydi) |
| `scripts/sync-to-server.sh` | Shu kompyuterda yig'ilgan e'lon va NarxStat narxlarini serverga ko'chiradi (`DEPLOY.md`) |

## Kirish va hujjatlar

Foydalanuvchilar Google orqali kiradi, administrator email va parol bilan (`/admin`). Frontend jamoasi uchun: `FRONTEND_API.md` (asosiy ilova, "1. Kirish va ro'yxatdan o'tish" dan boshlang) va `ADMIN_API.md` (admin panel). Ichki tuzilish: `ARCHITECTURE.md`, 11-bo'lim.
