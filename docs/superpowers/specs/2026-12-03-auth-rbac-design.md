# 1-bosqich: Auth va RBAC — dizayn

Sana: 2026-12-03. Holat: egasi tasdiqladi.

Bu sakkiz bosqichli ishning birinchisi (auth → Ollama → mock data → qonuniy qoidalar → taqqoslash API → admin va regulyator API → lokal qidiruv → frontend hujjatlari). Har bosqichning o'z dizayni bo'ladi.

## Maqsad va sabab

SmartPrice hozir anonim: `POST /sessions` istalgan odamga sessiya beradi, mahsulotlar sessiyaga bog'langan. Loyiha "AI for market monitoring" yo'nalishiga o'tmoqda: kim narx qo'yayotganini bilish kerak, chunki monopolist (ustun mavqeli yuridik shaxs) uchun narx qoidalari boshqa (VM 722-son) va regulyator faqat ularni ko'radi. Buning uchun shaxsi ma'lum foydalanuvchi, rol va tashkilot kerak.

## Maqsadlar

- Foydalanuvchi faqat Google orqali kiradi. Anonim sessiya yo'q.
- Ikki rol: `user`, `admin`. Yangi rol qo'shish bitta joyda.
- Birinchi kirishda foydalanuvchi hisob turini tanlaydi: tadbirkor yoki yuridik shaxs. Yuridik shaxs monopolist bo'lishi mumkin.
- Admin panel o'sha domenda alohida yo'lda (alohida UX/UI), alohida kirish va alohida API bo'limi.
- Demo paytida sinmaydigan kirish.

## Maqsad emas

- Foydalanuvchi uchun email/parol bilan ro'yxatdan o'tish.
- Bir foydalanuvchida bir nechta tashkilot.
- Haqiqiy davlat reyestri bilan integratsiya (reyestr hozir mock).
- Admin panel diagrammalari, regulyator ko'rinishi (6-bosqich).
- Monopolist uchun boshqacha narx hisoblash (4-bosqich). Bu bosqich faqat "kim monopolist" degan savolga javob beradi.
- Frontend kodi. Faqat hujjat.

## Bo'lmasligi kerak

- Bir foydalanuvchi boshqasining mahsuloti, xarajati, vazifasi yoki suhbatini ko'ra olmasligi kerak (hozirgi sessiya himoyasi darajasidan past tushmaslik).
- `user` roli hech bir `/admin/*` yo'liga kira olmasligi kerak.
- Demo uchun qo'shilgan yengillik (dev-login) productionda o'zi yoqilib qolmasligi kerak.
- Eski ma'lumot o'chmasligi kerak.

## Cheklovlar

- Frontend Vercel'da, API boshqa domenda (`173-212-228-139.sslip.io`). Uchinchi tomon cookie'lari brauzerlarda bloklanadi.
- Mavjud stek: NestJS 11 + Fastify, Prisma 6, Redis, Zod, Jest. Xatolar `AppError` kodi bilan, matn uch tilda.
- Mavjud 157 unit va 47 e2e test o'tishda davom etishi kerak (e2e kirish usuli o'zgaradi).
- Google Client ID hali yo'q; kod va testlar usiz yozilishi kerak.

## Ko'rib chiqilgan yo'llar

| | Yo'l | Xulosa |
|---|---|---|
| **A (tanlandi)** | Frontend Google Identity Services'dan ID token oladi → `POST /auth/google` → backend tokenni Google ochiq kalitlari bilan tekshiradi va o'z JWT tokenlarini beradi | Turli domenlarda ishlaydi, backendga faqat Client ID kerak, sir (client secret) kerak emas |
| B | Backend Google'ga yo'naltiradi, cookie sessiya | Turli domen tufayli cookie bloklanadi; demoda sinish xavfi |
| C | Firebase / Clerk | Yana bir tashqi xizmat; rollar va monopolist mantiqi baribir bizda |

Egasi "demoda eng yaxshi ishlaydigan yo'l"ni so'radi; A shu.

## Dizayn

### Kirish oqimlari

**Foydalanuvchi (asosiy ilova)**

