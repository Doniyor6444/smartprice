# SmartPrice AI (SMP)

Tadbirkorga mahsulot tannarxini to'liq hisoblab, bozor narxlariga qarab sotuv narxini tanlashga yordam beradigan xizmatning backend qismi.

| Hujjat | Kim uchun |
|---|---|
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
cp .env.example .env          # DATABASE_URL, TEST_DATABASE_URL va AI kalitlarini to'ldiring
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
cp backend/.env.example backend/.env    # AI kalitlarini to'ldiring
docker compose up -d --build            # db, redis, api, worker
```

Serverga qo'yish va HTTPS: `DEPLOY.md`.

## AI kalitlari

`backend/.env`:

```
AI_PROVIDER_MAIN=anthropic
AI_PROVIDER_FALLBACK=gemini
ANTHROPIC_API_KEY=...
GEMINI_API_KEY=...
```

Bittasi ham yetadi. Gemini uchun `GEMINI_MODEL_MAIN` va `GEMINI_MODEL_FAST` vergul bilan ajratilgan ro'yxat: birinchi model band yoki limiti tugagan bo'lsa keyingisi sinaladi. Kalit umuman bo'lmasa tizim zaxira rejimida ishlaydi: chat checklist bo'yicha savol beradi, e'lonlardagi narxlar qoidalar bilan o'qiladi. `GET /api/v1/health` javobidagi `ai` maydoni qaysi rejim ishlayotganini ko'rsatadi.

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
| `npm run loadtest` | Ishlab turgan API ga 50 parallel foydalanuvchi. AI kalitisiz ishga tushiring: kunlik limitni tugatadi |
| `npm run fixtures` | `fixtures/` ni ishlab turgan API dan qayta yozib oladi |
| `npm run collect` | Bazani real e'lonlar bilan to'ldiradi |
