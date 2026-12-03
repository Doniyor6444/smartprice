# SmartPrice AI — admin panel uchun API

Bu hujjat admin panelni yozadigan frontend jamoasi uchun. Javob namunalari ishlab turgan backenddan olingan; har bir endpoint avtomatik testdan o'tgan.

- **Asosiy manzil:** `http://localhost:4000/api/v1` (asosiy ilova bilan bir xil server)
- **Swagger:** `http://localhost:4000/docs`, `admin` bo'limi
- Umumiy qoidalar (til, xato formati, sana, pul) `FRONTEND_API.md` dagi bilan bir xil.

## Admin panel qayerda turadi

Admin panel alohida domen emas: asosiy frontend bilan bir domenda, alohida yo'lda (`/admin`) va o'z dizayni (UX/UI) bilan. Asosiy ilova va admin panel tokenlarini **alohida kalitlarda** saqlang (masalan `smp.tokens` va `smp.admin.tokens`), shunda bir brauzerda ikkalasiga kirish mumkin bo'ladi.

Administrator va sotuvchi alohida hisoblar:

- administrator faqat email va parol bilan, faqat admin panelga kiradi;
- administrator tokeni asosiy ilova endpointlarida (`/products` va boshqalar) `403 FORBIDDEN` oladi;
- sotuvchi tokeni `/admin/*` da `403 FORBIDDEN` oladi;
- administrator emaili bilan Google orqali kirish `403 USE_ADMIN_PANEL` qaytaradi.

Administratorlar ro'yxatdan o'tmaydi. Birinchi administrator server sozlamasidan (`ADMIN_EMAIL`, `ADMIN_PASSWORD`) yaratiladi; qo'shimcha administrator yoki parolni almashtirish serverda: `npm run admin:create -- <email> <parol>`.

## Ekranlar va endpointlar

| Ekran | Endpointlar |
|---|---|
| Kirish | `POST /admin/auth/login` |
| Foydalanuvchilar jadvali | `GET /admin/users`, `PATCH /admin/users/:id` |
| Tashkilotlar jadvali (monopolistlar) | `GET /admin/organizations`, `POST /admin/organizations/:id/monopoly` |
| Reyestr | `GET /admin/dominant-entities` |

Diagrammalar (tadbirkorlar bo'yicha anonim statistika, monopolistlar bo'yicha oyma-oy narxlar) va regulyator ko'rinishi keyingi bosqichda qo'shiladi; shu hujjat to'ldiriladi.

## 1. Kirish

### `POST /admin/auth/login`

Input: `{ "email": "admin@smartprice.uz", "password": "..." }`. Output `200`:

```json
{
  "accessToken": "<JWT, 15 daqiqa>",
  "refreshToken": "<30 kun>",
  "expiresIn": 900,
  "user": {
    "id": "usr_2zww5a4aymd49",
    "email": "admin@smartprice.uz",
    "name": "Administrator",
    "avatarUrl": null,
    "role": "admin",
    "accountType": null,
    "onboardingRequired": false,
    "organization": null
  }
}
```

