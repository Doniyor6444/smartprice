# Narx manbalari

`source/` papkasidagi uchta hujjatda sanalgan manbalar va ularning loyihadagi holati. Tekshiruv sanasi: 2026-11-15.

Qoida: manbaning `robots.txt` fayli va foydalanish shartlari avtomatik o'qishga ruxsat bergan joydangina yig'iladi. Taqiqlagan saytlarga adapter yozilmagan.

## Yig'ilayotgan manbalar

| Manba | Nima olinadi | Qanday | Qachon |
|---|---|---|---|
| Markaziy bank (cbu.uz) | 74 valyuta kursi | Ochiq JSON | Har kuni |
| NarxStat (narx.stat.uz/prices) | 37 tovar × 14 hudud, haftalik o'rtacha chakana narx: un, guruch, go'sht, sut, tuxum, yog', shakar, sabzavot, meva, benzin, metan, propan | Sahifa ichidagi ma'lumot to'plami (`/api/` chaqirilmaydi, u `robots.txt` da yopiq) | Har kuni (manba haftada yangilanadi) |
| UZEX (uzex.uz/WeeklyQuotes) | ≈ 1 260 birja kotirovkasi: yoqilg'i, sement, armatura, un, shakar, o'g'it, kimyo | Sahifadagi jadval | Har kuni (manba haftada yangilanadi) |
| OLX (olx.uz) | Sotuvchilar e'lonlari: narx, sotuvchi, shahar | Saytning ochiq JSON manzili | Katalog: har kecha; boshqa mahsulot: so'ralganda |
| Telegram (18 ochiq kanal) | Do'kon va ulgurji kanallardagi e'lonlar | Ochiq veb-ko'rinish `t.me/s/<kanal>` | Katalog: har kecha; boshqa mahsulot: so'ralganda |

Telegram kanallar ro'yxati `backend/data/sources.json` da. Rasmiy kanallar (`@uzexuz`, `@statistika_rasmiy`, `@centralbankuzbekistan`) qo'shilmagan: ulardagi ma'lumot yuqoridagi saytlardan tuzilgan holda olinadi.

### Internet qidiruvi (real vaqtda)

Foydalanuvchi bozor tahlilini boshlaganda va chatda mahsulot nomini aytganda tizim mahsulotni internetdan qidiradi: `backend/src/modules/collector/web-search.ts`. Qidiruv OpenRouter ning web qidiruvi (Exa qidiruv indeksi) orqali ketadi; model topilgan sahifalardagi narxlarni o'qiydi. Shu sabab:

- istalgan mahsulot topiladi, brend va modelli tovarlar ham (masalan "Samsung Galaxy A55 8/256");
- server qayerda turishidan qat'i nazar ishlaydi (OLX ni to'g'ridan-to'g'ri ocha olmaydigan chet el serverida ham);
- ilova do'kon saytlarini o'zi aylanmaydi: qidiruv tizimining tayyor indeksidan foydalanadi, shuning uchun quyidagi "taqiqlangan" ro'yxatdagi saytlarning `robots.txt` qoidalari buzilmaydi.

Himoya: model javobidagi har bir havola qidiruv qaytargan saytlardan biriga tegishli bo'lishi shart, aks holda e'lon tashlab yuboriladi (o'ylab topilgan havola o'tmaydi). Keyin har bir e'lonni "hakam" model mahsulotga mosligini tekshiradi. Natija 6 soat keshlanadi. Narxi: bir qidiruv taxminan 1 sent. Tungi katalog yig'ishda ishlatilmaydi (413 mahsulot × har kecha qimmat); kerak bo'lsa `npm run refresh -- catalog --web <mahsulot>` bilan qo'lda yoqiladi.

## Yig'ish taqiqlangan manbalar

