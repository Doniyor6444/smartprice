// Builds the backend architecture document (Uzbek) as a Word file.
const fs = require('fs');
const { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, ShadingType, HeadingLevel, AlignmentType, LevelFormat, BorderStyle, Footer, PageNumber } = require('docx');

const FONT = 'Arial';
const MONO = 'Consolas';
const WIDTH = 9026; // A4 with 1-inch margins, in DXA

// `code` and **bold** inside a line of text
function runs(text, base = {}) {
  return text.split(/(`[^`]+`|\*\*[^*]+\*\*)/).filter(Boolean).map((part) => {
    if (part.startsWith('`')) return new TextRun({ text: part.slice(1, -1), font: MONO, size: 20, ...base });
    if (part.startsWith('**')) return new TextRun({ text: part.slice(2, -2), bold: true, font: FONT, ...base });
    return new TextRun({ text: part, font: FONT, ...base });
  });
}
let stepsOpen = false;
let stepsInstance = 0;
const other = (value) => ((stepsOpen = false), value);
const h1 = (text) => other(new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun({ text, font: FONT })] }));
const h2 = (text) => other(new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun({ text, font: FONT })] }));
const p = (text) => other(new Paragraph({ spacing: { after: 120, line: 290 }, children: runs(text) }));
const li = (text) => other(new Paragraph({ numbering: { reference: 'bullets', level: 0 }, spacing: { after: 60, line: 280 }, children: runs(text) }));
// Each run of steps is its own list, numbered from 1.
const step = (text) => {
  if (!stepsOpen) stepsInstance += 1;
  stepsOpen = true;
  return new Paragraph({ numbering: { reference: 'steps', level: 0, instance: stepsInstance }, spacing: { after: 60, line: 280 }, children: runs(text) });
};
const code = (lines) => lines.split('\n').map((line, i, all) => new Paragraph({
  shading: { type: ShadingType.CLEAR, fill: 'F3F4F6' }, spacing: { after: i === all.length - 1 ? 160 : 0, line: 250 }, keepLines: true, keepNext: i < all.length - 1,
  children: [new TextRun({ text: line || ' ', font: MONO, size: 17 })],
}));
const border = { style: BorderStyle.SINGLE, size: 4, color: 'BFC5CD' };
const borders = { top: border, bottom: border, left: border, right: border };
function table(widths, head, rows) {
  const total = widths.reduce((a, b) => a + b, 0);
  const scaled = widths.map((w) => Math.round((w / total) * WIDTH));
  scaled[scaled.length - 1] += WIDTH - scaled.reduce((a, b) => a + b, 0);
  const cell = (text, i, header) => new TableCell({
    width: { size: scaled[i], type: WidthType.DXA }, borders, margins: { top: 70, bottom: 70, left: 110, right: 110 },
    shading: header ? { type: ShadingType.CLEAR, fill: 'E8EDF3' } : undefined,
    children: [new Paragraph({ spacing: { after: 0, line: 260 }, children: runs(text, header ? { bold: true, size: 20 } : { size: 20 }) })],
  });
  return [
    new Table({ width: { size: WIDTH, type: WidthType.DXA }, columnWidths: scaled, rows: [new TableRow({ tableHeader: true, children: head.map((t, i) => cell(t, i, true)) }), ...rows.map((r) => new TableRow({ cantSplit: true, children: r.map((t, i) => cell(t, i, false)) }))] }),
    new Paragraph({ spacing: { after: 140 }, children: [] }),
  ];
}

