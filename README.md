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
| `PROGRESS.md` | Joriy holat, tekshiruv natijalari, ochiq ishlar |
| `DEPLOY.md` | Serverga qo'yish (Docker Compose yoki systemd) |
| `fixtures/` | Real API dan yozib olingan namuna javoblar |

## Talablar

Node.js 22+, PostgreSQL 14+ (`pg_trgm` kengaytmasi bilan), Redis 6+.

## Ishga tushirish (Docker siz)

```bash
cd backend
cp .env.example .env          # DATABASE_URL, TEST_DATABASE_URL va OPENROUTER_API_KEY ni to'ldiring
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

## Bozor narxlarini oldindan yig'ish

```bash
npm run collect                       # data/demo-products.json dagi mahsulotlar
npm run collect -- "tort" "somsa"     # istalgan mahsulot
```

Manbalar `backend/data/sources.json` da (OLX va ochiq Telegram kanallar). Kanal qo'shish uchun shu faylga `{ "channel": "kanal_nomi", "title": "Ko'rinadigan nom" }` yozing.

## Buyruqlar

| Buyruq | Vazifa |
|---|---|
| `npm run lint` | ESLint |
| `npm test` | Unit testlar |
| `npm run test:e2e` | API testlari (alohida test bazasida) |
| `npm run loadtest` | Ishlab turgan API ga 50 parallel foydalanuvchi. AI kalitisiz ishga tushiring: aks holda OpenRouter balansini sarflaydi |
| `npm run fixtures` | `fixtures/` ni ishlab turgan API dan qayta yozib oladi |
| `npm run collect` | Bazani real e'lonlar bilan to'ldiradi |