| Manba | Sabab |
|---|---|
| Uzum Market | `robots.txt`: `/uz/search`, `/ru/search`, `/category/`, `/product/`, API yopiq |
| Asaxiy | `robots.txt`: qidiruv (`?key`) yopiq |
| Glotr | `robots.txt`: `/search` va `?term=` yopiq |
| Prom.uz | `robots.txt`: `/search` yopiq |
| Olcha | `robots.txt`: `/search` yopiq |
| Texnomart | `robots.txt`: `?q`, `search?` yopiq |
| MediaPark | `robots.txt`: `/search?` yopiq |
| Yandex Market | `robots.txt`: `/search` yopiq |
| Farq.uz (BirBozor shu saytga yo'naltiradi) | Foydalanish shartlari: "Скрейпинг (автоматический сбор) данных farq.uz через ботов" taqiqlangan |
| Wildberries | Avtomatik so'rovni rad etadi (HTTP 498) |

Bu saytlarning narxlari kerak bo'lsa, yo'li: sayt bilan kelishuv yoki rasmiy API. Uzum, Farq.uz va Glotr bilan bog'lanib ko'rish mumkin; Farq.uz bir so'rovda Uzum, Glotr, Alif Shop, MediaPark, Texnomart, Olcha, Asaxiy narxlarini beradi.

Glotr va Prom.uz da qidiruv yopiq, lekin toifa sahifalari `robots.txt` bo'yicha ochiq (Glotr 10 soniyalik tanaffus talab qiladi). Ular uchun adapter yozilmagan.

## Hali ulanmagan manbalar

| Manba | Holat |
|---|---|
| Alif Shop, Korzinka | `robots.txt` da qidiruv taqiqi ko'rinmadi; sahifa JavaScript bilan chiziladi, oddiy so'rovda narxlar kelmaydi. Shartlari o'qilmagan. |
| Apteka.uz, Liki.uz | Tekshirilmagan (dori narxlari loyiha doirasidan tashqarida). |
| FPMA (fpma.wiut.uz) | 77 oziq-ovqat, ulgurji va dehqon bozori narxi. Sahifa boshqa manzilga yo'naltiradi, tuzilishi o'rganilmagan. |
| Stat.uz, data.gov.uz, Raqobat qo'mitasi | Indekslar va PDF to'plamlar; mashina o'qiydigan narx jadvali topilmadi. |
| 1688, Alibaba, Made-in-China, IndiaMART va boshqa B2B | Import tannarxi uchun; qidiruvlari botlarga yopiq va himoyalangan. Tekshirilmagan. |
| Jahon birjalari (CME, ICE, LME), World Bank, FAO, IMF | Jahon xomashyo narxlari. World Bank va IMF ochiq fayl va API beradi; ulanmagan. |
| Xarid UzEx, E-Tender, Cooperation.uz | Davlat xaridlari; tender qiymati chakana narx bilan solishtirib bo'lmaydi. Ulanmagan. |

## Rasmiy narx bozor tahlilida

Statistika qo'mitasi kuzatadigan 37 ta asosiy mahsulot (non, un, guruch, shakar, go'sht, tuxum, yog', sabzavotlar, yoqilg'i) uchun bozor tahlilida rasmiy o'rtacha chakana narx alohida ko'rsatiladi (`market.official`). Moslik qat'iy: mahsulot nomidagi har bir so'z rasmiy nomda bo'lishi kerak ("guruch" → "Guruch", lekin "qizil olma" → mos emas), chunki noto'g'ri rasmiy narx umuman yo'qligidan yomon. Viloyat ma'lum bo'lsa shu viloyat narxi, bo'lmasa respublika bo'yicha narx olinadi.

Rasmiy narx e'lonlarni saralashda tayanch bo'lib ham xizmat qiladi: o'lchov birligi yozilmagan e'lonning narxi rasmiy narxdan 4 baravardan ortiq farq qilsa, u boshqa miqdor uchun yozilgan deb hisobga olinmaydi.

## O'lchov birliklari

E'lonlar har xil birlikda yoziladi: kg, 50 kg qop, tonna, 10 dona. Bozor tahlilida hamma narx foydalanuvchi mahsulotini sotadigan birlikka keltiriladi (`backend/src/common/units.ts`): 50 kg qop 36 000 so'm → 720 so'm/kg. Qoidalar:

- Birliklar bir xil narsani o'lchasa (og'irlik, hajm, uzunlik, yuza, dona), narx qayta hisoblanadi; asl narx `listedPrice` da saqlanadi.
- Dona sotiladigan mahsulotga kg yoki komplekt narxi solishtirilmaydi (`reason` = `unit`).
- Birligi yozilmagan e'lon o'z narxida olinadi, lekin birligi ma'lum e'lonlar (yoki rasmiy narx) ko'rsatgan darajadan 4 baravardan ortiq farq qilsa chiqarib tashlanadi: masalan kg narxlari orasidagi qop narxi.