const body = [
  new Paragraph({ spacing: { after: 80 }, children: [new TextRun({ text: 'SmartPrice AI backend', font: FONT, size: 52, bold: true })] }),
  new Paragraph({ spacing: { after: 80 }, children: [new TextRun({ text: 'Arxitektura va LLM bilan ishlash', font: FONT, size: 32, color: '374151' })] }),
  new Paragraph({ spacing: { after: 320 }, border: { bottom: { style: BorderStyle.SINGLE, size: 8, color: '1F4E79', space: 6 } }, children: [new TextRun({ text: 'Backend dasturchi uchun qo\'llanma · holat: 2026-yil 3-dekabr', font: FONT, size: 20, color: '6B7280' })] }),

  h1('1. Bu hujjat nima haqida'),
  p('Hujjat loyihaga yangi qo\'shilgan backend dasturchi uchun yozilgan. O\'qib chiqqach, siz tizim qanday qismlardan iboratligini, so\'rov qanday yo\'l bosishini, til modeli (LLM) qayerda va qanday ishlatilishini, noutbukdagi lokal model serverga qanday ulanishini va yangi narsa qo\'shish uchun qaysi faylga qo\'l urishni bilasiz.'),
  p('SmartPrice AI tadbirkorga mahsulotining tannarxini suhbat orqali aniqlab beradi, raqobatchilar va rasmiy narxlar bilan solishtiradi va sotuv narxini tavsiya qiladi. Admin va regulyator bozorni kuzatadi: monopolistlar narxi oyma-oy ko\'rinadi. Yo\'nalish nomi: AI for market monitoring.'),
  ...table([28, 72], ['Narsa', 'Qayerda'], [
    ['Kod', '`backend/` papkasi (repozitoriy: `github.com/Doniyor6444/smartprice`)'],
    ['Ishlab turgan server', '`https://173-212-228-139.sslip.io/api/v1`, jonli hujjat `/api/v1/docs`'],
    ['Frontend uchun API', '`FRONTEND_API.md`, `ADMIN_API.md`, `FRONTEND_GUIDE.md`'],
    ['Qisqa arxitektura eslatmalari', '`ARCHITECTURE.md`'],
    ['Nima qilingan, nima qolgan', '`PROGRESS.md`'],
    ['Serverga qo\'yish', '`DEPLOY.md`'],
  ]),

  h1('2. Tizim bir qarashda'),
  p('Backend bitta NestJS ilovasi bo\'lib, ikki jarayon sifatida ishlaydi: **API** (HTTP so\'rovlarga javob beradi) va **worker** (uzoq davom etadigan ishlarni navbatdan olib bajaradi). Ikkalasi bir xil kod va bir xil modullardan foydalanadi.'),
  ...code([
    'Brauzer (frontend)',
    '      |  HTTPS, JSON va SSE',
    '      v',
    'Caddy (TLS)  -->  API jarayoni (NestJS + Fastify)  <-->  PostgreSQL',
    '                        |            |',
    '                        |            +--> Redis: kesh, so\'rov limiti, BullMQ navbati',
    '                        |                         |',
    '                        |                         v',
    '                        |                  Worker jarayoni (bozor yig\'ish, fayl o\'qish, jadval)',
    '                        v',
    '                  AiService (provayderlar zanjiri)',
    '                     1) Ollama  -- Tailscale -->  noutbuk, qwen3:8b',
    '                     2) OpenRouter (bulutdagi modellar)',
    '                     3) hech biri bo\'lmasa: qoidalarga asoslangan zaxira',
  ].join('\n')),
  ...table([24, 76], ['Qism', 'Vazifasi'], [
    ['API', 'Kirish, mahsulot, suhbat (SSE oqim), xarajatlar, hisob-kitob, hisobot, admin va regulyator yo\'llari'],
    ['Worker', 'Bozor tahlili (e\'lon yig\'ish), yuklangan fayldan xarajat o\'qish, kunlik rasmiy narx va katalog yangilash'],
    ['PostgreSQL', 'Barcha doimiy ma\'lumot. Sxema `prisma/schema.prisma` da'],
    ['Redis', 'BullMQ navbati, qisqa kesh, so\'rov va kirish urinishlari limiti'],
    ['Ollama (noutbuk)', 'Lokal til modeli. Serverga Tailscale xususiy tarmog\'i orqali ko\'rinadi'],
    ['OpenRouter', 'Bulutdagi modellar: zaxira, shuningdek internet qidiruvi va rasm o\'qish (lokal model bularni qila olmaydi)'],
  ]),

  h1('3. Texnologiyalar'),
  ...table([30, 70], ['Texnologiya', 'Nima uchun'], [
    ['Node.js, TypeScript (strict)', 'Butun backend'],
    ['NestJS 11 + Fastify', 'Modullar, bog\'liqliklarni kiritish (DI), HTTP'],
    ['Prisma 6 + PostgreSQL', 'Ma\'lumotlar bazasi va migratsiyalar'],
    ['Redis + BullMQ', 'Navbat, jadval bo\'yicha ishlar, kesh, limitlar'],
    ['Zod 4', 'Har bir kiruvchi ma\'lumot va modeldan kelgan har bir javobni tekshirish'],
    ['jose 5', 'JWT (6-versiyaga o\'tkazmang: u faqat ESM, Jest yuklay olmaydi)'],
    ['Jest', 'Unit testlar (`npm test`) va haqiqiy HTTP orqali e2e testlar (`npm run test:e2e`)'],
    ['Docker Compose + Caddy', 'Serverda ishga tushirish va HTTPS'],
  ]),

  h1('4. Kod tuzilmasi'),
  p('Har bir modul bitta ishga javob beradi. Controller faqat HTTP ni biladi, servis ish mantiqini bajaradi, hisob-kitob va tekshiruvlar imkon qadar **sof funksiyalar** sifatida alohida faylda turadi (ularni bazasiz test qilish oson).'),
  ...table([24, 76], ['Papka', 'Vazifasi'], [
    ['`common/`', 'Sozlamalar (`config.ts`), xatolar, uch tilli xabarlar (`i18n.ts`), Zod yordamchilari, SSE, guardlar (`auth/`)'],
    ['`modules/auth`', 'Google orqali kirish, access va refresh tokenlar. Shaxsni tekshirish `IdentityProvider` interfeysi ortida (testda soxta provayder)'],
    ['`modules/user`, `organization`', 'Foydalanuvchi, yuridik shaxs, STIR, ustun mavqeli korxonalar reyestri, monopolist holati'],
    ['`modules/admin`', '`/admin/*`: admin kirishi (email va parol), foydalanuvchilar, tashkilotlar, monopolist qarori'],
    ['`modules/product`', 'Mahsulot, bosqich (stage) mantiqi, nomni normallashtirish, mahsulot turini aniqlash'],
    ['`modules/knowledge`', 'Xarajat savollari: 24 ta faoliyat turi shabloni, AI topgan xarajat nomlari, qaysi savol navbatda ekanini hisoblash'],
    ['`modules/chat`', 'Suhbat: boshqariladigan va erkin rejim, javobni o\'qish, toollar, zaxira qoidalar'],
    ['`modules/cost`, `calculation`', 'Xarajatlar va tannarx, marja, zararsizlik nuqtasi (sof funksiyalar)'],
    ['`modules/ai`', 'Til modellari bilan yagona kirish nuqtasi: provayder interfeysi, Ollama, OpenRouter, zanjir'],
    ['`modules/collector`, `market`, `reference`, `catalog`', 'E\'lonlarni yig\'ish, rasmiy narxlar (Markaziy bank, NarxStat, UZEX), bozor statistikasi'],
    ['`modules/report`', 'Narx tavsiyasi, to\'rt stsenariy, yakuniy hisobot'],
    ['`modules/monitoring`', 'Bozor kuzatuvi: 499 mahsulotning oyma-oy narxi, regulyator ko\'rinishi, mock ma\'lumot generatori'],
    ['`modules/job`, `scheduler`, `upload`', 'Navbat va vazifa holati, jadval, fayl yuklash'],
    ['`scripts/`', 'Bir martalik buyruqlar: `refresh`, `enrich`, `seed:mock`, `admin-create` va boshqalar'],
    ['`data/`', 'Kod emas, ma\'lumot: shablonlar, katalog, reyestr, mock bozor. JSON ni o\'zgartirib, kodga tegmasdan xulq o\'zgartiriladi'],
  ]),

  h1('5. Bitta so\'rov qanday yo\'l bosadi'),
  step('**Guard.** `AuthGuard` access tokenni tekshiradi va foydalanuvchini aniqlaydi. `RolesGuard` admin yo\'llarini, `OnboardedGuard` ro\'yxatdan o\'tmagan foydalanuvchini to\'sadi.'),
  step('**Controller.** Faqat kirishni qabul qiladi: `parseInput(schema, body)` Zod sxemasi bilan tekshiradi. Xato bo\'lsa `400 VALIDATION_ERROR` va maydonlar ro\'yxati qaytadi.'),
  step('**Servis.** Ish mantiqi. Boshqa foydalanuvchining mahsuloti so\'ralsa, mavjudligini oshkor qilmaslik uchun `404` qaytadi.'),
  step('**Baza.** Faqat Prisma orqali. Murakkab statistika uchun `Prisma.sql` bilan parametrlangan so\'rov.'),
  step('**Javob.** DTO funksiyasi orqali (baza qatori to\'g\'ridan-to\'g\'ri qaytarilmaydi).'),
  p('Xatolar bir xil shaklda: `{ "error": { "code": "PRODUCT_NOT_FOUND", "message": "..." } }`. Kodda `throw AppError.notFound(\'KOD\')` yoziladi, xabar matni `i18n.ts` dan `Accept-Language` tiliga qarab olinadi (`uz`, `uz-Cyrl`, `ru`). Yangi xato kodi qo\'shsangiz, uch tilda xabarini ham qo\'shing.'),
  p('Suhbat va vazifa holati **SSE** (Server-Sent Events) orqali oqim bilan beriladi: javob harfma-harf, orasida `cost_added`, `stage`, `reset` kabi hodisalar keladi.'),

  h1('6. Kirish va rollar'),
  li('Tadbirkor faqat **Google** orqali kiradi: frontend Google ID tokenni yuboradi (`POST /auth/google`), backend uni tekshirib, o\'zining qisqa muddatli access tokeni (JWT) va refresh tokenini beradi. Refresh token bazada faqat xesh ko\'rinishida saqlanadi va har yangilashda almashtiriladi.'),
  li('Birinchi kirishda hisob turi tanlanadi: yakka tadbirkor yoki yuridik shaxs (STIR bilan). STIR ustun mavqeli korxonalar reyestrida bo\'lsa, holat `pending` bo\'ladi va admin tasdiqlaydi yoki rad etadi.'),
  li('Admin alohida kiradi: email va parol (`POST /admin/auth/login`). Birinchi admin `ADMIN_EMAIL` va `ADMIN_PASSWORD` sozlamalaridan yaratiladi. Noto\'g\'ri urinishlar IP bo\'yicha cheklanadi.'),
  li('Ishlab chiqish uchun `AUTH_DEV_LOGIN=true` bo\'lsa `POST /auth/dev-login` kalit bilan istalgan sotuvchi nomidan kirishga ruxsat beradi. Bu faqat sinov uchun; namoyishdan keyin o\'chirilishi kerak.'),

  h1('7. Asosiy jarayon: mahsulotdan narx tavsiyasigacha'),
  step('**Mahsulot yaratiladi** (`POST /products`). Nom normallashtiriladi, mahsulot turi 24 shablondan biriga moslanadi (avval kalit so\'zlar bilan, noaniq bo\'lsa model tanlaydi). Birinchi savol javobda qaytadi.'),
  step('**Suhbat** (`POST /products/:id/chat`). Har javobdan xarajat yozib boriladi. Bosqich `collecting_costs`.'),
  step('**Tannarx** har o\'zgarishda kodda qayta hisoblanadi (`GET /products/:id/calculation`): bir birlik tannarxi, o\'zgaruvchan va doimiy qism, zararsizlik nuqtasi.'),
  step('Barcha majburiy savollar yopilgach bosqich `ready_for_market` bo\'ladi. **Bozor tahlili** navbatga qo\'yiladi (`POST /products/:id/market/analyze`), worker e\'lonlarni yig\'adi, bosqich `analyzing_market`, keyin `done`.'),
  step('**Hisobot** (`GET /products/:id/report`): tavsiya etilgan narx, to\'rt stsenariy, raqobatchilar jadvali, rasmiy narxlar.'),

  h1('8. LLM qatlami qanday tuzilgan'),
  p('Butun kodda til modeliga faqat bitta joydan murojaat qilinadi: `AiService` (`modules/ai/ai.service.ts`). Hech bir modul OpenRouter yoki Ollama haqida bilmaydi. Bu ikki narsani beradi: provayderni almashtirish boshqa kodga tegmaydi, testlarda esa skriptlangan soxta provayder ishlatiladi (testlar hech qachon haqiqiy modelga bormaydi).'),
  h2('8.1. Provayder interfeysi'),
  ...code([
    'interface AiProvider {',
    '  name: string;',
    '  isConfigured(): boolean;',
    '  timeoutMs?: number;                      // shu provayder uchun alohida vaqt chegarasi',
    '  status?(): { ok: boolean };              // /health uchun',
    '  chat(params): Promise<string>;           // suhbat: oqim bilan matn, tool chaqiruvlari',
    '  extract<T>(params): Promise<T>;          // tuzilgan javob: Zod sxemasiga mos JSON',
    '}',
  ].join('\n')),
  p('Ikki xil chaqiruv bor. `extract` — "matnni o\'qib, shu shakldagi JSON qaytar" (masalan, javobdan miqdor va narxni ajratish). `chat` — foydalanuvchi bilan suhbat, bunda model **tool** chaqira oladi (xarajat yozish, hisobni olish va hokazo).'),
  h2('8.2. Provayderlar zanjiri'),
  p('`AI_PROVIDERS` sozlamasi tartibni belgilaydi, masalan `ollama,openrouter`. So\'rov birinchi provayderga boradi; u xato bersa, vaqtida javob bermasa yoki bu ishni qila olmasa, keyingisiga o\'tadi.'),
  li('Har provayderning **o\'z vaqt chegarasi** bor (`OLLAMA_TIMEOUT_MS`, `AI_TIMEOUT_MS`). Sekin birinchi provayder ikkinchisining vaqtini yemaydi.'),
  li('Suhbat navbati qayta boshlanmaydi, agar foydalanuvchiga matn allaqachon ketgan yoki tool ishlab bo\'lgan bo\'lsa (aks holda xarajat ikki marta yozilishi mumkin edi).'),
  li('Lokal model **internetdan qidira olmaydi va rasm, PDF o\'qiy olmaydi**. Ollama provayderi bunday so\'rovni darhol rad etadi va u OpenRouter ga o\'tadi.'),
  li('Ollama serveri javob bermasa (noutbuk o\'chiq yoki uxlab qolgan), 3 soniyalik tekshiruvdan keyin 60 soniya davomida unga murojaat qilinmaydi; so\'rovlar kutmasdan keyingi provayderga o\'tadi. Faqat ulanish uzilishi shunday qiladi; sekin javob (timeout) provayderni o\'chirmaydi.'),
  li('Hech bir provayder bo\'lmasa ham ilova ishlaydi: suhbat qoidalarga asoslangan zaxira bilan davom etadi, hisob-kitob esa umuman modelga bog\'liq emas.'),
  p('`GET /health` javobida `aiProviders: [{ name, ok }]` bor: qaysi provayder hozir ishlayotgani shu yerdan ko\'rinadi.'),
  h2('8.3. Model qaysi ishlarni qiladi'),
  ...table([27, 43, 30], ['Vazifa (`task`)', 'Nima qiladi', 'Qayerda'], [
    ['`normalize_product`', 'Mahsulot nomini tartibga keltiradi, qidiruv so\'zlarini beradi', '`product/`'],
    ['`pick_cost_template`', 'Kalit so\'zlar noaniq bo\'lsa, 24 turdan birini tanlaydi', '`knowledge/cost-template.service.ts`'],
    ['`generate_cost_questions`', 'Mahsulot uchun 3–8 ta xarajat nomini topadi', '`knowledge/question-generator.ts`'],
    ['`read_answer`', 'Sotuvchining murakkab javobidan miqdor, birlik va narxni ajratadi', '`chat/answer-reader.ts`'],
    ['`chat`', 'Erkin rejimda suhbat, toollar bilan', '`chat/chat.service.ts`'],
    ['`extract_costs`', 'Yuklangan chek yoki hisob-fakturadan xarajatlarni o\'qiydi', '`upload/`'],
    ['`judge_listings`, `enrich_listings`', 'Yig\'ilgan e\'lon shu mahsulotga tegishliligini tekshiradi, brend va holatini ajratadi', '`collector/`'],
    ['`web_prices`', 'Internetdan narx qidiradi (faqat OpenRouter)', '`collector/web-search.ts`'],
    ['`advise`', 'Hisobot uchun qisqa maslahat matni', '`report/`'],
  ]),
  p('Ikki daraja (tier) bor: `fast` (tez va arzon, suhbat va o\'qish uchun) va `main` (kuchliroq, maslahat uchun). OpenRouter da qaysi model ishlatilishi `OPENROUTER_MODEL_FAST` va `OPENROUTER_MODEL_MAIN` bilan belgilanadi; Ollama da bitta model (`OLLAMA_MODEL`).'),

  h1('9. Lokal model: noutbukdagi Ollama ga ulanish'),
  h2('9.1. Tarmoq'),
  p('Model egasining noutbukida (Windows) Ollama ichida ishlaydi. Noutbukning internetda ochiq manzili yo\'q, shuning uchun **Tailscale** ishlatiladi: bu qurilmalarni bitta xususiy tarmoqqa birlashtiradi va har biriga `100.x.x.x` manzil beradi. Backend shu manzilga oddiy HTTP so\'rov yuboradi.'),
  ...table([30, 70], ['Qadam', 'Nima qilinadi'], [
    ['Noutbukda', 'Ollama o\'rnatiladi, `ollama pull qwen3:8b`; `OLLAMA_HOST=0.0.0.0` (tarmoqdan qabul qilsin); xavfsizlik devorida 11434-port ochiladi; Tailscale ga kiriladi'],
    ['Backend turgan kompyuterda', 'Tailscale ga **o\'sha hisob** bilan kiriladi. Tekshirish: `curl http://<noutbuk manzili>:11434/api/tags`'],
    ['Backend sozlamasi', '`AI_PROVIDERS=ollama,openrouter` va `OLLAMA_BASE_URL=http://<noutbuk manzili>:11434`'],
  ]),
  p('Hozirgi holat: ishlab chiqish kompyuteri noutbukni ko\'radi va haqiqiy model bilan sinovdan o\'tgan. Production serverga Tailscale o\'rnatilgan, lekin hisobga kirish hali bajarilmagan, shuning uchun server hozircha faqat OpenRouter bilan ishlaydi.'),
  h2('9.2. Ollama bilan qanday gaplashamiz'),
  p('`modules/ai/ollama.provider.ts` Ollama ning o\'z API sidan foydalanadi: `POST /api/chat`. Muhim tafsilotlar:'),
  li('`think: false` — qwen3 "o\'ylaydigan" model; o\'ylash yoqilsa bir necha barobar sekin javob beradi.'),
  li('Tuzilgan javob uchun `format` maydoniga **JSON sxema** beriladi (Zod sxemasidan olinadi). Model sxemaga mos kelmasa, nima xato ekani aytilib bir marta qayta so\'raladi.'),
  li('Suhbat `stream: true` bilan: javob NDJSON (har qatorda bitta JSON) bo\'lib keladi va shu zahoti foydalanuvchiga uzatiladi. Oqim `done` siz tugasa, javob uzilgan deb hisoblanadi.'),
  li('Tool chaqiruvlari `message.tool_calls` da keladi; argumentlar Zod bilan tekshiriladi, xato bo\'lsa modelga tool natijasi sifatida qaytariladi. Bir navbatda ko\'pi bilan 6 aylanish.'),
  li('`keep_alive` (standart 30 daqiqa) modelni xotirada ushlab turadi; birinchi yuklanish 35 soniyagacha olishi mumkin, keyingilari darhol.'),
  h2('9.3. O\'lchangan natijalar (qwen3:8b, RTX 5070 8 GB)'),
  ...table([62, 38], ['O\'lchov', 'Natija'], [
    ['Murakkab javobni o\'qish ("250 gramm, kilosi 7500")', '1,0–1,5 soniya, uch tilda to\'g\'ri'],
    ['"Bunday xarajatim yo\'q", "oyiga 2 mln"', '0,4–0,7 soniya'],
    ['Oddiy javob ("35 ming", "yo\'q")', 'modelsiz, darhol'],
    ['Mahsulot yaratish', 'o\'zbekchada 1,4–2,3 s, ruschada 6,5 s'],
    ['Tezlik', 'taxminan 46 token/soniya, model to\'liq videokartada (5,6 GB)'],
  ]),
  p('**Muhim xulosa:** qwen3:8b javobni o\'qishni yaxshi bajaradi, lekin o\'zbekcha matn yoza olmaydi (ma\'nosiz va takror gaplar). Shuning uchun arxitektura modelga o\'zbekcha gap yozdirmaydigan qilib qurilgan (keyingi bo\'lim).'),

  h2('9.4. Lokal model internetdan qanday qidiradi'),
  p('Model o\'zi internetga chiqa olmaydi. Shuning uchun qidiruvni backend bajaradi: serverda o\'zimizning SearXNG xizmati turadi (docker-compose `searxng`, kalitsiz, tashqariga ochilmaydi). `OllamaProvider` so\'rovni unga yuboradi, natijalar matnini modelga beradi, model esa ulardan narxlarni ajratib JSON qaytaradi.'),
  li('`WEB_SEARCH_URL` berilmagan bo\'lsa, lokal model qidiruvni rad etadi va navbat OpenRouter ga o\'tadi.'),
  li('Modelning javobi qidiruv matni bilan solishtiriladi: natijada yo\'q narx tashlanadi, valyutani (so\'m yoki dollar) model emas, matn belgilaydi. Kichik model sinovda aynan shu ikki xatoni qilgan.'),
  li('O\'lchov: bitta mahsulot uchun ikki so\'rov, har biri taxminan 10 soniya, xarajatsiz.'),

  h1('10. Boshqariladigan suhbat (asosiy rejim)'),
  p('`CHAT_MODE` uch qiymat oladi: `guided`, `free`, `auto` (birinchi provayder Ollama bo\'lsa `guided`). Serverda `guided` yoqilgan. G\'oya: **savolni ilova beradi, model faqat javobni o\'qiydi, hisobni kod qiladi.** Kichik model shunda ishonchli ishlaydi.'),
  h2('10.1. Savollar qayerdan olinadi'),
  step('**Mahsulotning o\'z savollari** (`products.cost_questions`): mahsulot yaratilganda model shu mahsulot uchun xarajat nomlarini topadi ("Мука", "Стеклянные банки"), savol gapini esa kod tuzadi. Faqat `AI_QUESTION_LOCALES` da ko\'rsatilgan tillarda (standart `ru`), chunki model o\'zbekcha nomlarni sifatsiz yozadi. Takror, mahsulot nomining o\'zi yoki boshqa alifbodagi nom rad etiladi; uchtadan kam qolsa keyingi manbaga o\'tiladi.'),
  step('**Faoliyat turi shabloni** (`data/cost-templates.json`): 24 tur (nonvoyxona, tikuvchilik, sement, elektr ta\'minoti va boshqalar), 108 savol, uch tilda qo\'lda yozilgan.'),
  step('**Umumiy ro\'yxat** (`data/checklist.json`): shablon qamramagan majburiy kategoriyalar uchun.'),
  p('Qaysi savol navbatda ekanini `QuestionService` hisoblaydi. Shablon savoli kalit bo\'yicha yopiladi (`answered_components`), umumiy savol kategoriya bo\'yicha (`addressed_categories`).'),
  h2('10.2. Bitta navbat qanday o\'tadi'),
  step('Sotuvchi javob yozadi. Avval **qoidalar** sinab ko\'riladi (`guided-fallback.ts`): "35 ming", "1,2 mln", "yo\'q", "bilmayman" kabi oddiy javoblar modelsiz o\'qiladi.'),
  step('Javob murakkab bo\'lsa, model chaqiriladi (`read_answer`): u faqat miqdor, birlik, narx va turini qaytaradi.'),
  step('Kod javobni tekshiradi (`answer-reader.ts`) va hisoblaydi: birlikni o\'giradi (gramm → kg), ko\'paytiradi (0,25 kg × 7 500 = 1 875).'),
  step('Xarajat yoziladi, savol yopiladi, keyingi savol beriladi. Javob matni tayyor andozalardan tuziladi: "Rahmat, yozib oldim: Un — 1 875 so\'m (250 g × 7 500)."'),
  h2('10.3. Model adashsa nima bo\'ladi'),
  li('Model qaytargan **har bir raqam sotuvchi xabarida bo\'lishi shart**. Bo\'lmasa javob rad etiladi va savol qayta so\'raladi. Model raqam o\'ylab topa olmaydi.'),
  li('Foiz, chet el valyutasi, kun yoki hafta bo\'yicha davr, oraliq ("3–5 ming") qabul qilinmaydi; sotuvchidan aniq summa so\'raladi.'),
  li('Summa `MAX_MONEY` dan (1 trillion so\'m) oshmaydi; "45.000" 45 emas, 45 000 deb o\'qiladi.'),
  li('"Bilmayman" deyilsa, rasmiy narx bazasida mos narx bo\'lsa o\'sha ko\'rsatiladi, taxminiy raqam o\'ylab topilmaydi.'),
  li('Model umuman ishlamasa, suhbat to\'xtamaydi: qoidalar oddiy javoblarni o\'qiydi, murakkabida aniqroq yozish so\'raladi.'),

  h1('11. Erkin suhbat rejimi'),
  p('`CHAT_MODE=free` da model suhbatni o\'zi olib boradi va toollarni chaqiradi: `add_cost`, `suggest_costs`, `skip_cost_category`, `set_product_details`, `lookup_reference_price`, `check_product_online`, `get_calculation`, `start_market_analysis`, `nothing_to_record`. Bu rejim kuchli bulut modellari uchun mo\'ljallangan.'),
  li('Model toolga faqat sotuvchi aytgan summani yozishi mumkin; hisob natijasini faqat `get_calculation` dan oladi.'),
  li('Model tool chaqirishdan oldin yozgan matn ko\'pincha uning "o\'ziga eslatmasi" bo\'ladi. Bunday matn ekrandan olib tashlanadi (`reset` hodisasi) va javob tool natijasidan keyin yoziladi.'),
  li('Yozuvchi tool bilan birga kelgan matn javob sifatida qolishi mumkin, lekin faqat u sotuvchi tilida bo\'lsa (`chat/reply-language.ts`). Bu tekshiruv serverdagi jonli sinovda topilgan xatodan keyin qo\'shilgan: model inglizcha "The user gave... I\'ll record it" deb yozgan va shu javob bo\'lib ketgan edi.'),

  h1('12. AI adashmasligi uchun umumiy qoidalar'),
  li('**Arifmetikani model qilmaydi.** Tannarx, marja, zararsizlik, narx tavsiyasi — hammasi `calculation/` va `report/` dagi sof funksiyalarda.'),
  li('**Modeldan kelgan har javob Zod sxemasidan o\'tadi.** Mos kelmasa xato hisoblanadi, "taxminan to\'g\'ri" javob qabul qilinmaydi.'),
  li('**Tashqi matn ma\'lumot, buyruq emas.** E\'lon sarlavhalari, yuklangan fayllar va sotuvchi xabarlari promptda aniq ajratiladi; ular ichidagi ko\'rsatmalar bajarilmaydi.'),
  li('**Maslahat matnidagi har raqam hisoblangan bo\'lishi shart.** Aks holda matn tashlab yuboriladi va andozadagi matn ishlatiladi.'),
  li('**Xarajat cheklangan.** Katalogni AI bilan o\'qish `CATALOG_AI_MAX_OFFERS` bilan chegaralangan; OpenRouter kalitida oylik limit bor.'),

  h1('13. Bozor kuzatuvi va regulyator'),
  p('`modules/monitoring` 499 ta keng tarqalgan mahsulot va xizmatning oyma-oy narxlarini saqlaydi. Hozir ma\'lumot **mock**: `data/mock-market.json` katalogidan `mock-market.ts` dagi sof funksiya sotuvchilar va narxlarni hisoblab chiqadi. Tasodifiylik mahsulot va sotuvchi identifikatoridan olinadi, shuning uchun har safar bir xil bozor chiqadi va testlar aniq raqamlarni tekshira oladi.'),
  ...table([30, 28, 42], ['Yo\'l', 'Kim', 'Nimani ko\'radi'], [
    ['`/monitoring/*`', 'Har bir kirgan foydalanuvchi', 'Eng past, median, eng yuqori narx va rasmiy narx. Sotuvchi nomi yo\'q'],
    ['`/admin/regulator/*`', 'Admin (regulyator)', 'Monopolistlar nomi bilan, narxi oyma-oy, ogohlantirishlar. Tadbirkorlar faqat nomsiz bozor narxi'],
  ]),
  li('Standart davr **oxirgi 4 oy**; `months` parametri bilan 1 dan 24 gacha.'),
  li('Ogohlantirish ikki xil (`alerts.ts`): bir oyda 15% va undan ko\'p o\'sish; rasmiy narxdan 5% dan ko\'p yuqori narx. Bu signal, qonuniy xulosa emas — qonuniy chegaralar keyingi bosqichda qo\'shiladi.'),
  li('Mock ichida ataylab 6 ta holat qo\'yilgan (sement, shakar, un, gaz, benzin, issiq suv), hammasi oxirgi 4 oyda.'),
  li('O\'qiydigan kod ma\'lumot mock ekanini bilmaydi. Haqiqiy narxlar shu jadvallarga yozilsa, API o\'zgarmaydi.'),
  li('`MONITORING_SEED_MOCK=true` bo\'lsa (faqat demo muhit, standart `false`), server jadvallar bo\'sh yoki ma\'lumot joriy oydan orqada qolganda ularni mock bilan qayta to\'ldiradi. Haqiqiy narxlar yig\'iladigan muhitda o\'chiq turadi. Qo\'lda: `npm run seed:mock`.'),
  li('Sotuvchiga ko\'rinadigan bozor raqamlari faqat nomsiz tadbirkorlar narxidan va guruhda kamida 3 sotuvchi bo\'lganda chiqadi; monopolist narxi faqat regulyator yo\'llarida.'),

  h2('13.1. Qonuniy narx qoidalari'),
  p('Manba ikki qaror: VM 54-son (05.02.1999) xarajatlar tarkibini, VM 722-son (29.12.2023) monopolist narxlarini belgilaydi. Ikkalasi `modules/legal` da sof funksiyalar sifatida yozilgan: bazaga ham, modelga ham murojaat qilmaydi.'),
  li('`cost-structure.ts`: har xarajat qaror guruhiga tushadi (moddiy, mehnat, amortizatsiya, sotish, ma\'muriy, moliyaviy va h.k.). Jarima va penya tannarxga kiritilmaydi va alohida ko\'rsatiladi.'),
  li('`price-rules.ts`: faqat tasdiqlangan monopolistga qo\'llanadi. Rentabellik = sof foyda ÷ asosli xarajat. Signallar: narxni deklaratsiya qilish, tarifdan baland narx (asossiz daromad va tushumning 5% jarimasi), tannarxdan past narx, statistik o\'rtachadan baland narx. Har signalda qaror bandi bor.'),
  li('Qaror rentabellikka raqamli chegara qo\'ymaydi, shuning uchun kodda ham bunday chegara yo\'q. Signallar dastlabki tekshiruv, rasmiy xulosa emas.'),
  h2('13.2. Solishtirish'),
  p('`GET /products/:id/comparison` tadbirkorning mahsulotini kuzatuvdagi mahsulot bilan yonma-yon qo\'yadi: oyma-oy bozor va rasmiy narx, tannarx tarkibi, narxlar jadvali (zararsiz narxdan rasmiy narxgacha), foyda egri chizig\'i, tavsiya va qonuniy tekshiruv. Model chaqirilmaydi.'),
  li('Mahsulot katalogga nomi bo\'yicha bog\'lanadi (`benchmark-match.ts`, uch tilda, o\'lcham so\'zlarisiz) yoki foydalanuvchi o\'zi tanlaydi (`PUT /products/:id/benchmark`).'),
  li('Monopolist uchun tarifli mahsulotda tavsiya narx tarifning o\'zi; undan baland narx taklif qilinmaydi.'),
  li('Regulyator tomonda har ogohlantirishga hisob qo\'shiladi: keskin o\'sishni tannarx tushuntiradimi; tarifdan baland sotishda asossiz daromad va ehtimoliy jarima.'),
  h2('13.3. Admin uchun nomsiz bozor'),
  p('`GET /admin/market/overview`: kategoriyalar bo\'yicha narx indeksi, eng ko\'p qimmatlagan va arzonlagan mahsulotlar, hududlar bo\'yicha sotuvchilar soni va platformadagi haqiqiy foydalanuvchilar kiritgan tannarxlar. Hech bir tadbirkor nomi yo\'q; har raqam ortida kamida 3 sotuvchi turadi.'),

  h1('14. Ma\'lumotlar bazasi'),
  ...table([34, 66], ['Jadval', 'Nima saqlanadi'], [
    ['`users`, `refresh_tokens`', 'Foydalanuvchilar (rol, hisob turi, bloklangan), refresh token xeshlari'],
    ['`organizations`, `dominant_entities`', 'Yuridik shaxs va monopolist holati; ustun mavqeli korxonalar reyestri (mock)'],
    ['`products`', 'Mahsulot, bosqich, soliq va komissiya foizlari, shablon, yopilgan savollar, AI topgan savollar'],
    ['`costs`, `messages`', 'Xarajatlar va suhbat tarixi'],
    ['`listings`, `market_results`', 'Yig\'ilgan e\'lonlar va mahsulotga tegishli tahlil natijasi'],
    ['`reference_prices`, `exchange_rates`', 'Rasmiy narxlar va valyuta kursi'],
    ['`jobs`', 'Fon vazifalari holati'],
    ['`monitored_products`, `monitored_sellers`, `monitored_prices`, `monitored_official_prices`', 'Bozor kuzatuvi (hozircha mock)'],
  ]),
  p('Migratsiya yozish: sxemani o\'zgartiring, so\'ng `prisma migrate diff --from-schema-datasource ... --to-schema-datamodel ... --script` bilan SQL oling va `prisma/migrations/<sana>_<nom>/migration.sql` ga qo\'ying. `prisma migrate dev` ishlab chiqish kompyuterida ishlamaydi (soya bazada `pg_trgm` yo\'q). Qo\'llash: `npx prisma migrate deploy`; serverda bu API konteyneri ishga tushganda o\'zi bajariladi.'),

  h1('15. Sozlamalar'),
  p('Barcha sozlamalar `common/config.ts` da Zod sxemasi bilan e\'lon qilingan va muhit o\'zgaruvchilaridan o\'qiladi (`backend/.env`, namunasi `.env.example`). Eng muhimlari:'),
  ...table([36, 64], ['O\'zgaruvchi', 'Ma\'nosi'], [
    ['`DATABASE_URL`, `REDIS_URL`', 'Baza va Redis manzili'],
    ['`JWT_SECRET`, `GOOGLE_CLIENT_ID`', 'Token imzosi; Google kirish tugmasi uchun Client ID'],
    ['`ADMIN_EMAIL`, `ADMIN_PASSWORD`', 'Birinchi administrator'],
    ['`AI_PROVIDERS`', 'Provayderlar tartibi: `ollama`, `openrouter` (vergul bilan)'],
    ['`OLLAMA_BASE_URL`, `OLLAMA_MODEL`', 'Lokal model manzili va nomi (standart `qwen3:8b`)'],
    ['`OLLAMA_TIMEOUT_MS`, `OLLAMA_KEEP_ALIVE`', 'Bir so\'rov uchun vaqt (60 s); model xotirada turadigan vaqt (30 daqiqa)'],
    ['`OPENROUTER_API_KEY`, `OPENROUTER_MODEL_*`', 'Bulut modellari'],
    ['`CHAT_MODE`', '`guided`, `free` yoki `auto`'],
    ['`AI_QUESTION_LOCALES`', 'Qaysi tillarda model xarajat nomlarini topadi (standart `ru`)'],
    ['`MONITORING_SEED_MOCK`', 'Demo: kuzatuv jadvallarini joriy oygacha mock bilan to\'ldirib turish (standart `false`)'],
    ['`RUN_WORKER_IN_API`, `SCHEDULER_ENABLED`', 'Workerni API ichida ishlatish; jadval bo\'yicha yig\'ish'],
    ['`AUTH_DEV_LOGIN`, `AUTH_DEV_LOGIN_KEY`', 'Sinov uchun Google siz kirish'],
  ]),
  p('Maxfiy qiymatlar (kalitlar, parollar) hech qachon repozitoriyga qo\'shilmaydi: repozitoriy ochiq.'),

  h1('16. Ishga tushirish, testlar, serverga qo\'yish'),
  ...code([
    'cd backend',
    'npm install',
    'npx prisma migrate deploy        # jadvallar',
    'npm run build && npm start       # API, standart port 4000',
    'node dist/worker.js              # worker (yoki RUN_WORKER_IN_API=true)',
    '',
    'npm test                         # unit testlar',
    'npm run test:e2e                 # haqiqiy HTTP orqali, alohida test bazasida',
    'npm run lint',
  ].join('\n')),
  li('Testlar hech qachon haqiqiy modelga, Google ga yoki internetga bormaydi: soxta AI provayder (`AI_PROVIDER=fake`) va soxta shaxs provayderi ishlatiladi. Ollama provayderi soxta HTTP server bilan sinaladi.'),
  li('Ish tartibi: avval test yoziladi va uning yiqilishi ko\'riladi, keyin kod yoziladi. Xato topilsa, avval uni takrorlaydigan test yoziladi.'),
  li('Serverda: `git pull --ff-only && docker compose up -d --build`. Konteynerlar: `db`, `redis`, `api`, `worker`, `caddy`. Bazadan har kecha zaxira nusxa olinadi.'),

  h1('17. Yangi narsa qo\'shish'),
  ...table([30, 70], ['Nima kerak', 'Qayerga qo\'l uriladi'], [
    ['Yangi AI provayder', '`AiProvider` ni amalga oshiradigan sinf va `ai.service.ts` dagi `buildProviders` ga bir qator; `AI_PROVIDERS` ro\'yxatiga nom'],
    ['Model uchun yangi vazifa', 'Zod sxema yozing va `ai.extract({ task, system, prompt, schema })` chaqiring. Testda `fake.onExtract(task, ...)` bilan javobni skriptlang'],
    ['Yangi faoliyat turi yoki savol', '`data/cost-templates.json` (kodga tegilmaydi); kalit so\'zlar ham shu faylda'],
    ['Yangi endpoint', 'Controller (Zod sxema bilan `parseInput`), servis, DTO; e2e test; `FRONTEND_API.md` yoki `ADMIN_API.md` ga tavsif'],
    ['Yangi xato kodi', '`AppError` va `i18n.ts` da uch tilda xabar'],
    ['Yangi fon ishi', '`job/` da vazifa turi va worker ishlovchisi; jadval bo\'yicha bo\'lsa `scheduler/`'],
    ['Mock o\'rniga haqiqiy narxlar', '`monitored_*` jadvallariga yozadigan yig\'uvchi; o\'qish kodi va API o\'zgarmaydi'],
  ]),

  h1('18. Ma\'lum cheklovlar va qolgan ishlar'),
  li('Google kirish haqiqiy hisob bilan hali tasdiqlanmagan (`GOOGLE_CLIENT_ID` serverda o\'rnatilgan).'),
  li('Noutbuk o\'chiq yoki uyquda bo\'lsa, so\'rovlar OpenRouter ga o\'tadi.'),
  li('Lokal model bitta so\'rovni bir vaqtda bajaradi; bir necha foydalanuvchi bilan tezlik o\'lchanmagan.'),
  li('Kuzatuv ma\'lumoti mock; ogohlantirish chegaralari (15%, 5%) o\'zimizniki, qarordan emas. Qonuniy tekshiruv dastlabki signal.'),
  li('VM 722 ning 2-ilovasi (tartibga solinadigan tovarlar ro\'yxati) olinmagan; o\'rniga katalogdagi tarif belgisi ishlatiladi.'),
  li('Lokal qidiruv tashqi qidiruv tizimlariga bog\'liq: ular to\'sib qo\'ysa natija bo\'sh qaytadi.'),
  li('So\'z bilan yozilgan sonlar ("ikki yuz ming") o\'qilmaydi, raqam bilan yozish so\'raladi.'),
  ...table([12, 58, 30], ['Bosqich', 'Mazmuni', 'Holati'], [
    ['1', 'Kirish va rollar, monopolist holati', 'Bajarildi'],
    ['2', 'Lokal model, mahsulotga qarab savollar', 'Bajarildi'],
    ['3', 'Mock ma\'lumot: 499 mahsulot, oyma-oy narxlar', 'Bajarildi'],
    ['4', 'Qonuniy narx qoidalari (VM 722-son, 54-son)', 'Bajarildi'],
    ['5', 'Sotuvchi narxini bozor va rasmiy narx bilan solishtirish API si', 'Bajarildi'],
    ['6', 'Admin diagrammalari va regulyator', 'Bajarildi'],
    ['7', 'Lokal model uchun internet qidiruvi', 'Bajarildi'],
    ['8', 'Frontend uchun hujjatlar', 'Bajarildi'],
  ]),
];

const heading = (size, before, color) => ({ run: { font: FONT, size, bold: true, color }, paragraph: { spacing: { before, after: 120 }, keepNext: true } });
const doc = new Document({
  creator: 'SmartPrice AI',
  title: 'SmartPrice AI backend: arxitektura va LLM bilan ishlash',
  styles: { default: { document: { run: { font: FONT, size: 22 } }, heading1: heading(30, 360, '1F4E79'), heading2: heading(24, 240, '1F2937') } },
  numbering: {
    config: [
      { reference: 'bullets', levels: [{ level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 540, hanging: 270 } } } }] },
      { reference: 'steps', levels: [{ level: 0, format: LevelFormat.DECIMAL, text: '%1.', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 540, hanging: 360 } } } }] },
    ],
  },
  sections: [{
    properties: { page: { margin: { top: 1440, bottom: 1440, left: 1440, right: 1440 } } },
    footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: 'SmartPrice AI backend · ', font: FONT, size: 16, color: '6B7280' }), new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: 16, color: '6B7280' })] })] }) },
    children: body,
  }],
});

Packer.toBuffer(doc).then((buffer) => {
  fs.writeFileSync(process.argv[2], buffer);
  console.log('written', process.argv[2], buffer.length, 'bytes');
});
