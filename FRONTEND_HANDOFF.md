# SmartPrice AI — frontend uchun topshirish hujjati

Backend tayyor va serverda production rejimida ishlab turibdi (2026-12-03). Bu hujjat — boshlash uchun
bitta sahifa: manzillar, kirish, hamma endpointlar ro'yxati va qaysi hujjatda nima borligi.

## 1. Manzillar

| Nima | Manzil |
|---|---|
| API | `https://173-212-228-139.sslip.io/api/v1` |
| API (zaxira nom, o'sha server) | `https://173-212-228-139.nip.io/api/v1` |
| Swagger (brauzerda sinash) | `https://173-212-228-139.sslip.io/docs` |
| OpenAPI fayli (tip generatsiya uchun) | `docs/openapi.json`, jonli: `/docs-json` |
| Holat tekshiruvi | `GET /api/v1/health` |

Ba'zi tarmoqlarda DNS filtri `sslip.io` yoki `nip.io` nomlarini bloklaydi (brauzerda sertifikat xatosi yoki
"blocked page" chiqadi). Shunda ikkinchi nomni ishlating yoki boshqa tarmoq/DNS (masalan, mobil internet) bilan tekshiring.
Manzilni kodga qattiq yozmang: `VITE_API_URL` kabi sozlamadan oling.

CORS hozir hamma manzilga ochiq (`*`). Frontend manzili aniq bo'lgach, faqat o'shanga cheklanadi — manzilni backend egasiga bering.

## 2. Hujjatlar

| Fayl | Ichida nima |
|---|---|
| `FRONTEND_GUIDE.md` | Qaysi ekranlar kerak, har birida nima bo'lishi shart, dizayn talablari |
| `FRONTEND_DESIGN.md` | UX/UI yo'riqnomasi: rang, shrift, komponentlar, grafiklar, harakat, holatlar |
| `FRONTEND_API.md` | Tadbirkor ilovasi API si: har endpoint so'rov/javob namunasi bilan, SSE, xatolar, tokenlar |
| `ADMIN_API.md` | Admin panel va regulyator API si, diagrammalar qanday bo'lishi |
| `fixtures/` | Haqiqiy API dan olingan namuna javoblar (MSW / mock uchun) |
| `docs/openapi.json` | Mashina o'qiydigan sxema |

## 3. Umumiy qoidalar (qisqa)

- Hamma so'rov: `Authorization: Bearer <accessToken>`, `Content-Type: application/json`.
- Til: `Accept-Language: uz` | `uz-Cyrl` | `ru` — nomlar, yorliqlar va xabarlar shu tilda keladi.
- Xato: `{ "error": { "code": "…", "message": "…" } }` — mantiqni `code` ga bog'lang, `message` ni foydalanuvchiga ko'rsating.
- `401` — access token eskirgan: `POST /auth/refresh` bilan yangilab, so'rovni qaytaring. `403` — rol yoki ro'yxatdan o'tish yetishmaydi.
- Pul — butun so'm (son). Oy — `"YYYY-MM"`.
- Suhbat va fon ishlari SSE (`text/event-stream`) bilan keladi — `FRONTEND_API.md` "Suhbat" bo'limi.

## 4. Kirish

**Tadbirkor — Google orqali.** Google tugmasi bergan ID tokenni yuborasiz:

```js
// Google Client ID (ochiq qiymat): 523579899338-9ov9dr2hqk6ksjkrqgqr737lbq0pn9se.apps.googleusercontent.com
const session = await fetch(`${API}/auth/google`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ idToken: credential }) }).then((r) => r.json());
// { accessToken, refreshToken, user: { …, onboardingRequired } }
```

- Google Console da frontend manzili "Authorized JavaScript origins" ro'yxatida bo'lishi shart (aks holda tugma token bermaydi). Manzilni backend egasiga bering. Client secret frontendga kerak emas.
- `user.onboardingRequired === true` bo'lsa avval `POST /me/onboarding` (`{ accountType: "entrepreneur" }` yoki yuridik shaxs uchun nomi va STIR bilan).

