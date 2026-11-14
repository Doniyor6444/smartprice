# CLAUDE_TASKS.md — SmartPrice AI backendini qurish vazifalari

Bu fayl AI dasturchi (Claude Code) uchun. Ishni boshlashdan oldin shu papkadagi uchta hujjatni to'liq o'qing:

- `TASKS.md` — mahsulot oqimi va tasdiqlangan qarorlar
- `ARCHITECTURE.md` — arxitektura, modullar, formulalar, AI agentlar
- `FRONTEND_API.md` — API shartnomasi. **Bu shartnoma qat'iy:** maydon nomlari va formatlar aynan shunday bo'lishi kerak. O'zgartirish zarur bo'lsa, avval shu faylni yangilang va `PROGRESS.md` ga yozing.

Faqat backend quriladi. Frontend alohida jamoada, unga tegilmaydi.

## A. Ish qoidalari

### Kod sifati

- Senior darajada yozing: aniq nomlar, kichik funksiyalar, modullar orasida aniq chegara, `any` yo'q, TypeScript `strict`.
- Kirish ma'lumoti har doim tekshiriladi (Zod yoki class-validator). AI dan kelgan har javob ham Zod sxemadan o'tadi.
- Pul faqat butun son (so'm). Hisoblash formulalari sof funksiya, bazaga va AI ga bog'liq emas.
- Sirlar faqat `.env` da. Kalitni kodga, logga yoki testga yozmang. `.env.example` ni doim yangilab boring.
- Ortiqcha abstraksiya, ishlatilmaydigan kod va "kelajak uchun" funksiya qo'shmang.

### Skill va hujjatlardan foydalanish

- AI provayder kodini yozishdan **oldin** `claude-api` skillini yuklang (model nomlari, tool chaqirish, streaming, structured output). Gemini uchun rasmiy hujjatni tekshiring, model nomini xotiradan yozmang.
- Kutubxona API si bo'yicha shubha bo'lsa (NestJS, Prisma, BullMQ, GramJS), hujjatni qidirib tekshiring.
- Katta bosqich tugaganda `code-review` skilli bilan o'z o'zgarishlaringizni ko'rib chiqing.

### Test (majburiy)

- Har vazifa testi bilan birga yoziladi. Testsiz vazifa tugagan hisoblanmaydi.
- Bosqich oxirida: `npm run lint`, `npm run build`, `npm test`, `npm run test:e2e` — to'rttasi ham o'tishi shart.
- Testlar tarmoqsiz ishlaydi: AI uchun soxta provayder, yig'uvchilar uchun saqlangan namunalar.
- API ni haqiqatan ishga tushirib tekshiring: `docker compose up`, keyin `curl` bilan har endpointni `FRONTEND_API.md` dagi namunaga solishtiring.
- Natijani halol yozing: test yiqilsa, yiqilgan deb yozing va tuzating; o'tkazib yuborilgan qadamni yashirmang.

### Uzilish va davom ettirish

- Har vazifadan keyin `PROGRESS.md` ni yangilang: bajarilgan vazifalar, joriy vazifa, ma'lum muammolar, keyingi qadam.
- Har bosqich oxirida git commit qiling (birinchi vazifada `git init`).
- Token yoki so'rov limiti tugasa: limit tiklanishini kuting, keyin `PROGRESS.md` va `git log` ni o'qib, to'xtagan joydan davom eting. Ishni boshidan boshlamang.
- Hamma bosqich tugamaguncha to'xtamang. Faqat haqiqiy to'siqda (masalan, kalit yo'qligi sababli real tekshiruv imkonsiz) to'siqni `PROGRESS.md` ga yozing va unga bog'liq bo'lmagan ishlarni davom ettiring.

### Tezlik: parallel ishlash

- Bir-biriga bog'liq bo'lmagan vazifalarni parallel subagentlarga bering. Har bosqichda qaysilari parallel ekani ko'rsatilgan.
- Subagentga aniq topshiriq bering: qaysi fayllar, qaysi shartnoma, qaysi testlar. Umumiy fayllarni (Prisma sxema, `app.module.ts`) bir vaqtda faqat bitta agent o'zgartirsin.
- Subagent natijasini qabul qilishdan oldin testlarni o'zingiz ishga tushiring.

## B. Texnologiyalar

NestJS (Fastify adapteri), TypeScript strict, PostgreSQL + Prisma, Redis + BullMQ, Zod, Jest + Supertest, Docker Compose, Swagger (`/docs`).

Papka tuzilmasi:

```
SmartPriceAI/
├── backend/
│   ├── src/
│   │   ├── main.ts            # API
│   │   ├── worker.ts          # fon vazifalari
│   │   ├── modules/           # session, product, cost, calculation, knowledge,
│   │   │                      # chat, ai, market, collector, job, report, upload
│   │   └── common/            # xato filtri, sessiya guard, i18n
│   ├── prisma/
│   ├── data/                  # checklist.json, sources.json, demo-products.json
│   ├── test/                  # e2e + fixtures (HTML, Telegram xabarlari, fayllar)
│   └── scripts/               # collect.ts, seed.ts, loadtest.ts
├── fixtures/                  # frontend uchun namuna API javoblari
├── docker-compose.yml
├── PROGRESS.md
└── README.md
```

## C. Bosqichlar

Har bosqichda: vazifalar → qabul mezoni. Mezon bajarilmaguncha keyingisiga o'tmang.

### 0-bosqich. Loyiha asosi

1. `git init`, `backend/` da NestJS loyihasi (Fastify adapteri), ESLint, Prettier, `strict`.
2. Prisma va `ARCHITECTURE.md` 5-bo'limdagi jadvallar, birinchi migratsiya, `pg_trgm` kengaytmasi.
3. Docker Compose: `api`, `worker`, `db`, `redis`. Portlar band bo'lsa `.env` orqali o'zgartiriladigan bo'lsin.
4. Umumiy qismlar: xato filtri (`FRONTEND_API.md` dagi xato formati), `X-Session-Id` guard, `Accept-Language` i18n (`uz`, `uz-Cyrl`, `ru`), CORS, rate limit, so'rov logi.
5. `GET /health` (baza va Redis holati bilan), Swagger `/docs`.

Qabul mezoni: `docker compose up` toza mashinada ko'tariladi, `/health` `200` qaytaradi, lint/build/test o'tadi.

### 1-bosqich. Sessiya, mahsulot, xarajatlar

Parallel: (a) session + product, (b) cost.

1. `POST /sessions`, `POST/GET/PATCH /products`.
2. `GET/POST /products/:id/costs`, `PATCH/DELETE /costs/:costId`, `POST /products/:id/costs/confirm`.
3. Boshqa sessiya mahsulotiga kirish `404` qaytaradi.

Qabul mezoni: har endpoint uchun e2e test (muvaffaqiyatli holat, validatsiya xatosi, begona sessiya).

### 2-bosqich. Hisoblash moduli

1-bosqich bilan parallel bajarilishi mumkin.

1. `ARCHITECTURE.md` 6-bo'limdagi formulalar sof funksiya sifatida.
2. `GET /products/:id/calculation`, `POST /products/:id/price-check`.
3. Ogohlantirishlar: mehnat kiritilmagan, logistika kiritilmagan, oylik hajm yo'q, narx tannarxdan past.

Qabul mezoni: unit testlar qo'lda hisoblangan kamida 10 ta misolni tasdiqlaydi, jumladan: xarajat yo'q, hajm 0, `per: batch`, brak 0% va 99%, stavkalar yig'indisi ≥ 100% (xato qaytishi kerak), juda katta summalar.

### 3-bosqich. Xarajat bilim bazasi

1. `data/checklist.json`: har `businessType` uchun xarajat bandlari (kategoriya, savol matni uch tilda, majburiylik, izoh). Logistika hamma turda majburiy.
2. `knowledge` moduli: mahsulot uchun "hali so'ralmagan bandlar" ni qaytaradi (`missingCategories`).

Qabul mezoni: unit test; to'rt korxona turining har birida kamida 8 band.

### 4-bosqich. AI qatlami va chat

Avval `claude-api` skillini yuklang.

1. `AiProvider` interfeysi: `streamChat()` (toollar bilan), `extract()` (Zod sxema bo'yicha JSON).
2. Adapterlar: Claude, Gemini, soxta (test). Tanlov va model nomlari `.env` dan. Xato yoki limitda ikkinchi provayderga avtomatik o'tish, timeout 30 s, 2 marta qayta urinish.
3. Agentlar (`ARCHITECTURE.md` 4-bo'lim): suhbatdosh, mahsulot normalizatori, tavsiyachi, maslahatchi. Har birining prompti alohida faylda.
4. Toollar: `set_product_details`, `add_cost`, `suggest_costs`, `get_calculation`, `start_market_analysis`.
5. `POST /products/:id/chat` SSE oqimi (`FRONTEND_API.md` 3-bo'limdagi hodisalar), `GET /products/:id/messages`.
6. Qoidalar kodda majburlanadi: taklif `suggested` holatida saqlanadi; logistika so'ralmaguncha `stage` `ready_for_market` ga o'tmaydi; AI matnidagi raqam emas, tool argumenti saqlanadi.

Qabul mezoni: soxta provayder bilan e2e — to'liq suhbat ssenariysi (mahsulot → 4 savol → taklif → tasdiq → `ready_for_market`) va hodisalar tartibi tekshiriladi. Kalit mavjud bo'lsa, real provayder bilan bitta suhbat qo'lda o'tkaziladi va natija `PROGRESS.md` ga yoziladi.

### 5-bosqich. Bozor bazasi va statistika

4-bosqich bilan parallel.

1. `listings` qidiruvi: normallashtirilgan nom + trigram o'xshashlik, hudud va birlik filtri, ulgurji narxlar alohida.
2. Statistika: min, mediana, o'rtacha, max, soni; IQR bo'yicha chetga chiqqanlarni kesish; takrorlarni olib tashlash.
3. Do'konlar jadvali: narx bo'yicha tartib, "Siz" qatori o'z o'rnida, `rank`, `cheaperThanPercent`, `position`.
4. `GET /products/:id/market`.

Qabul mezoni: unit testlar (bo'sh to'plam, 1–2 e'lon → `insufficient`, chetga chiqqan narxlar, bir xil narxlar) va e2e.

### 6-bosqich. Yig'uvchilar

Parallel: har manba adapteri alohida subagentda.

1. `SourceAdapter` interfeysi: `search(queries) → RawListing[]`.
2. Telegram adapteri (GramJS): `sources.json` dagi ochiq kanallardan xabarlarni qidirish.
3. Sayt adapterlari: `sources.json` dagi har sayt uchun (fetch + cheerio). So'rovlar orasida pauza, `robots.txt` va sayt qoidalariga rioya; taqiqlangan saytni o'tkazib yuboring va `PROGRESS.md` ga yozing.
4. Narx ajratuvchi va moslik tekshiruvchi agentlar: to'plam bo'lib (20 e'lon/so'rov), parallel (5 so'rov), tez model bilan.
5. `scripts/collect.ts`: `data/demo-products.json` dagi mahsulotlar uchun yig'ib bazaga yozadi. Qayta ishga tushirilsa takror yozmaydi.

Manbalar ro'yxati yoki Telegram kaliti hali berilmagan bo'lsa: adapterlarni saqlangan namunalar ustida yozing va sinang, `sources.json` ga namuna yozuv qoldiring, etishmayotgan narsani `PROGRESS.md` ga yozing.

Qabul mezoni: har adapter saqlangan namunada test qilingan; narx ajratish testlari ("120 ming", "120.000 so'm", "120 000 сум", "$10", "narxi kelishiladi" → narx yo'q) o'tadi.

### 7-bosqich. Jonli yig'ish

1. BullMQ navbati va `worker.ts` protsessori: normalizator → manbalar parallel → ajratish → moslik → tozalash → bazaga yozish → statistika.
2. `POST /products/:id/market/analyze`: bazada ≥ 5 mos e'lon bo'lsa darhol `done`, aks holda vazifa.
3. `GET /jobs/:jobId` va `GET /jobs/:jobId/stream` (SSE), `progress` va `step` bilan.
4. Redis kesh (6 soat), bir mahsulot uchun bir vaqtda bitta vazifa, umumiy timeout 45 s, manba xatosi butun vazifani yiqitmaydi.

Qabul mezoni: e2e — bazada bor mahsulot darhol javob oladi; yo'q mahsulot uchun vazifa `queued → running → done`; hamma manba yiqilganda `insufficient`.

### 8-bosqich. Yakuniy hisobot

1. Tavsiya narx va to'rt stsenariy (`ARCHITECTURE.md` 6-bo'lim).
2. `GET /products/:id/report`. Maslahatchi agent `summary` matnini yozadi; AI ishlamasa matn shablondan tuziladi (endpoint yiqilmaydi).
3. Ogohlantirishlar: tannarx bozor minimumidan yuqori, bozor ma'lumoti yetarli emas.

Qabul mezoni: to'liq ssenariy e2e testi (sessiya → mahsulot → xarajatlar → tasdiq → bozor → hisobot); javob `FRONTEND_API.md` 7-bo'limga maydonma-maydon mos.

### 9-bosqich. Fayl tahlili

1. `POST /products/:id/upload` (xlsx, csv, pdf, jpg, png; 10 MB), fon vazifasi.
2. Excel/CSV: `exceljs` bilan o'qib, AI `extract()` orqali xarajat qatorlariga aylantirish. PDF va rasm: to'g'ridan-to'g'ri AI modelga.
3. Natija `suggested` xarajatlar sifatida saqlanadi (`source: "file"`), odatdagi `costs/confirm` orqali tasdiqlanadi.

Qabul mezoni: `test/fixtures/` dagi namunaviy fayllarda test; noto'g'ri tur va katta fayl `400` qaytaradi.

### 10-bosqich. Demo tayyorgarligi

1. `fixtures/`: har endpoint uchun real javob namunasi (frontend MSW uchun), ishlayotgan API dan olingan.
2. `scripts/loadtest.ts`: 50 parallel foydalanuvchi; `/health`, `/calculation`, `/price-check` p95 < 100 ms, xatosiz.
3. Yig'ish ishlayotgan paytda API javob berishda davom etishini tekshirish.
4. `README.md`: o'rnatish, `.env` o'zgaruvchilari, ishga tushirish, bazani to'ldirish, testlar.
5. `FRONTEND_API.md` ni haqiqiy javoblar bilan solishtirib, farq bo'lsa hujjatni to'g'rilash.

Qabul mezoni: toza klondan `docker compose up` + `npm run seed` bilan to'liq demo ssenariysi ishlaydi; yuklama testi natijasi `PROGRESS.md` da.

## D. Yakuniy tekshiruv ro'yxati

- [ ] `npm run lint`, `build`, `test`, `test:e2e` o'tadi
- [ ] `docker compose up` bitta buyruq bilan hammasini ko'taradi
- [ ] `FRONTEND_API.md` dagi har endpoint `curl` bilan tekshirilgan
- [ ] To'liq ssenariy real AI kalit bilan kamida bir marta o'tkazilgan (yoki kalit yo'qligi `PROGRESS.md` da qayd etilgan)
- [ ] Bazada demo mahsulotlar uchun real e'lonlar bor (yoki manbalar yo'qligi qayd etilgan)
- [ ] Repoda sir yo'q, `.env.example` to'liq
- [ ] `PROGRESS.md` yakuniy holat, ma'lum cheklovlar va egadan kutilayotgan narsalar bilan yangilangan