Xato: `401 CREDENTIALS_INVALID` (email yoki parol noto'g'ri; qaysi biri ekani aytilmaydi), `429 RATE_LIMITED` (bitta IP dan soatiga 60 ta noto'g'ri urinishdan keyin; shundan so'ng to'g'ri parol ham bir soat qabul qilinmaydi).

Keyin har so'rovda `Authorization: Bearer <accessToken>`. Tokenni yangilash va chiqish asosiy ilova bilan umumiy: `POST /auth/refresh` va `POST /auth/logout` (`FRONTEND_API.md`, "Tokenlarni saqlash va yangilash"). `GET /auth/me` administrator uchun ham ishlaydi.

Himoyalangan sahifalar: `user.role !== 'admin'` bo'lsa kirish ekraniga qaytaring.

## 2. Foydalanuvchilar

### `GET /admin/users`

Query (hammasi ixtiyoriy):

| Parametr | Qiymat |
|---|---|
| `role` | `user` \| `admin` |
| `accountType` | `entrepreneur` \| `legal_entity` |
| `q` | email yoki ism bo'yicha qidiruv (katta-kichik harf farqsiz) |
| `page` | 1 dan (standart 1) |
| `pageSize` | 1–100 (standart 20) |

Output `200`, yangi ro'yxatdan o'tganlar birinchi:

```json
{
  "items": [
    {
      "id": "usr_218xax9ma0aht",
      "email": "demo@example.uz",
      "name": "Demo Korxona",
      "avatarUrl": null,
      "role": "user",
      "accountType": "legal_entity",
      "onboardingRequired": false,
      "organization": {
        "id": "org_2qmaoou1ssig4",
        "name": "Demo Sement Zavodi AJ",
        "stir": "200000015",
        "region": "Toshkent viloyati",
        "activity": "Sement ishlab chiqarish",
        "monopolyStatus": "pending",
        "isMonopolist": false,
        "registryMatch": { "name": "Demo Sement Zavodi AJ", "market": "Portlandsement" }
      },
      "blocked": false,
      "createdAt": "2026-12-02T20:54:41.642Z",
      "lastLoginAt": "2026-12-02T20:54:41.644Z",
      "productCount": 1
    }
  ],
  "total": 2,
  "page": 1,
  "pageSize": 20
}
```

- `accountType: null` — foydalanuvchi kirgan, lekin hisob turini hali tanlamagan.
- `organization` faqat yuridik shaxsda bor.
- `productCount` — foydalanuvchi kiritgan mahsulotlar soni.

Jadval ustunlari uchun taklif: ism va email, hisob turi, tashkilot va STIR, monopolist holati, mahsulotlar soni, oxirgi kirish, holat (faol / bloklangan), amal.

### `PATCH /admin/users/:id`

Input: `{ "blocked": true }` yoki `{ "blocked": false }`. Output `200`: yuqoridagi shakldagi bitta foydalanuvchi.

Bloklash darhol kuchga kiradi: foydalanuvchining keyingi so'rovi `403 USER_BLOCKED` oladi va barcha qurilmalardagi kirishi bekor qilinadi. Xatolar: `404 USER_NOT_FOUND`; `403 FORBIDDEN` — administratorni (o'zini ham) bloklab bo'lmaydi.

## 3. Tashkilotlar va monopolistlar

Yuridik shaxs ro'yxatdan o'tganda STIR i ustun mavqeli korxonalar reyestri bilan solishtiriladi:

| `monopolyStatus` | Ma'nosi |
|---|---|
| `none` | Reyestrda topilmadi, oddiy yuridik shaxs |
| `pending` | Reyestrda topildi, administrator qarorini kutmoqda |
| `confirmed` | Administrator tasdiqladi: monopolist (`isMonopolist: true`) |
| `rejected` | Administrator rad etdi |

Monopolistga xos qoidalar faqat `confirmed` holatida ishlaydi.

### `GET /admin/organizations`

Query: `monopolyStatus` (`none` \| `pending` \| `confirmed` \| `rejected`), `q` (nom yoki STIR), `page`, `pageSize`. Output `200`:

```json
{
  "items": [
    {
      "id": "org_2qmaoou1ssig4",
      "name": "Demo Sement Zavodi AJ",
      "stir": "200000015",
      "region": "Toshkent viloyati",
      "activity": "Sement ishlab chiqarish",
      "monopolyStatus": "pending",
      "isMonopolist": false,
      "registryMatch": { "name": "Demo Sement Zavodi AJ", "market": "Portlandsement" },
      "owner": { "id": "usr_218xax9ma0aht", "email": "demo@example.uz", "name": "Demo Korxona" },
      "reviewedBy": null,
      "reviewedAt": null,
      "reviewNote": null,
      "createdAt": "2026-12-02T20:54:41.686Z"
    }
  ],
  "total": 1,
  "page": 1,
  "pageSize": 20
}
```

- `registryMatch` — STIR mos kelgan reyestr yozuvi (nomi va bozori); foydalanuvchi yozgan nom bilan solishtirish uchun yonma-yon ko'rsating. `null` — reyestrda yo'q.
- `reviewedBy` — qaror qilgan administrator `id` si.

Ekran uchun taklif: yuqorida holat bo'yicha tablar (Kutilmoqda / Tasdiqlangan / Rad etilgan / Hammasi), "Kutilmoqda" tabida soni bilan belgi (`total`).

### `POST /admin/organizations/:id/monopoly`

Input: `{ "decision": "confirm", "note": "Reyestr bilan tekshirildi" }`. `decision`: `confirm` yoki `reject`; `note` ixtiyoriy (500 belgigacha). Output `200`: yangilangan tashkilot:

```json
{
  "id": "org_2qmaoou1ssig4",
  "name": "Demo Sement Zavodi AJ",
  "stir": "200000015",
  "region": "Toshkent viloyati",
  "activity": "Sement ishlab chiqarish",
  "monopolyStatus": "confirmed",
  "isMonopolist": true,
  "registryMatch": { "name": "Demo Sement Zavodi AJ", "market": "Portlandsement" },
  "owner": { "id": "usr_218xax9ma0aht", "email": "demo@example.uz", "name": "Demo Korxona" },
  "reviewedBy": "usr_2zww5a4aymd49",
  "reviewedAt": "2026-12-02T20:54:41.917Z",
  "reviewNote": "Reyestr bilan tekshirildi",
  "createdAt": "2026-12-02T20:54:41.686Z"
}
```