**Vaqtinchalik kirish (Google sozlanguncha).** Serverda hozir yoqilgan:

```js
await fetch(`${API}/auth/dev-login`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: 'dev@example.test', name: 'Dev', key: DEV_LOGIN_KEY }) });
```

`DEV_LOGIN_KEY` ni backend egasi shaxsan beradi (repoga, `.env.example` ga yoki frontend kodiga yozilmaydi — faqat lokal `.env.local`).
Javob `/auth/google` bilan bir xil. Google ishlagach bu yo'l o'chiriladi.

**Admin.** `POST /admin/auth/login` `{ email, password }` — admin panel `/admin` yo'lida, alohida kirish ekrani. Parolni egasi beradi.

## 5. Hamma endpointlar

Hammasi `/api/v1` ostida. "Kim": T — tadbirkor (kirgan va ro'yxatdan o'tgan), H — har qanday kirgan foydalanuvchi, A — admin, — ochiq.

### Kirish va profil
| Usul | Yo'l | Kim | Vazifasi |
|---|---|---|---|
| POST | `/auth/google` | — | Google ID token → access va refresh token |
| POST | `/auth/dev-login` | — | Vaqtinchalik kirish (kalit bilan) |
| POST | `/auth/refresh` | — | Tokenlarni yangilash (eski refresh bekor bo'ladi) |
| POST | `/auth/logout` | — | Chiqish |
| GET | `/auth/me` | H | Foydalanuvchi, korxonasi, monopolist holati |
| POST | `/me/onboarding` | H | Hisob turi (bir marta) |
| PATCH | `/me/organization` | H | Korxona nomi, hududi, faoliyati |

### Tanishuv suhbati (yangi)
| Usul | Yo'l | Kim | Vazifasi |
|---|---|---|---|
| GET | `/me/intro` | T | Tanishuv holati: profil, ochiq savol, xabarlar (birinchi marta salomlashuvni yaratadi) |
| POST | `/me/intro/chat` | T | Javob yuborish; SSE oqimi (`profile`, `question`, `activity`, `product`, `token`, `done`) |
| POST | `/me/intro/restart` | T | Tanishuvni boshidan boshlash |

### Mahsulot va xarajatlar
| Usul | Yo'l | Kim | Vazifasi |
|---|---|---|---|
| POST | `/products` | T | Mahsulot yaratish (faqat `name` shart) |
| GET | `/products` | T | Mahsulotlarim |
| GET / PATCH | `/products/:id` | T | Ko'rish / o'zgartirish (hajm, birlik, stavkalar `rates` ichida) |
| GET | `/cost-templates` | T | Biznes turlari (savollar shunga qarab beriladi) |
| GET | `/products/:id/questions` | T | Savollar bo'yicha holat (progress) |
| GET / POST | `/products/:id/costs` | T | Xarajatlar ro'yxati / qo'lda qo'shish |
| POST | `/products/:id/costs/confirm` | T | AI taklif qilgan xarajatlarni tasdiqlash/rad etish |
| POST | `/products/:id/costs/skip` | T | "Bunday xarajatim yo'q" |
| PATCH / DELETE | `/costs/:costId` | T | Xarajatni o'zgartirish / o'chirish |
| POST | `/products/:id/upload` | T | Xarajat fayli (xlsx, csv, pdf, jpg, png; 10 MB gacha) |

### Suhbat
| Usul | Yo'l | Kim | Vazifasi |
|---|---|---|---|
| POST | `/products/:id/chat` | T | Xabar yuborish; javob SSE oqimi |
| GET | `/products/:id/messages` | T | Suhbat tarixi |

### Hisob, bozor, hisobot
| Usul | Yo'l | Kim | Vazifasi |
|---|---|---|---|
| GET | `/products/:id/calculation` | T | Tannarx |
| POST | `/products/:id/market/analyze` | T | Bozor tahlilini boshlash → `job` |
| GET | `/jobs/:jobId`, `/jobs/:jobId/stream` | T | Ish holati (so'rov yoki SSE) |
| GET | `/products/:id/market` | T | Topilgan takliflar va statistika |
| GET | `/products/:id/report` | T | Natija ekrani uchun hammasi bitta javobda |
| POST | `/products/:id/price-check` | T | Tanlangan narx uchun marja va foyda (slayder) |

### Solishtirish va qonuniy tekshiruv (yangi)
| Usul | Yo'l | Kim | Vazifasi |
|---|---|---|---|
| GET | `/products/:id/comparison?months=4` | T | Bozor va rasmiy narx oyma-oy, tannarx tarkibi, narxlar jadvali, foyda egri chizig'i, tavsiya, VM 722 tekshiruvi |
| POST | `/products/:id/comparison/check` | T | Bitta narx uchun shu raqamlar (slayder) |
| PUT / DELETE | `/products/:id/benchmark` | T | Solishtiriladigan mahsulotni tanlash / avtomatikka qaytarish |

### Bozor kuzatuvi (nomsiz)
| Usul | Yo'l | Kim | Vazifasi |
|---|---|---|---|
| GET | `/monitoring/categories` | H | 25 kategoriya |
| GET | `/monitoring/products` | H | 499 mahsulot: qidiruv, filtr, oxirgi oy narxlari |
| GET | `/monitoring/products/:id?months=4` | H | Bitta mahsulot oyma-oy |

### Admin panel
| Usul | Yo'l | Kim | Vazifasi |
|---|---|---|---|
| POST | `/admin/auth/login` | — | Admin kirishi |
| GET | `/admin/users` · PATCH `/admin/users/:id` | A | Foydalanuvchilar, bloklash |
| GET | `/admin/organizations` · POST `/admin/organizations/:id/monopoly` | A | Korxonalar, monopolist qarori |
| GET | `/admin/dominant-entities` | A | Ustun mavqedagi korxonalar reyestri |
| GET | `/admin/regulator/summary` | A | Ko'rsatkichlar, jami asossiz daromad va ehtimoliy jarima |
| GET | `/admin/regulator/alerts` | A | Ogohlantirishlar (hisoblari bilan) |
| GET | `/admin/regulator/monopolists`, `/admin/regulator/monopolists/:id` | A | Monopolistlar, narxlari oyma-oy |
| GET | `/admin/regulator/products/:id` | A | Mahsulot bo'yicha monopolistlar |
| GET | `/admin/market/overview?months=4` | A | Oddiy tadbirkorlar nomsiz: indeks, o'zgarishlar, hududlar |

## 6. Tavsiya etilgan ish tartibi

1. `GET /health` va Swagger ochilishini tekshiring.
2. Kirish (vaqtincha dev-login) → `GET /auth/me` → kerak bo'lsa onboarding → `user.introRequired` bo'lsa tanishuv suhbati (`/me/intro`).
3. Mahsulot yaratish → suhbat (SSE) → xarajatlarni tasdiqlash → `GET …/report`.
4. Bozor kuzatuvi ekranlari (`/monitoring/*`) — eng sodda, faqat o'qish.
5. Solishtirish bo'limi (`…/comparison`) — grafik, jadval, slayder.
6. Admin panel: kirish → foydalanuvchilar/korxonalar → regulyator → bozor.

## 7. Bilib qo'ying

- Kuzatuv va regulyator ma'lumoti hozircha **mock** (namunaviy): raqamlar haqiqiy bozor emas. Javob shakli haqiqiy ma'lumotda ham o'zgarmaydi.
- Qonuniy tekshiruv va jarima summalari — dastlabki signal; ekranda "ehtimoliy", "rasmiy xulosa emas" deb yozilsin.
- Suhbatdagi AI lokal modelda ishlaydi: birinchi javob ba'zan sekinroq (10–20 soniya) — yuklanish holatini ko'rsating.
- Tezlik chegarasi bor (`429`): slayder so'rovlarini 200–300 ms debounce qiling.
