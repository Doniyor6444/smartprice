# SmartPrice AI (SMP) — ish rejasi

Holat: **tasdiqlangan (2026-11-15)**. Bajariladigan vazifalar: `CLAUDE_TASKS.md`.

Bog'liq hujjatlar:

- `ARCHITECTURE.md` — backend arxitekturasi
- `FRONTEND_API.md` — frontend jamoasi uchun API (input/output)

## 1. Foydalanuvchi oqimi

1. **Kirish.** Salomlashuv yozuvi va bitta input: "Qaysi mahsulot narxini hisoblaymiz?"
2. **Mahsulot.** Foydalanuvchi mahsulotni erkin matnda yozadi. AI yetishmagan narsani so'raydi: o'lchov birligi, oylik hajm, hudud, korxona turi.
3. **Xarajatlar suhbati.** AI muloyim va ketma-ket, bittadan savol beradi: xomashyo, qadoq, mehnat, **logistika**, ijara, kommunal, reklama, soliq, komissiya, brak.
4. **AI tavsiyalari.** Foydalanuvchi bilmasa yoki aytmasa, AI mahsulot va korxona turiga qarab xarajat taklif qiladi (taxminiy summa bilan). Har taklif **checkbox** bilan chiqadi: foydalanuvchi belgilaydi, summani tuzatadi, tasdiqlaydi.
5. **Bozor tahlili.** Backend raqobatchi narxlarini topadi (bazadan yoki jonli yig'ib).
6. **Natija.**
   - 1 dona tannarx va uning taqsimoti
   - Bozor: eng past, o'rtacha, eng yuqori narx
   - Do'konlar jadvali (Do'kon 1…N: nomi, narxi, manba, havola) va shu qatorda "Siz" o'rni
   - Tavsiya narx (tannarxdan yuqori, bozor narxiga yaqin)
   - Stsenariylar: "shuncha sotsangiz, donasiga shuncha, oyiga shuncha foyda"

Eslatma: raqobatchining **tannarxini** bilib bo'lmaydi, jadvalda ularning **sotuv narxi** ko'rsatiladi.

## 2. Bozor ma'lumoti: mock emas, gibrid

Qaror: **soxta (mock) narx yozilmaydi.** Uch qatlam ishlaydi:

| Qatlam | Qachon | Tezlik |
|---|---|---|
| 1. Oldindan yig'ilgan real baza | Hakatongacha Telegram kanallar va saytlardan yig'ib, bazaga yoziladi | Darhol |
| 2. Jonli yig'ish | Mahsulot bazada topilmasa, fon vazifasi sifatida ishga tushadi | 10–40 s |
| 3. "Ma'lumot yetarli emas" | Jonli yig'ish ham 3 tadan kam e'lon topsa | Darhol |

Shunday qilib "hamma mahsulot" ishlaydi: mashhurlari bazadan darhol, qolganlari jonli qidiruvdan. Har narxda manba havolasi va yig'ilgan sana turadi. Frontend ishlab chiqishi uchun alohida `fixtures/` (namuna javoblar) bo'ladi, ular faqat frontend testida ishlatiladi.

Manbalar ro'yxati `sources.json` faylida turadi (sizdan kutiladi, 4-bo'limga qarang).

## 3. Texnologiyalar

| Qism | Tanlov |
|---|---|
| API | NestJS + Fastify adapteri, TypeScript |
| Baza | PostgreSQL + Prisma |
| Navbat va kesh | Redis + BullMQ (og'ir ishlar fonda, API qotmaydi) |
| Jonli javob | SSE (chat oqimi va vazifa holati) |
| AI | Provayder interfeysi ortida; kalitlar faqat backend `.env` da |
| Yig'uvchilar | Telegram: GramJS; saytlar: fetch + cheerio |
| Ishga tushirish | Docker Compose (`api`, `worker`, `db`, `redis`) |
| Test | Jest (unit), Supertest (API e2e) |

## 4. Sizdan kerak bo'ladigan narsalar

1. **AI provayder va API kalit** (Anthropic, OpenAI yoki boshqa).
2. **Telegram API** `api_id` va `api_hash` (my.telegram.org), kanallar ro'yxati.
3. **Saytlar ro'yxati** (sizda bor deb yozgansiz).
4. Demo uchun 5–10 ta **asosiy mahsulot** (bazaga birinchi bo'lib shular yig'iladi).

Bular bo'lmasa ham ish boshlanadi: AI va yig'uvchilar interfeys ortida yoziladi, kalit kelganda ulanadi.

## 5. Bosqichlar

| # | Bosqich | Natija | Tekshiruv |
|---|---|---|---|
| 0 | Loyiha asosi | NestJS, Prisma, Docker Compose, `/health`, Swagger | `docker compose up` ishlaydi |
| 1 | Mahsulot va xarajatlar | CRUD, checkbox bilan tasdiqlash endpointi | e2e testlar |
| 2 | Hisoblash moduli | Tannarx, narx, marja, zararsizlik, stsenariylar | unit testlar (chegaraviy holatlar bilan) |
| 3 | Xarajat bilim bazasi | Korxona turi bo'yicha checklist, logistika majburiy | unit test |
| 4 | AI chat | SSE oqim, toollar, tavsiya kartalari | soxta AI provayder bilan e2e + real kalit bilan qo'lda |
| 5 | Bozor bazasi | Jadvallar, qidiruv, statistika, do'konlar jadvali | unit + e2e |
| 6 | Yig'uvchilar | Telegram va saytlar, AI bilan narx ajratish, tozalash | saqlangan HTML/xabar namunalarida test |
| 7 | Jonli yig'ish | BullMQ vazifa, holat endpointi, kesh | e2e |
| 8 | Yakuniy hisobot | Bitta `report` endpointi | e2e, to'liq stsenariy |
| 9 | Fayl tahlili | Excel/PDF/rasm → xarajat qatorlari | namunaviy fayllarda test |
| 10 | Demo tayyorgarligi | Bazani to'ldirish, yuklama testi, README | 50 parallel so'rovda qotmasligi |

## 6. Tasdiqlangan qarorlar

| Savol | Qaror |
|---|---|
| Bozor ma'lumoti | Gibrid: oldindan yig'ilgan real baza + jonli qidiruv |
| AI provayder | Faqat OpenRouter: bitta kalit, modellar `.env` da OpenRouter id lari bilan tanlanadi |
| Kirish | Login yo'q, anonim sessiya |
| Fayl tahlili | MVP ga kiradi (9-bosqich majburiy) |
| Tillar | O'zbek lotin, o'zbek kirill, rus |