- Qaror qaytariladigan: tasdiqlangan tashkilotni keyin rad etish va aksincha mumkin. Reyestrda yo'q (`none`) tashkilotni ham qo'lda tasdiqlash mumkin.
- Holatni o'zgartirmaydigan qaror (tasdiqlanganni yana tasdiqlash) `409 MONOPOLY_STATUS_UNCHANGED`.
- `404 ORGANIZATION_NOT_FOUND`.

Amal tugmasidan oldin tasdiqlash oynasi ko'rsating: qaror foydalanuvchi uchun narx qoidalarini o'zgartiradi.

## 4. Reyestr

### `GET /admin/dominant-entities`

Ustun mavqeli korxonalar reyestri (hozir namunaviy ma'lumot, 25 yozuv). Output `200`:

```json
{
  "items": [
    { "stir": "200000001", "name": "Demo Hududiy Elektr Tarmoqlari AJ", "market": "Elektr energiyasini taqsimlash", "region": "Respublika", "source": "mock" }
  ]
}
```

Faqat o'qish uchun jadval. Sinovda shu STIR lardan biri bilan yuridik shaxs ro'yxatdan o'tkazilsa, u `pending` bo'lib "Kutilmoqda" tabida chiqadi.

## 5. Regulyator: monopolistlar narxi oyma-oy (2026-12-03)

Regulyator bo'limi faqat **monopolistlarni** ko'rsatadi: kim, qaysi mahsulot, qaysi oyda qancha narx qo'ygan. Boshqa sotuvchilar (tadbirkorlar) hech qachon nomi bilan chiqmaydi, faqat nomsiz "bozor narxi" sifatida. Hozircha ma'lumot **mock** (25 monopolist, ularning 55 mahsuloti, 12 oy); API haqiqiy ma'lumotga o'tganda o'zgarmaydi.

Barcha so'rovlar admin tokeni bilan. Umumiy parametr: `months` — nechta oxirgi oy ko'rsatilsin, 1 dan 24 gacha, **standart 4**. Mahsulot nomi va birligi `Accept-Language` tilida keladi. Narxlar so'mda, butun son.

| Ekran | Endpoint |
|---|---|
| Umumiy ko'rsatkichlar | `GET /admin/regulator/summary` |
| Ogohlantirishlar | `GET /admin/regulator/alerts` |
| Monopolistlar ro'yxati | `GET /admin/regulator/monopolists` |
| Bitta monopolist (asosiy diagramma) | `GET /admin/regulator/monopolists/:id` |
| Bitta mahsulot bo'yicha solishtirish | `GET /admin/regulator/products/:id` |

### Ogohlantirish nima

Ikki xil signal bor. Bular **qoidabuzarlik xulosasi emas**, odam ko'rib chiqishi kerak bo'lgan oylar (qonuniy chegaralar 4-bosqichda qo'shiladi):

| `kind` | Ma'nosi | `percent` |
|---|---|---|
| `sharp_rise` | Narx bir oyda 15% yoki undan ko'p oshgan | oldingi oyga nisbatan o'sish |
| `above_official` | Narx rasmiy narxdan 5% dan ko'p yuqori | rasmiy narxdan oshgan qismi |

Rasmiy narx ikki xil bo'ladi (`priceBasis`): `tariff` — davlat belgilagan tarif (elektr, gaz, suv), `statistics` — davlat e'lon qiladigan o'rtacha narx (un, shakar, sement). `null` bo'lsa rasmiy narx yo'q.

### `GET /admin/regulator/summary`

```json
{
  "months": ["2026-09", "2026-10", "2026-11", "2026-12"],
  "monopolists": 25,
  "products": 55,
  "alerts": 18,
  "alertsByMonth": [
    { "month": "2026-09", "sharp_rise": 1, "above_official": 2 },
    { "month": "2026-10", "sharp_rise": 1, "above_official": 3 },
    { "month": "2026-11", "sharp_rise": 2, "above_official": 4 },
    { "month": "2026-12", "sharp_rise": 0, "above_official": 5 }
  ]
}
```

`alertsByMonth` — ustunli diagramma uchun (oy bo'yicha ikki rangli ustun).

### `GET /admin/regulator/alerts`

Parametrlar: `months`, `kind` (`sharp_rise` yoki `above_official`, ixtiyoriy). Yangi oy tepada, bir oy ichida foizi kattasi tepada.

```json
{
  "months": ["2026-09", "2026-10", "2026-11", "2026-12"],
  "alerts": [
    {
      "month": "2026-10", "kind": "sharp_rise", "percent": 17.8,
      "product": { "id": "sement-m400-50-kg", "name": "Sement M400 50 kg", "unit": "qop", "category": "building", "priceBasis": "statistics" },
      "seller": { "id": "mon-200000015", "name": "Demo Sement Zavodi AJ", "stir": "200000015", "market": "Portlandsement", "region": "Toshkent viloyati" },
      "price": 61600, "previousPrice": 52300, "officialPrice": 57300
    }
  ]
}
```

- `previousPrice` — narxi bor oxirgi oldingi oy narxi (o'rtada oy tushib qolgan bo'lsa ham); bunday oy bo'lmasa `null`.
- `officialPrice` — rasmiy narxi yo'q mahsulotda `null`.
- Ro'yxat sahifalanmagan: davrdagi barcha ogohlantirishlar bitta javobda keladi.

### `GET /admin/regulator/monopolists`

Ogohlantirishi borlar tepada.

```json
{
  "months": ["2026-09", "2026-10", "2026-11", "2026-12"],
  "monopolists": [
    { "id": "mon-200000015", "name": "Demo Sement Zavodi AJ", "stir": "200000015", "market": "Portlandsement", "region": "Toshkent viloyati", "products": 3, "alerts": 4, "changePercent": 2.1 }
  ]
}
```

`changePercent` — ko'rsatilgan davrda shu monopolist narxlarining o'rtacha o'zgarishi.

### `GET /admin/regulator/monopolists/:id` — asosiy diagramma

Bitta monopolistning har bir mahsuloti bo'yicha oyma-oy narx. `prices`, `official`, `market` massivlari `months` bilan bir xil tartibda va uzunlikda; qiymat yo'q joyda `null`.

```json
{
  "monopolist": { "id": "mon-200000015", "name": "Demo Sement Zavodi AJ", "stir": "200000015", "market": "Portlandsement", "region": "Toshkent viloyati" },
  "months": ["2026-09", "2026-10", "2026-11", "2026-12"],
  "products": [
    {
      "id": "sement-m400-50-kg", "name": "Sement M400 50 kg", "unit": "qop", "category": "building", "priceBasis": "statistics",
      "prices":   [52300, 61600, 59800, 59300],
      "official": [59600, 57300, 55700, 55300],
      "market":   [63300, 61100, 59700, 59300],
      "changePercent": 13.4,
      "alerts": [
        { "month": "2026-10", "kind": "sharp_rise", "percent": 17.8 },
        { "month": "2026-10", "kind": "above_official", "percent": 7.5 }
      ]
    }
  ]
}
```

- `prices` — monopolist narxi. `official` — rasmiy narx. `market` — boshqa (nomsiz) sotuvchilarning median narxi; tarifli mahsulotda boshqa sotuvchi yo'q, shuning uchun `null`.
- Uchala massiv ham `months` bilan bir xil uzunlikda; istalgan katak `null` bo'lishi mumkin (o'sha oyda raqam yo'q). Grafikda bunday nuqta chizilmaydi.
- Oy tushib qolgan bo'lsa, keskin o'sish **narxi bor oxirgi oyga** nisbatan o'lchanadi: sentabr 60 900, oktabr yo'q, noyabr 121 800 bo'lsa, noyabrda `sharp_rise` chiqadi.
- Ko'rsatilayotgan oylarda birorta narxi yo'q mahsulot ro'yxatga kirmaydi.
- `changePercent` — davr boshidagi oydan oxirgi oygacha o'zgarish.
- Ogohlantirishi bor mahsulotlar tepada.
- Topilmasa: `404 MONOPOLIST_NOT_FOUND`.

### `GET /admin/regulator/products/:id`

Bitta mahsulotni sotadigan barcha monopolistlar yonma-yon, rasmiy narx va nomsiz bozor oralig'i bilan.

```json
{
  "product": { "id": "shakar-1-kg", "name": "Shakar 1 kg", "unit": "kg", "category": "staples", "priceBasis": "statistics" },
  "months": ["2026-09", "2026-10", "2026-11", "2026-12"],
  "sellers": [
    { "id": "mon-200000017", "name": "Demo Shakar Kombinati MChJ", "stir": "200000017", "market": "Shakar", "region": "Xorazm viloyati", "prices": [11400, 11400, 13600, 13400], "changePercent": 17.5, "alerts": [ { "month": "2026-11", "kind": "sharp_rise", "percent": 19.3 } ] }
  ],
  "official": [12800, 12800, 12700, 12600],
  "market": [
    { "min": 12500, "median": 13000, "max": 13600, "sellers": 5 },
    { "min": 12400, "median": 12800, "max": 13900, "sellers": 5 },
    { "min": 12400, "median": 12900, "max": 13800, "sellers": 5 },
    { "min": 12200, "median": 12500, "max": 13500, "sellers": 5 }
  ]
}
```

(Misolda `sellers` ro'yxati qisqartirilgan: aslida bu mahsulotni ikki monopolist sotadi va birinchisida uchta ogohlantirish bor.)

- `market` — har oy uchun bitta element, `months` bilan bir xil tartibda. Faqat nomsiz tadbirkorlar narxidan hisoblanadi; o'sha oyda ular 3 tadan kam bo'lsa, element `null`.
- Ko'rsatilayotgan oylarda hech bir monopolist narx bermagan bo'lsa ham `404`.

Mahsulotni hech bir monopolist sotmasa: `404 MONITORED_PRODUCT_NOT_FOUND`.

### VM 722-son qaror bo'yicha hisoblar (2026-12-03)

Regulyator javoblariga qo'shilgan maydonlar:

- `GET /admin/regulator/summary` — `unjustifiedIncome` va `possibleFines`: ko'rsatilgan oylardagi tarifdan
  baland sotish holatlari bo'yicha jami asossiz daromad (48-band) va ehtimoliy jarima (59-band, tushumning 5%), so'mda.
- `GET /admin/regulator/alerts` — har ogohlantirishda:

```json
{ "month": "2026-11", "kind": "sharp_rise", "percent": 24, "product": {…}, "seller": {…},
  "price": 12900, "previousPrice": 10400, "officialPrice": 11500,
  "costChangePercent": -1, "costJustified": false, "unjustifiedIncome": null, "possibleFine": null }
```

| Maydon | Ma'nosi |
|---|---|
| `costChangePercent`, `costJustified` | faqat `sharp_rise`: shu oyda tannarx necha foiz o'zgargan va narx o'sishini xarajat tushuntiradimi (tannarx narxning kamida yarmi tezligida o'sgan bo'lsa `true`). `false` — 28-banddagi belgi: xarajat o'smagan holda narx oshirilgan |
| `unjustifiedIncome`, `possibleFine` | faqat `above_official` va mahsulot `priceBasis: "tariff"` bo'lsa: (narx − tarif) × sotilgan hajm va narx × hajm × 5%. Statistik o'rtachadan baland bo'lish uchun summa hisoblanmaydi (`null`) |

- `GET /admin/regulator/monopolists/:id` (`products[]`) va `GET /admin/regulator/products/:id` (`sellers[]`) —
  `profitability`: oylar bo'yicha rentabellik foizi (narx ÷ tannarx − 1), `prices` bilan bir xil uzunlikda,
  ma'lumot yo'q oyda `null`. Narx grafigi ostida ikkinchi chiziq sifatida ko'rsating.

Bu raqamlar tekshiruvchiga ko'rsatma: qonuniy xulosa emas. Ekranda "ehtimoliy" so'zi bilan bering.

### Diagrammalar qanday bo'lishi kerak

- **Standart ko'rinish — oxirgi 4 oy.** Tepada davr tanlagich: 4 oy / 6 oy / 12 oy (`months` parametri). Tanlov o'zgarganda faqat ma'lumot qayta yuklanadi, sahifa sakramaydi.
- **Asosiy diagramma (bitta mahsulot):** chiziqli grafik, X o'qida oylar ("Sen", "Okt", "Noy", "Dek"), Y o'qida so'm. Uch chiziq: monopolist narxi (qalin, asosiy rang), rasmiy narx (punktir), bozor medianasi (ingichka, kulrang). Har nuqtada qiymat ko'rinadi (4 oyda nuqtalar kam, yozuv sig'adi); sichqoncha yoki barmoq bilan ustiga borganda uchala qiymat va farq foizi chiqadi.
- **Ogohlantirish belgisi:** `alerts` dagi oy nuqtasi ajratib ko'rsatiladi (qizil halqa va belgi), ustiga borganda sababi: "Bir oyda +17,8%" yoki "Rasmiy narxdan 7,5% yuqori". Faqat rangga tayanmang, belgi va yozuv ham bo'lsin.
- **Monopolist sahifasi:** tepada nomi, STIR, bozori; pastda mahsulotlar kartochkalari — har birida kichik grafik (sparkline), oxirgi narx, davrdagi o'zgarish foizi (yashil/qizil strelka bilan) va ogohlantirish soni. Kartochka bosilganda katta grafik ochiladi.
- **Jadval ko'rinishi:** grafik yonida almashtirgich — "Grafik / Jadval". Jadvalda qatorlar mahsulot, ustunlar oylar, katakda narx; ogohlantirishli katak fon bilan ajratilgan. Bu "qaysi oyda qancha bo'lgan" degan savolga eng tez javob.
- **Umumiy sahifa:** to'rtta ko'rsatkich kartochkasi (monopolistlar, mahsulotlar, ogohlantirishlar, shundan keskin o'sish) va `alertsByMonth` bo'yicha ustunli diagramma; pastda oxirgi ogohlantirishlar ro'yxati.
- **Holatlar:** yuklanayotganda grafik shaklidagi skeleton; ma'lumot bo'lmasa (`months: []`) "Hozircha ma'lumot yo'q" degan tushuntirish; xatoda qayta urinish tugmasi.
- Raqamlar `61 600 so'm` ko'rinishida, foizlar bir xonali kasr bilan. Oy nomlari interfeys tilida.

## 6. Bozor: oddiy tadbirkorlar, nomsiz (2026-12-03)

Monopolistlar nomi bilan ko'rinadi (5-bo'lim). Oddiy tadbirkorlar esa faqat umumlashtirilgan raqam va
diagrammalarda: hech bir javobda ularning nomi yoki STIRi yo'q; har narx va tannarx raqami ortida kamida 3 sotuvchi turadi
(sotuvchilar soni kabi sanoq raqamlari bundan mustasno).

### `GET /admin/market/overview?months=4`

Faqat `admin` roli (boshqa rol — 403). `months` — 1..24.

```json
{
  "months": ["2026-09", "2026-10", "2026-11", "2026-12"],
  "sellers": 72, "products": 475,
  "categories": [{ "id": "bread", "name": "Non va un mahsulotlari", "products": 19, "sellers": 6, "index": [100, 101.8, 103.8, 104.8], "changePercent": 4.8 }, …],
  "rising":  [{ "id": "olma-mahalliy-1-kg", "name": "Olma mahalliy 1 kg", "unit": "kg", "category": "produce", "priceBasis": null, "from": 7220, "to": 12600, "changePercent": 74.5 }, …],
  "falling": [{ "id": "linoleum-1-m2", "name": "Linoleum 1 m2", "from": 53500, "to": 48100, "changePercent": -10.1, … }],
  "regions": [{ "region": "Toshkent shahri", "sellers": 6 }, …],
  "platform": { "sellers": 12, "products": 31, "benchmarks": [{ "id": "tandir-non", "name": "Tandir non", "sellers": 3, "medianUnitCost": 3500, "marketMedian": 4340 }] }
}
```

| Maydon | Diagramma |
|---|---|
| `categories[].index` | narx indeksi: birinchi oy = 100. Kategoriyalar bo'yicha chiziqli grafik; `changePercent` — davr ichidagi o'zgarish (ustunli grafik yoki jadval) |
| `rising`, `falling` | eng ko'p qimmatlagan / arzonlagan 5 tagacha mahsulot (faqat haqiqatan qimmatlagan / arzonlaganlar) (`from` → `to`, mediana narx) |
| `regions` | hududlar bo'yicha sotuvchilar soni (ustunli grafik yoki xarita) |
| `platform` | platformaga haqiqiy foydalanuvchilar kiritgan ma'lumot: nechta sotuvchi, nechta mahsulot; `benchmarks` — kuzatuv mahsuloti bo'yicha tadbirkorlar tannarxining medianasi (har sotuvchidan bitta raqam) va bozor medianasi. Mahsulotni 3 tadan kam sotuvchi kiritgan bo'lsa ro'yxatga chiqmaydi |

Bitta mahsulotning oyma-oy nomsiz ko'rinishi uchun mavjud `GET /monitoring/products/:id` ishlatiladi (admin tokeni bilan ham ochiq).

## 7. Mahsulotlar katalogi kategoriyalar bo'yicha (2026-12-03)

Admin panelda mahsulotlar bitta uzun ro'yxat emas, **kategoriyalarga bo'lingan** holda ko'rsatiladi
(25 kategoriya, 499 mahsulot va xizmat). Buning uchun alohida admin endpoint kerak emas — kuzatuv
endpointlari admin tokeni bilan ham ishlaydi.

| Qadam | So'rov | Nima beradi |
|---|---|---|
| Kategoriyalar ro'yxati | `GET /monitoring/categories` | `[{ id, name, products }]` — nom tanlangan tilda, `products` — ichidagi mahsulotlar soni |
| Kategoriya holati | `GET /admin/market/overview?months=4` → `categories[]` | har kategoriya uchun narx indeksi, davrdagi o'zgarish foizi, sotuvchilar soni |
| Kategoriya ichidagi mahsulotlar | `GET /monitoring/products?category=<id>&page=1&pageSize=50` | mahsulotlar: oxirgi oy narxi (min / mediana / max), rasmiy narx, oylik o'zgarish |
| Qidiruv va filtr | `GET /monitoring/products?q=un&priceBasis=tariff` | nom bo'yicha qidiruv (uch tilda), "tarifli" / "statistik narxli" filtri |
| Mahsulot sahifasi | `GET /monitoring/products/:id?months=12` | oyma-oy grafik (nomsiz bozor va rasmiy narx) |
| Monopolistlar kesimi | `GET /admin/regulator/products/:id` | shu mahsulotni sotadigan monopolistlar nomi bilan (faqat monopolist ishlab chiqaradigan mahsulotlarda ma'lumot bo'ladi) |

To'liq javob shakllari: `FRONTEND_API.md` "Bozor kuzatuvi" bo'limi va shu hujjatning 5–6-bo'limlari.

### O'rtacha tannarx va ustama (2026-12-03)

Admin uchun katalogning tannarxli ko'rinishi (oddiy tadbirkor tokeni bilan 403):

| So'rov | Nima beradi |
|---|---|
| `GET /admin/market/products?category=&q=&priceBasis=&page=&pageSize=` | `/monitoring/products` bilan bir xil qatorlar + har mahsulotda `cost` |
| `GET /admin/market/products/:id?months=12` | `/monitoring/products/:id` bilan bir xil + har oyda `averageCost`, `marginPercent` |
| `GET /admin/market/overview` | qo'shimcha: umumiy `marginPercent` va har kategoriyada `marginPercent` |

```json
{ "id": "tandir-non", "name": "Tandir non", "price": { "median": 4340, "min": 4210, "max": 4460, "sellers": 3 },
  "officialPrice": 4470, "cost": { "average": 3694, "sellers": 3, "marginPercent": 17.4 } }
```

- `cost.average` — shu oyda mahsulotni sotganlarning 1 birlik uchun **o'rtacha tannarxi** (so'm); `cost.sellers` — nechta sotuvchi bo'yicha.
- `cost.marginPercent` — o'sha sotuvchilar o'rtacha narxining o'rtacha tannarxdan ustamasi, foizda.
- Kimlar hisobga olinadi: monopolistlar har doim; nomsiz tadbirkorlar faqat 3 tadan ko'p bo'lsa (bitta sotuvchining tannarxi ko'rinib qolmasligi uchun). Hech kim mos kelmasa `cost: null`.
- Kategoriya va umumiy daraja uchun so'mdagi o'rtacha berilmaydi (non bilan avtomobil tannarxining o'rtachasi ma'nosiz) — o'rniga o'rtacha **ustama** foizi.

### Ekran qanday bo'lishi kerak

**Katalog sahifasi (`/admin/catalog`)**

- Tepada qidiruv maydoni va ikki filtr chipi: "Davlat tarifi", "Statistik narx".
- Ostida **kategoriya kartochkalari to'ri** (kompyuterda 4 ustun, planshetda 2): kategoriya nomi, mahsulotlar soni,
  davrdagi narx o'zgarishi (▲ +4,8% / ▼ −1,2%) va kichik indeks chizig'i (sparkline, `overview.categories[].index`).
  Ikki so'rov natijasi `id` bo'yicha birlashtiriladi.
- Saralash: nom bo'yicha / eng ko'p qimmatlagan / mahsulotlar soni bo'yicha.
- Qidiruvga yozilganda kartochkalar o'rniga to'g'ridan-to'g'ri mahsulotlar ro'yxati chiqadi (`?q=`).

**Kategoriya sahifasi (`/admin/catalog/:categoryId`)**

- Sarlavha: kategoriya nomi, mahsulotlar soni, indeks grafigi (4 / 6 / 12 oy).
- Mahsulotlar jadvali: nom · birlik · mediana narx · eng past–eng yuqori · rasmiy narx · oylik o'zgarish · sotuvchilar soni.
  Sahifalab yuklanadi (`page`, `pageSize`; jami `total`).
- Tarifli mahsulotda bozor narxi bo'lmaydi (`price: null`) — o'rniga "Davlat tarifi" belgisi va rasmiy narx.
- Qator bosilganda mahsulot sahifasi ochiladi; monopolist ishlab chiqaradigan mahsulotda qo'shimcha
  "Monopolistlar" yorlig'i (`/admin/regulator/products/:id`).

**Yon menyu:** Umumiy · Foydalanuvchilar · Korxonalar · **Katalog** · Regulyator · Bozor.

Eslatma: bu bo'limda ham oddiy tadbirkorlar nomi ko'rinmaydi — faqat umumlashtirilgan narxlar.

## 8. Foydalanuvchilar kiritgan ma'lumotlar (2026-12-03)

Platformadagi tadbirkor va monopolistlar kiritgan mahsulot, tannarx va narx adminga boradi.

### `GET /admin/market/entries`

```json
{ "entries": [ {
  "id": "prd_…", "name": "Tandir non", "createdAt": "2026-12-03T…",
  "benchmark": { "id": "tandir-non", "name": "Tandir non", "unit": "dona", "category": "bread" },
  "seller": { "kind": "entrepreneur", "name": null, "stir": null, "monopolyStatus": null },
  "region": null, "monthlyVolume": 1000,
  "unitCost": 3100, "price": 4500, "marginPercent": 45.2,
  "marketMedian": 4340, "officialPrice": 4470
} ] }
```

| Maydon | Ma'nosi |
|---|---|
| `benchmark` | katalogdagi mos mahsulot (nom bo'yicha yoki sotuvchi tanlagan); o'xshashi bo'lmasa `null` |
| `seller.kind` | `monopolist` — korxonasi ustun mavqedagilar reyestrida (holati `pending` yoki `confirmed`): nomi va STIR ko'rsatiladi. `entrepreneur` — oddiy tadbirkor: nomi hech qachon berilmaydi |
| `unitCost` | sotuvchining tasdiqlangan xarajatlaridan hisoblangan 1 birlik tannarxi; xarajat kiritilmagan bo'lsa `null` |
| `price` | sotuvchi "Solishtirish" yoki hisobot ekranida oxirgi sinab ko'rgan narxi; sinamagan bo'lsa `null` |
| `marketMedian`, `officialPrice` | mos katalog mahsulotining oxirgi oydagi bozor medianasi va rasmiy narxi |

### Faqat kiritilgan mahsulotlar rejimi

Serverda `ADMIN_PLATFORM_ONLY=true` bo'lsa, admin ekranlari faqat foydalanuvchilar kiritgan mahsulotlarni
ko'rsatadi (faqat non kiritilgan bo'lsa — faqat non): `GET /admin/market/categories`,
`/admin/market/products`, `/admin/market/overview`, `/admin/regulator/summary`, `/alerts`, `/monopolists`.
Hech kim hech narsa kiritmagan bo'lsa, bu ro'yxatlar bo'sh. Mos mahsulotning bozor medianasi, rasmiy narxi
va tarixi namunaviy bozor ma'lumotidan olinadi (solishtirish uchun fon).

`GET /admin/market/categories` — `/monitoring/categories` bilan bir xil shakl, lekin shu rejimga bo'ysunadi.
`/admin/market/products` qatorlarida qo'shimcha `platform: { sellers, unitCost, price } | null` —
shu mahsulotni platformada nechta sotuvchi kiritgani, ularning tannarxi va narxining o'rtasi.

## Xato kodlari (admin panelga tegishlilari)

| HTTP | `code` | Qachon |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Query yoki tana noto'g'ri (masalan `pageSize` 100 dan katta) |
| 401 | `CREDENTIALS_INVALID` | Email yoki parol noto'g'ri |
| 401 | `AUTH_REQUIRED`, `TOKEN_INVALID` | Token yo'q yoki yaroqsiz → kirish ekrani |
| 401 | `TOKEN_EXPIRED` | `POST /auth/refresh`, keyin so'rovni takrorlash |
| 403 | `FORBIDDEN` | Administrator emas, yoki administratorni bloklashga urinish |
| 404 | `USER_NOT_FOUND`, `ORGANIZATION_NOT_FOUND` | |
| 404 | `MONOPOLIST_NOT_FOUND` | Regulyator bo'limi: bunday monopolist yo'q |
| 404 | `MONITORED_PRODUCT_NOT_FOUND` | Regulyator bo'limi: mahsulot yo'q yoki uni ko'rsatilayotgan oylarda hech bir monopolist sotmagan |
| 409 | `MONOPOLY_STATUS_UNCHANGED` | Tashkilot allaqachon shu holatda |
| 429 | `RATE_LIMITED` | Juda ko'p kirish urinishi |
