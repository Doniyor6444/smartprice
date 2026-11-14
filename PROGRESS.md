# PROGRESS — SmartPrice AI backend

Oxirgi yangilanish: 2026-11-15. Davom ettirish uchun: shu faylni, keyin `git log` ni o'qing.

## Holat

`CLAUDE_TASKS.md` dagi 0–10 bosqichlar bajarildi. Ikki narsa tekshirilmagan (pastda): real AI model bilan suhbat va Docker.

| Bosqich | Holat | Izoh |
|---|---|---|
| 0. Loyiha asosi | Bajarildi | NestJS 11 + Fastify, Prisma 6, `/health`, Swagger `/docs` |
| 1. Sessiya, mahsulot, xarajatlar | Bajarildi | |
| 2. Hisoblash | Bajarildi | 29 unit test |
| 3. Checklist | Bajarildi | 4 korxona turi × 13 band, 3 tilda |
| 4. AI qatlami va chat | Bajarildi, real model bilan sinalmagan | Claude va Gemini adapterlari, zaxira yo'riqchi |
| 5. Bozor bazasi | Bajarildi | |
| 6. Yig'uvchilar | Bajarildi | OLX + 18 Telegram kanal |
| 7. Jonli yig'ish | Bajarildi | BullMQ |
| 8. Hisobot | Bajarildi | |
| 9. Fayl tahlili | Bajarildi | pdf/rasm uchun AI kaliti shart |
| 10. Demo tayyorgarligi | Bajarildi | fixtures, loadtest, README |

## Tekshiruv natijalari (2026-11-15)

| Tekshiruv | Natija |
|---|---|
| `npm run lint` | Toza |
| `npm run build` | O'tdi |
| `npm test` | 137 / 137 |
| `npm run test:e2e` | 45 / 45 |
| `npm run loadtest` (50 parallel, 4300 so'rov) | 1785 so'rov/s, 0 xato; p95: health 24 ms, calculation 38 ms, price-check 37 ms |
| Jonli oqim (AI kalitisiz, real manbalar) | Chat → xarajatlar → bozor → hisobot ishladi |
| `npm run collect` | 10 mahsulot bo'yicha 567 real e'lon bazaga yozildi |

Jonli sinov: "Futbolka" uchun bazadan 54 ta narx darhol chiqdi (mediana 90 000 so'm); bazada yo'q "Erkaklar futbolkasi" uchun jonli qidiruv ~10 soniyada 26 ta e'lon topdi.

## Tekshirilmagan

1. **Real AI model bilan suhbat.** Bu kompyuterda `ANTHROPIC_API_KEY` ham, `GEMINI_API_KEY` ham yo'q. Claude va Gemini adapterlari SDK hujjatiga ko'ra yozilgan va kompilyatsiyadan o'tadi, lekin biror marta ham real so'rov yuborilmagan. Chat mantiqi (toollar, hodisalar, bosqichlar) soxta provayder bilan to'liq test qilingan. Kalit qo'yilgach birinchi ish: bitta to'liq suhbat o'tkazib, tool chaqiruvlari va javob ohangini ko'rish.
2. **Docker.** `Dockerfile` va `docker-compose.yml` yozilgan, lekin bu kompyuterda Docker ga ruxsat yo'q (`permission denied` on docker.sock), shuning uchun ishga tushirib ko'rilmagan.
3. **Gemini model nomi.** Standart `gemini-3.8-flash` SDK ning README faylidan olingan; hisobingizda boshqa model bo'lsa `.env` da `GEMINI_MODEL_MAIN` / `GEMINI_MODEL_FAST` ni o'zgartiring.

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
- Dollardagi narxlar `.env` dagi `USD_RATE` (12 800) bilan o'tkaziladi; kursni yangilab turish kerak.

## Egadan kutilayotgan

1. `backend/.env` ga `ANTHROPIC_API_KEY` va/yoki `GEMINI_API_KEY`.
2. Demo uchun asosiy mahsulotlar ro'yxati (keyin `npm run collect -- "..."`).
3. Qo'shimcha Telegram kanallar (ayniqsa oziq-ovqat va qandolat) — `backend/data/sources.json`.

## Lokal muhit (shu kompyuter)

- PostgreSQL: foydalanuvchi klasteri, port 5433 (`~/.local/share/ixtibor-pg`), rol `smp`, bazalar `smp_dev` va `smp_test`. Parol `backend/.env` da.
- Redis: tizimniki, 6379; dev uchun 3-baza, testlar uchun 4-baza.
- Docker ishlatib bo'lmaydi.