```
Google tugmasi → idToken
POST /auth/google { idToken }
   → { accessToken, refreshToken, user, onboardingRequired }
onboardingRequired bo'lsa:
POST /me/onboarding { accountType, organization? }
keyin har so'rovda:  Authorization: Bearer <accessToken>
muddati tugasa:      POST /auth/refresh { refreshToken }
chiqish:             POST /auth/logout { refreshToken }
```

**Admin (alohida ilova)** — email va parol:

```
POST /admin/auth/login { email, password } → { accessToken, refreshToken, user }
```

Egasi tasdiqladi (2026-12-03): admin email va parol bilan kiradi. Admin panel alohida domen emas: o'sha frontend domenida alohida yo'lda (masalan `/admin`) turadi, o'z UX/UI bilan; backendda `/admin/*` API bo'limi. Adminlar ro'yxatdan o'tmaydi: birinchi admin `.env` dagi `ADMIN_EMAIL` / `ADMIN_PASSWORD` dan ishga tushishda yaratiladi, qolganlari `npm run admin:create` bilan.

**Demo zaxirasi:** `AUTH_DEV_LOGIN=true` bo'lsa `POST /auth/dev-login { email, name? }` Google'siz foydalanuvchi tokenini beradi (frontend ishlab chiqish va Google ishlamay qolgan holat uchun). Standart qiymat `false`; `NODE_ENV=production` da yoqilgan bo'lsa server ishga tushganda logga ogohlantirish yozadi. Himoyasi (tuzuvchining qarori): so'rovda `.env` dagi `AUTH_DEV_LOGIN_KEY` bilan bir xil `key` bo'lishi shart, va bu yo'l hech qachon admin tokenini bermaydi (email admin hisobiga tegishli bo'lsa rad etadi).

**Admin va foydalanuvchi alohida hisoblar** (tuzuvchining qarori): admin hisobi faqat admin panel uchun. Admin emaili bilan Google orqali asosiy ilovaga kirish rad etiladi (`USE_ADMIN_PANEL`, 403); admin mahsulot yo'llaridan foydalanmaydi. Adminga asosiy ilova ham kerak bo'lsa, boshqa Google hisobi bilan kiradi.

### Tokenlar

- Access: JWT, HS256, `JWT_SECRET`, 15 daqiqa. Ichida `sub` (user id), `role`.
- Refresh: tasodifiy satr, 30 kun, bazada faqat SHA-256 xeshi saqlanadi. Har yangilashda almashadi (rotation); eski token almashganidan keyin 30 soniya ichida yana kelsa (ikki oyna yoki takrorlangan so'rov) yangi juftlik beriladi; 30 soniyadan keyin kelsa o'g'irlangan deb hisoblanib, shu foydalanuvchining barcha refresh tokenlari bekor qilinadi (tuzuvchining qarori: demoda foydalanuvchi tasodifan chiqib ketmasligi uchun).
- Parol xeshi: Node `crypto.scrypt` (yangi paket kerak emas).
- Google tokenini tekshirish: `jose` kutubxonasi, Google JWKS, `aud = GOOGLE_CLIENT_ID`, `iss` Google, `email_verified = true`.

### Ma'lumotlar

```
users
  id, email (unique), name, avatar_url, role ('user' | 'admin'),
  google_sub (unique, null), password_hash (null),
  account_type (null | 'entrepreneur' | 'legal_entity'),
  blocked (bool), created_at, last_login_at

organizations                     -- faqat yuridik shaxs uchun, foydalanuvchiga bitta
  id, user_id (unique), name, stir (unique, 9 raqam), region, activity,
  monopoly_status ('none' | 'pending' | 'confirmed' | 'rejected'),
  registry_stir (null), reviewed_by, reviewed_at, review_note, created_at

dominant_entities                 -- ustun mavqeli subyektlar reyestri (mock)
  stir (pk), name, market, region, source

refresh_tokens
  id, user_id, token_hash (unique), expires_at, revoked_at, created_at

products.user_id  (yangi, null bo'lishi mumkin)   products.session_id → null bo'lishi mumkin
```

Eski `sessions` jadvali va eski mahsulotlar joyida qoladi (egasiz). `POST /sessions` olib tashlanadi; uning javobidagi `greeting` va `examples` `GET /auth/me` ga ko'chadi.

### Monopolistni aniqlash

1. Onboardingda yuridik shaxs nom va STIR kiritadi (9 raqam tekshiriladi, takror STIR rad etiladi).
2. STIR `dominant_entities` da bo'lsa `monopoly_status = pending`, bo'lmasa `none`.
3. Admin `pending` ro'yxatini ko'radi va tasdiqlaydi (`confirmed`) yoki rad etadi (`rejected`). Admin reyestrda yo'q tashkilotni ham qo'lda `confirmed` qila oladi. Qaror qaytariladigan (tuzuvchining qarori): admin istalgan holatdan `confirmed` yoki `rejected` ga o'tkaza oladi, xato tasdiqni shunday tuzatadi; har o'zgarishda kim, qachon va izoh yoziladi. Holat o'zgarmaydigan qaror (`confirmed` → `confirm`) 409 qaytaradi.
4. Kodning qolgan qismi bitta savol beradi: `organization.monopolyStatus === 'confirmed'`. `pending` holatidagi tashkilot oddiy yuridik shaxs kabi ishlaydi.

Reyestr mock: O'zbekistondagi taniqli tabiiy monopoliya va ustun mavqeli korxonalar uslubidagi 20–30 ta yozuv, `data/dominant-entities.json` dan ishga tushishda bazaga yuklanadi. Demo uchun STIR raqamlari hujjatda ko'rsatiladi.

### Ruxsatlar

- `AuthGuard`: `Authorization: Bearer` ni tekshiradi, `request.user = { id, role }` qo'yadi, bloklangan foydalanuvchini rad etadi, daqiqalik limitni endi foydalanuvchi bo'yicha sanaydi.
- `@Roles('admin')` + `RolesGuard`: `/admin/*` nazoratchilarida.
- `OnboardedGuard`: hisob turi tanlanmagan foydalanuvchi mahsulot yo'llariga kirsa `403 ONBOARDING_REQUIRED`.
- `@CurrentUser()` dekoratori `@SessionId()` o'rnini bosadi; `getOwned(sessionId, …)` → `getOwned(userId, …)`.
- Admin oddiy foydalanuvchi yo'llarida boshqalarning mahsulotini ko'rmaydi; buning uchun 6-bosqichda alohida admin yo'llari bo'ladi.

### API (shu bosqichda)

| Yo'l | Kim | Vazifa |
|---|---|---|
| `POST /auth/google` | hamma | Google token → tizim tokenlari |
| `POST /auth/refresh`, `POST /auth/logout` | hamma | |
| `POST /auth/dev-login` | faqat bayroq yoqilganda | Demo zaxirasi |
| `GET /auth/me` | kirgan | Foydalanuvchi, tashkilot, monopolist holati, salomlashuv |
| `POST /me/onboarding` | user | Hisob turi va tashkilot |
| `PATCH /me/organization` | user | Nom, hudud, faoliyat (STIR o'zgarmaydi) |
| `POST /admin/auth/login` | hamma | Admin kirishi |
| `GET /admin/users` | admin | Ro'yxat, sahifalab, filtr: rol, hisob turi |
| `PATCH /admin/users/:id` | admin | Bloklash / blokdan chiqarish |
| `GET /admin/organizations` | admin | Filtr: `monopolyStatus` |
| `POST /admin/organizations/:id/monopoly` | admin | `{ decision: 'confirm' | 'reject', note? }` |
| `GET /admin/dominant-entities` | admin | Reyestr (mock) |

Mavjud barcha mahsulot, xarajat, chat, hisobot, fayl va vazifa yo'llari o'zgarmaydi, faqat `X-Session-Id` o'rniga `Authorization` talab qiladi.

### Kengayuvchanlik

```
src/modules/
  auth/           AuthController, AuthService, TokenService,
                  identity/  IdentityProvider interfeysi + google.provider.ts, fake.provider.ts
  user/           UserService, MeController
  organization/   OrganizationService, monopoly registry
  admin/          AdminAuthController, AdminUsersController, AdminOrganizationsController
src/common/auth/  AuthGuard, RolesGuard, OnboardedGuard, @Roles, @CurrentUser, roles.ts
```

- `IdentityProvider { name; verify(credential): Promise<Identity> }` — yangi kirish usuli (masalan OneID yoki E-imzo) yangi fayl va bitta ro'yxatga qo'shish. Google tekshiruvchisi testlarda soxta provayder bilan almashadi (`AUTH_IDENTITY=fake`, hozirgi `AI_PROVIDER=fake` kabi).
- Rollar `roles.ts` da bitta ro'yxat; `regulator` roli keyin shu yerga qo'shiladi.
- Loyiha shu bosqichda haqiqiy Nest modullariga bo'linadi (hozir hammasi bitta `AppModule` da): yangi to'rt modul alohida `*.module.ts` bilan yoziladi, eski xususiyatlar hozircha joyida qoladi va keyingi bosqichlarda tegilganida ko'chiriladi.

### Sozlamalar (`.env`)

`GOOGLE_CLIENT_ID`, `JWT_SECRET` (productionda majburiy, kamida 32 belgi), `ACCESS_TOKEN_TTL_SECONDS=900`, `REFRESH_TOKEN_TTL_DAYS=30`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `AUTH_DEV_LOGIN=false`, `AUTH_DEV_LOGIN_KEY`, `AUTH_IDENTITY=google|fake`. CORS ruxsat etilgan sarlavhalariga `Authorization` qo'shiladi.

### Xatolar (uch tilda)

`AUTH_REQUIRED` 401, `TOKEN_INVALID` 401, `TOKEN_EXPIRED` 401, `GOOGLE_TOKEN_INVALID` 401, `CREDENTIALS_INVALID` 401, `USER_BLOCKED` 403, `FORBIDDEN` 403, `ONBOARDING_REQUIRED` 403, `ALREADY_ONBOARDED` 409, `STIR_INVALID` 400, `STIR_TAKEN` 409, `USE_ADMIN_PANEL` 403, `MONOPOLY_STATUS_UNCHANGED` 409.

### Sinov

- Unit: token berish va tekshirish, refresh almashuvi va qayta ishlatishni aniqlash, parol xeshi, STIR tekshiruvi, monopolist holati o'tishlari, guardlar.
- e2e: Google (soxta provayder) bilan kirish → onboarding → mahsulot yaratish; boshqa foydalanuvchi mahsulotiga 404; `user` `/admin/*` ga 403; admin kirishi va monopolistni tasdiqlash; refresh va logout; dev-login bayroqsiz 404. Mavjud e2e testlar yangi kirish bilan o'tadi.
- Qo'lda: haqiqiy Google Client ID kelgach bitta haqiqiy kirish.

### Hujjatlar

- `FRONTEND_API.md`: sessiya bo'limi o'rniga auth bo'limi (Google tugmasi, tokenni saqlash va yangilash, onboarding ekranlari, xato kodlari).
- Yangi `ADMIN_API.md`: admin panel jamoasi uchun (kirish, foydalanuvchilar, tashkilotlar, monopolistni tasdiqlash). 6-bosqichda to'ldiriladi.
- `ARCHITECTURE.md`, `PROGRESS.md`, `.env.example` yangilanadi.

## Egasidan kerak

- Google Cloud Console → OAuth Client ID (Web application), ruxsat etilgan JavaScript manbalari: Vercel domeni va `http://localhost:5173`.
- Admin email va parol (yoki tuzuvchi vaqtinchalik parol yaratadi).

## Tuzuvchiga qoldirilgan

Fayl nomlari, DTO shakli, sahifalash parametrlari, mock reyestr yozuvlari, migratsiya tafsilotlari.

## Serverga chiqarish

Bu o'zgarish hozirgi frontendni ishlamaydigan qiladi (u `X-Session-Id` yuboradi). Kod faqat shu kompyuterda sinaladi; serverga egasi aytganda va frontend tayyor bo'lganda chiqariladi.
