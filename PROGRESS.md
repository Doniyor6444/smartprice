# PROGRESS — SmartPrice AI backend

Oxirgi yangilanish: 2026-11-15. Davom ettirish uchun: shu faylni, keyin `git log` ni o'qing.

## Holat

`CLAUDE_TASKS.md` dagi 0–10 bosqichlar bajarildi. Real Gemini bilan suhbat, bozor tahlili va hisobot uch tilda sinaldi. Tekshirilmagani (pastda): Claude adapteri va Docker.

| Bosqich | Holat | Izoh |
|---|---|---|
| 0. Loyiha asosi | Bajarildi | NestJS 11 + Fastify, Prisma 6, `/health`, Swagger `/docs` |
| 1. Sessiya, mahsulot, xarajatlar | Bajarildi | |
| 2. Hisoblash | Bajarildi | 29 unit test |
| 3. Checklist | Bajarildi | 4 korxona turi × 13 band, 3 tilda |
| 4. AI qatlami va chat | Bajarildi | Gemini real sinaldi; Claude adapteri real sinalmagan; zaxira yo'riqchi |
| 5. Bozor bazasi | Bajarildi | |
| 6. Yig'uvchilar | Bajarildi | OLX + 18 Telegram kanal |
| 7. Jonli yig'ish | Bajarildi | BullMQ |
| 8. Hisobot | Bajarildi | |
| 9. Fayl tahlili | Bajarildi | pdf/rasm uchun AI kaliti shart |
| 10. Demo tayyorgarligi | Bajarildi | fixtures, loadtest, README |
| 11. Serverga tayyorlash | Bajarildi, Docker ishga tushirilmagan | `DEPLOY.md`, production compose, Caddy (HTTPS), IP limiti |

## Tekshiruv natijalari (2026-11-15)

| Tekshiruv | Natija |
|---|---|
| `npm run lint` | Toza |
| `npm run build` | O'tdi |
| `npm test` | 140 / 140 |
| `npm run test:e2e` | 46 / 46 (ketma-ket 6 marta toza) |
| `npm run loadtest` (50 parallel, 4300 so'rov, AI o'chiq) | 1780 so'rov/s, 0 xato; tez endpointlarning eng yomon p95 i 44 ms |
| IP limiti | Bitta IP dan 120 sessiyadan keyin `429` qaytdi |
| `npm run collect` | 10 mahsulot bo'yicha 567 real e'lon bazaga yozildi (AI siz saralangan) |
| Real Gemini, o'zbek lotin ("Uy sharoitida tort") | Xarajatlarni tool bilan yozdi, mavzudan tashqari savolni rad etdi, yashirin xarajatlarni checkbox qilib taklif qildi |
| Real Gemini, rus ("Мужская футболка") | 1-3 s javob; partiya xarajatini (1000 dona uchun 6 mln) to'g'ri yozdi; bozor 53 e'lon, mediana 90 000, tavsiya 87 500 |
| Real Gemini, o'zbek kirill ("Сомса") | Bir xabardan 3 xarajat va soliq foizini yozdi; tannarx 6 667, tavsiya 13 000 |

### Real AI sinovida topilib tuzatilgan xatolar

1. Asosiy model band (503) yoki jim bo'lsa suhbat 90 soniya osilib qolardi. Endi modellar ro'yxati ketma-ket sinaladi, band model 2 daqiqa (kunlik limit tugasa 1 soat) chetlab o'tiladi.
2. AI tool chaqirib bo'lgach uzilsa foydalanuvchi xato ko'rardi. Endi yo'riqchining navbatdagi savoli bilan davom etadi.
3. AI takliflari takrorlanardi va tartibi ba'zan almashardi (e2e test tasodifiy yiqilardi). Tuzatildi.
4. "Сомса" qidiruvi pech va ijara e'lonlarini qaytarib, mediana 810 000 so'm chiqqan edi. Endi narxi tannarxdan 10 barobar uzoq e'lonlar boshqa mahsulot deb chiqarib tashlanadi.
5. Soliq foizi aytilganda checklist soliqni yana oylik summa sifatida so'rardi. Tuzatildi.
6. Rus va kirill hisobotida valyuta "so'm" deb yozilardi. Endi "сум" / "сўм".

## Tekshirilmagan

