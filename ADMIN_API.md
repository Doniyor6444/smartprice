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

## Xato kodlari (admin panelga tegishlilari)

| HTTP | `code` | Qachon |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Query yoki tana noto'g'ri (masalan `pageSize` 100 dan katta) |
| 401 | `CREDENTIALS_INVALID` | Email yoki parol noto'g'ri |
| 401 | `AUTH_REQUIRED`, `TOKEN_INVALID` | Token yo'q yoki yaroqsiz → kirish ekrani |
| 401 | `TOKEN_EXPIRED` | `POST /auth/refresh`, keyin so'rovni takrorlash |
| 403 | `FORBIDDEN` | Administrator emas, yoki administratorni bloklashga urinish |
| 404 | `USER_NOT_FOUND`, `ORGANIZATION_NOT_FOUND` | |
| 409 | `MONOPOLY_STATUS_UNCHANGED` | Tashkilot allaqachon shu holatda |
| 429 | `RATE_LIMITED` | Juda ko'p kirish urinishi |