1. **Claude adapteri.** `ANTHROPIC_API_KEY` yo'q, shuning uchun Claude ga biror marta ham real so'rov yuborilmagan. Adapter SDK hujjati bo'yicha yozilgan va kompilyatsiyadan o'tadi.
2. **Docker.** Bu kompyuterda Docker ga ruxsat yo'q (`permission denied` on docker.sock). `docker compose config` sintaksisni qabul qildi, lekin konteynerlar ishga tushirilmagan. Xususan `USER node` ostida `prisma migrate deploy` ishlashi tekshirilmagan.
3. **Asosiy Gemini modellari bilan to'liq suhbat.** Bepul tarifda `gemini-3.8-flash` va `gemini-3.5-flash` ning kunlik limiti (20 so'rov) sinov paytida tugadi. Ular bilan bir necha navbat ishladi; to'liq suhbat, bozor tahlili va hisobot `gemini-3.5-flash-lite` da o'tkazildi.
4. **AI hakam bilan to'liq bozor yig'ish.** Bazadagi 567 e'lon AI siz saralangan. Bitta jonli yig'ishda AI hakamning bir to'plami bo'sh javob qaytardi va qoidalarga o'tildi; sababi aniqlanmagan (endi bunday holda keyingi model sinaladi, tugash sababi logga yoziladi).
5. **PDF va rasm o'qish** real AI bilan sinalmagan.

## Rejadan chetlanishlar

- **Telegram:** GramJS o'rniga ochiq veb-ko'rinish (`t.me/s/<kanal>?q=`). API kalit va telefon raqam kerak emas.
- **Saytlar:** faqat OLX. asaxiy.uz, uzum.uz, glotr.uz, prom.uz `robots.txt` da qidiruvni botlar uchun yopgan, shuning uchun adapter yozilmadi.
- **Agentlar:** narx ajratuvchi va moslik tekshiruvchi bitta "e'lon hakami"ga birlashtirildi (AI chaqiruvlari ikki barobar kam).
- **Bozor keshi:** Redis o'rniga `listings` jadvalining o'zi kesh vazifasini bajaradi (30 kun).
- **Qo'shimcha:** qoidaga asoslangan zaxira chat; `POST /costs/skip`; `GET /jobs/:id/stream`.
- **Bozor tahlili sharti (REST):** kamida bitta tasdiqlangan xarajat. Chat orqali esa barcha majburiy kategoriyalar yopilgan bo'lishi shart.
- **NestJS 11** (12 emas): 12-versiya faqat ESM, Jest bilan barqaror ishlamadi.
- **e2e testlar** Supertest o'rniga haqiqiy HTTP (`fetch`) orqali.

## Ma'lum cheklovlar

- AI siz e'lonlarni saralash qo'pol: nom bo'yicha kalit so'z. Masalan "futbolka" qidiruvida bolalar futbolkasi ham kiradi. AI kaliti bilan hakam agent buni filtrlaydi.
- OLX qidiruvi ba'zi so'zlarga (masalan "tort") aloqasiz e'lonlar qaytaradi; bunday mahsulotlar uchun Telegram kanallari asosiy manba. Qandolat bo'yicha kanal bitta (`bento_torty`), ko'paytirish kerak.
- AI siz bazadagi e'lonlar faqat nom deyarli bir xil bo'lganda topiladi ("futbolka" ↔ "Futbolka"). "Erkaklar futbolkasi" jonli qidiruvga ketadi. AI normalizator ikkalasini bitta kalitga keltiradi.
- Zaxira chat partiya xarajatini oylik hajmga bo'ladi (partiya hajmini so'ray olmaydi).
- Bepul Gemini tarifi demo uchun yetmaydi: har modelga kuniga 20 so'rov. To'lovli kalit kerak (`DEPLOY.md`).
- `gemini-3.5-flash-lite` soliq foizini bir marta saqlamay o'tkazib yubordi (prompt kuchaytirildi, keyingi sinovda saqladi). Kuchsizroq modelda bunday holat qaytalanishi mumkin.
- Narx bo'yicha filtr (tannarxdan 10 barobar) qo'pol himoya: qog'oz paket kabi arzon aloqasiz e'lonlarni ushlamaydi, buni AI hakam qilishi kerak.
- Dollardagi narxlar `.env` dagi `USD_RATE` (12 800) bilan o'tkaziladi; kursni yangilab turish kerak.

## Egadan kutilayotgan

1. To'lovli AI kaliti: Google AI Studio da to'lovni yoqish yoki `ANTHROPIC_API_KEY`. Keyin `npm run collect` ni qayta ishga tushirish (e'lonlar AI bilan saralanadi).
2. Server (VPS) va domen; `DEPLOY.md` bo'yicha ko'tarish.
3. Demo uchun asosiy mahsulotlar ro'yxati (keyin `npm run collect -- "..."`).
4. Qo'shimcha Telegram kanallar (ayniqsa oziq-ovqat va qandolat) — `backend/data/sources.json`.

## Lokal muhit (shu kompyuter)

- PostgreSQL: foydalanuvchi klasteri, port 5433 (`~/.local/share/ixtibor-pg`), rol `smp`, bazalar `smp_dev` va `smp_test`. Parol `backend/.env` da.
- Redis: tizimniki, 6379; dev uchun 3-baza, testlar uchun 4-baza.
- Docker ishlatib bo'lmaydi.
