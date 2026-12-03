# PROGRESS — SmartPrice AI backend

Oxirgi yangilanish: 2026-12-03. Davom ettirish uchun: shu faylni, keyin `git log` ni o'qing.

## 2026-12-03: yangi yo'nalish — AI for market monitoring (8 bosqich)

Egasining topshirig'i (`~/Documents/claude uchun.odt`): Google orqali kirish va rollar, monopolistni ajratish, lokal LLM (Ollama `qwen3:8b`, Tailscale orqali), ~500 mahsulotli mock data, qonuniy narx qoidalari (VM 722-son 29.12.2023 va VM 54-son 05.02.1999), raqobatchilar va davlat narxi bilan taqqoslash (grafik va jadval uchun API), admin panel va regulyator ko'rinishi, lokal model uchun internet qidiruvi, frontend uchun md hujjatlar. Faqat backend. Har bosqich: dizayn (`docs/superpowers/specs/`) → egasining tasdig'i → reja (`docs/superpowers/plans/`) → kod va testlar.

| # | Bosqich | Holat |
|---|---|---|
| 1 | Auth va RBAC | **Bajarildi** (pastda) |
| 2 | Ollama provayderi, mahsulot turiga qarab savollar | **Bajarildi**, haqiqiy `qwen3:8b` bilan sinaldi (pastda) |
| 3 | Mock data (~500 mahsulot, oyma-oy narxlar) | **Bajarildi** (2026-12-03), pastda |
| 4 | Qonuniy tannarx va narx qoidalari | **Bajarildi** (2026-12-03), pastda |
| 5 | Taqqoslash API (raqobatchilar, davlat narxi, marja, foyda va zarar) | **Bajarildi** (2026-12-03), pastda |
| 6 | Admin panel diagrammalari va regulyator API | **Bajarildi** (2026-12-03), pastda |
| 7 | Lokal model uchun internet qidiruvi | **Bajarildi** (2026-12-03), haqiqiy `qwen3:8b` bilan sinaldi, pastda |
| 8 | Frontend uchun yakuniy md va API hujjati | **Bajarildi**: `FRONTEND_API.md`, `ADMIN_API.md`, `FRONTEND_GUIDE.md` |

Egasining qarorlari: anonim sessiya yo'q; admin panel o'sha domenda `/admin` yo'lida, alohida UX/UI, email va parol bilan; monopolist = STIR reyestrda + admin tasdig'i; yangi ochiq repo `github.com/Doniyor6444/smartprice` (`origin`; eski repo `old-origin`).

### 2-bosqich: lokal model va mahsulotga qarab savollar (bajarildi)

Dizayn: `docs/superpowers/specs/2026-12-03-local-llm-guided-chat-design.md`. Arxitektura: `ARCHITECTURE.md` 12-bo'lim. Frontend uchun: `FRONTEND_API.md` "Mahsulot turi va savollar".

- `OllamaProvider` (`/api/chat`, `think: false`, JSON sxema), provayderlar zanjiri `AI_PROVIDERS=ollama,openrouter`, tez voz kechish (60 s), `/health` da `aiProviders`.
- 24 ta faoliyat turi shabloni (`backend/data/cost-templates.json`), nomdan tur aniqlash (kalit so'zlar, noaniq bo'lsa model).
- Egasining qarori (2026-12-03): **savolni AI yozsin.** Mahsulot yaratilganda model shu mahsulot uchun savollarni yozadi (`generate_cost_questions`); shablon unga namuna va zaxira. Savolni navbat bilan kod beradi, javobni kod yozadi.
- "250 gramm, kilosi 7500" kabi javobdan model faqat sonlarni ajratadi, hisobni kod qiladi.
- Yo'l-yo'lakay tuzatildi: qoidaga asoslangan zaxira suhbat kirillcha "нет", "да", "йўқ" ni tushunmas edi (`\b` faqat lotin harflarini biladi).

Tekshiruv (shu kompyuterda): `npm run lint` toza, `npm run build` o'tdi, `npm test` 359 / 359, `npm run test:e2e` 105 / 105. Mustaqil tekshiruvdan keyin tuzatildi: model aytgan har bir son foydalanuvchi xabarida bo'lishi shart (o'ylab topilgan summa yozilmaydi); "45.000" endi 45 000 deb o'qiladi; "3 kun", "2 ishchi", "10%", "100$", "kuniga 50 ming" summa sifatida yozilmaydi; "oyiga 3 mln" oylik xarajat bo'lib yoziladi; qo'lda kiritilgan xarajat o'z kategoriyasidagi savollarni yopadi; sekin javob Ollama'ni 60 soniyaga o'chirib qo'ymaydi (faqat ulanish xatosi). Qurilgan server soxta Ollama serveriga ulanib ishga tushirildi: `/health` → `ollama ok`, mahsulot yaratildi, AI yozgan savollar bilan suhbat, `200 gramm, kilosi 12000` → 2 400 so'm yozildi.

**Haqiqiy `qwen3:8b` bilan sinov (2026-12-03, noutbuk `win-or9ehquth8q`, Tailscale `100.64.238.76:11434`, ~46 token/s):**

| O'lchov | Natija |
|---|---|
| Murakkab javobni o'qish ("250 грамм, килограмм по 7500", "1,8 метр, метри 35 минг", "200 gramm, kilosi 12000") | 3 tilda to'g'ri, 1,0–1,5 s |
| "bunaqa xarajatim yo'q", "такого расхода нет" | to'g'ri o'tkazib yuborildi, 0,4–0,5 s |
| "oyiga 2 mln", "в месяц 6 млн" | oylik xarajat bo'lib yozildi, 0,7 s |
| Oddiy javob ("35 ming", "билмайман", "йўқ") | modelsiz, 0,0 s |
| Mahsulot yaratish, rus tili (AI xarajat nomlarini topadi) | 6,5 s |
| Mahsulot yaratish, o'zbek tili (shablon) | 1,4–2,3 s |
| Model birinchi marta yuklanganda | 35 s gacha (keyin `OLLAMA_KEEP_ALIVE=30m` xotirada ushlab turadi) |

**Model sifati bo'yicha xulosa.** `qwen3:8b` o'zbekcha to'liq savol yoza olmaydi: bitta ma'nosiz gapni 6 marta takrorladi ("Bir bosh tog' asali yasash uchun necha so'mlik tayyor asal ketadi?"). Faqat xarajat nomlarini so'raganda: rus tilida yaxshi ("Сахар для кормления пчёл", "Стеклянные банки с крышкой", "Работа пасечника"), o'zbekchada yaroqsiz ("Ko'ylak uchun poyiz", "sifatli qaytma", "шифер ҳужуми", ba'zan inglizcha). Shuning uchun:

- Model endi faqat **qisqa xarajat nomlarini** topadi; savol gapini kod tuzadi (`«Мука»: сколько сумов уходит на единицу товара?`). Takror, mahsulot nomining o'zi, boshqa alifbodagi nom rad etiladi; 3 tadan kam qolsa shablon so'raladi.
- Standart sozlama `AI_QUESTION_LOCALES=ru`: AI nomlari faqat rus tilida ishlatiladi, o'zbekchada (lotin va kirill) qo'lda yozilgan 24 ta shablon so'raladi. O'zbekchada ham yoqish: `AI_QUESTION_LOCALES=ru,uz,uz-Cyrl` (sifat yuqoridagidek bo'ladi).

**Tekshirilmagan:** serverga chiqarilmagan (production server Tailscale tarmog'ida emas); OpenRouter zaxirasiga o'tish haqiqiy kalit bilan sinalmagan (faqat testlarda); bir vaqtda bir nechta foydalanuvchi bilan noutbukdagi model tezligi o'lchanmagan.

Ma'lum cheklovlar: AI topgan xarajat nomlari yaratilgan tilda qoladi (til almashtirilsa tarjima qilinmaydi); so'z bilan yozilgan sonlar ("bir yarim metr") o'qilmaydi, jami summa so'raladi; mahsulot yaratish ketma-ket 2–3 model chaqiruvini kutadi; bir vaqtda yuborilgan ikki xabar bitta javobni ikki marta yozishi mumkin; shablon almashtirilganda avval yozilgan xarajatlar qoladi; lokal model uchun internet qidiruvi 7-bosqichda.

### 1-bosqich: Auth va RBAC (bajarildi)

- **Kirish:** `POST /auth/google` (Google ID token → access JWT 15 daqiqa + almashinuvchi refresh token 30 kun), `/auth/refresh`, `/auth/logout`, `GET /auth/me`. `POST /sessions` va `X-Session-Id` olib tashlandi; hamma mahsulot yo'llari `Authorization: Bearer` talab qiladi.
- **Ro'yxatdan o'tish:** `POST /me/onboarding` — tadbirkor yoki yuridik shaxs (nom + STIR). STIR reyestrda (`data/dominant-entities.json`, 25 ta o'ylab topilgan "Demo ..." korxona, STIR `200000001`–`200000025`) bo'lsa `pending`.
- **Admin:** `POST /admin/auth/login`, foydalanuvchilar ro'yxati va bloklash, tashkilotlar, monopolistni tasdiqlash yoki rad etish, reyestr. Birinchi admin `.env` dan (`ADMIN_EMAIL`, `ADMIN_PASSWORD`); `npm run admin:create`.
- **Demo zaxirasi:** `AUTH_DEV_LOGIN=true` + `AUTH_DEV_LOGIN_KEY` bilan `POST /auth/dev-login` (standart o'chiq, admin tokeni bermaydi). `npm run fixtures` va `npm run loadtest` endi shu orqali kiradi.
- **Baza:** `users`, `organizations`, `dominant_entities`, `refresh_tokens`; `products.user_id`. Eski `sessions` va egasiz mahsulotlar o'chirilmadi.
- **Hujjatlar:** `FRONTEND_API.md` (1-bo'lim qayta yozildi), yangi `ADMIN_API.md`, `ARCHITECTURE.md` 11-bo'lim.

Tekshiruv (shu kompyuterda): `npm run lint` toza, `npm run build` o'tdi, `npm test` 234 / 234, `npm run test:e2e` 78 / 78. Mustaqil tekshiruvdan keyin tuzatildi: boshqa Google hisobi mavjud hisob emaili bilan kira olmaydi (`ACCOUNT_CONFLICT`); `AUTH_IDENTITY=fake` productionda rad etiladi; kirish limiti faqat muvaffaqiyatsiz urinishlarni sanaydi; Google tekshiruvchisi lokal imzolangan tokenlar bilan sinaldi (`aud`, `iss`, `email_verified`, muddat, begona kalit). Qurilgan server 4001-portda ishga tushirilib, curl bilan to'liq oqim sinaldi: dev-login → ro'yxatdan o'tmasdan mahsulot `403` → yuridik shaxs (STIR reyestrda) `pending` → mahsulot yaratildi → admin kirdi → monopolistni tasdiqladi → `GET /auth/me` da `isMonopolist: true`; sotuvchi `/admin/users` da `403`.

**Tekshirilmagan:** haqiqiy Google tokeni bilan kirish (`GOOGLE_CLIENT_ID` hali yo'q; tekshiruvchi faqat lokal kalit bilan sinalgan, Google'ning o'z kalitlari bilan emas).

**Keyinga qoldirilgan mayda kamchiliklar:** bloklash paytida uchib ketayotgan so'rov keshni qayta yozsa, bloklangan foydalanuvchi 60 soniyagacha ishlashi mumkin; bir vaqtda ikki marta birinchi kirish `500` berishi mumkin; almashgan refresh token 30 soniya ichida bir necha marta ishlatilishi mumkin; ism va rasm keyingi kirishlarda yangilanmaydi; eski refresh tokenlar bazadan tozalanmaydi. Hal qilinmagan savollar: istalgan foydalanuvchi istalgan STIR ni egallashi mumkin (egalik isboti yo'q, admin bo'shata olmaydi); tadbirkor keyin yuridik shaxsga o'ta olmaydi. Serverga chiqarilmagan: production serverda hali eski (sessiyali) versiya ishlayapti va hozirgi frontend (`frontend/`) yangi backend bilan ishlamaydi, to kirish ekrani qo'shilmaguncha. Chiqarishda serverdagi `backend/.env` ga `JWT_SECRET`, `GOOGLE_CLIENT_ID`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` qo'shilishi shart (JWT_SECRET siz production ishga tushmaydi).

### 3-bosqich: mock ma'lumot va bozor kuzatuvi (bajarildi, 2026-12-03)

- **Katalog:** `backend/data/mock-market.json` — 25 kategoriya, 499 mahsulot va xizmat, nomlari o'zbek (lotin, kirill) va rus tilida. 55 tasini reyestrdagi monopolistlar ishlab chiqaradi, 24 tasi davlat tarifi, 56 tasida davlat e'lon qiladigan o'rtacha narx bor. Narxlar taxminiy, statistika emas.
- **Sotuvchilar:** reyestrdagi 25 monopolist (nomi bilan) va 72 nomsiz tadbirkor.
- **Narxlar:** 12 oy, 24 300 qator (mahsulot × sotuvchi × oy): narx, tannarx, sotilgan hajm. Yillik o'sish 6–14%, meva-sabzavotda mavsumiylik, tarifda pog'onali o'zgarish. Har ishga tushirishda bir xil natija.
- **Ataylab qo'yilgan 6 ta holat** (oxirgi 4 oyda): sement, shakar, un — keskin o'sish; gaz, benzin, issiq suv — rasmiy narxdan yuqori. Jami 18 ta ogohlantirish.
- **API:** `/monitoring/categories`, `/monitoring/products`, `/monitoring/products/:id` (hamma uchun, nomsiz); `/admin/regulator/summary`, `/alerts`, `/monopolists`, `/monopolists/:id`, `/products/:id` (admin). Standart davr oxirgi 4 oy, `months=1..24`.
- **Shu bosqichda qo'shimcha:** `GET /products` (mahsulotlarim); erkin suhbatda modelning o'ziga yozgan inglizcha eslatmasi javob bo'lib ketmaydigan qilindi (serverdagi jonli sinovda topildi).
- **Mustaqil tekshiruvdan keyin tuzatildi:** sotuvchiga ko'rinadigan bozor raqamlari endi faqat nomsiz tadbirkorlardan va kamida 3 sotuvchi bo'lganda (ilgari tarifli mahsulotda monopolistning aniq narxi ko'rinib qolardi); tushib qolgan oy ustidan sakrash ham `sharp_rise` beradi; "oxirgi oy" yetarlicha to'lgan oy bo'yicha; `MONITORING_SEED_MOCK` standart `false`, yoqilganda eskirgan mock'ni o'zi yangilaydi; mock'da ekilgan qoidabuzarlik tannarxni ko'tarmaydi; ikki mahsulot birligi `kg` ga to'g'rilandi.
- **Testlar:** 382 unit, 125 e2e.
- **Server:** `CHAT_MODE=guided` yoqildi (savollarni ilova beradi, model javobni o'qiydi); Tailscale o'rnatildi, lekin hisobga kirish egadan kutilmoqda — ungacha server noutbukdagi modelni ko'rmaydi va OpenRouter bilan ishlaydi.

Cheklovlar: ma'lumot mock; ogohlantirish chegaralari (15%, 5%) vaqtinchalik, qonuniy qoidalar 4-bosqichda; "regulyator" alohida rol emas, admin hisobi bilan kiriladi; mock faqat `MONITORING_SEED_MOCK=true` muhitda o'zi yangilanadi. Keyinga qoldirilgan mayda ishlar: `q` dagi `%`/`_` belgilari va nol bayt (500 o'rniga 400), ogohlantirishlar ro'yxatini sahifalash, haqiqiy hajm uchun `(product_id, month)` indeksi va so'rovlarni yengillashtirish, mavsumiylikni mahsulot darajasida berish.

### 4–7-bosqichlar: qonuniy qoidalar, solishtirish, admin bozori, lokal qidiruv (bajarildi, 2026-12-03)

Egasi qolgan bosqichlarni birdaniga tasdiqladi; bitta `feature/legal-pricing` tarmog'ida qilindi.

- **4. Qonuniy qoidalar.** Manba: VM 54-son (05.02.1999, lex.uz/docs/-264422) — xarajatlar tarkibi; VM 722-son (29.12.2023, lex.uz/docs/6770769) — monopolist narxlari. `modules/legal/cost-structure.ts`: har xarajat qaror guruhiga tushadi (ishlab chiqarish: moddiy, mehnat, amortizatsiya, boshqa; davr: sotish, ma'muriy, boshqa; moliyaviy); jarima va penya tannarxga kiritilmaydi. `modules/legal/price-rules.ts`: faqat tasdiqlangan monopolistga — rentabellik (sof foyda ÷ asosli xarajat), deklaratsiya eslatmasi (7, 18-band), tarifdan baland narx: asossiz daromad (48-band) va tushumning 5% jarimasi (59-band), monopol yuqori/past narx belgilari (28, 29-band).
- **Qarorda yo'q narsa o'ylab topilmadi:** 722-son rentabellikka raqamli chegara qo'ymaydi (monopol yuqori narx sifat belgilari bilan aniqlanadi), shuning uchun "X% dan oshmasin" degan qoida yo'q. Qarorning 2-ilovasi (tartibga solinadigan tovarlar ro'yxati) lex.uz dan olinmadi — o'rniga mock katalogdagi `priceBasis: tariff` ishlatiladi.
- **5. Solishtirish.** `GET /products/:id/comparison` (oyma-oy bozor va rasmiy narx, tannarx tarkibi, narxlar jadvali, foyda egri chizig'i, tavsiya, qonuniy tekshiruv), `POST …/comparison/check` (slayder), `PUT`/`DELETE …/benchmark`. Mahsulot kuzatuv katalogiga nomi bo'yicha (uch tilda, o'lcham so'zlarisiz) bog'lanadi yoki foydalanuvchi tanlaydi. Monopolistga tarifli mahsulotda tavsiya — tarifning o'zi. AI chaqirilmaydi.
- **Regulyator:** ogohlantirishlarda tannarx o'zgarishi va "xarajat tushuntiradimi", tarifdan baland holatlarda asossiz daromad va ehtimoliy jarima; umumiy sahifada jami summalar; grafiklar uchun oyma-oy rentabellik.
- **6. Admin bozori.** `GET /admin/market/overview`: kategoriyalar bo'yicha narx indeksi, eng ko'p o'zgargan mahsulotlar, hududlar bo'yicha sotuvchilar, platformadagi haqiqiy foydalanuvchilar ma'lumoti. Hammasi nomsiz, har raqam ortida kamida 3 sotuvchi.
- **7. Lokal model internetdan qidiradi.** Model o'zi qidira olmaydi, shuning uchun backend qidiradi (o'zimizdagi SearXNG, docker-compose `searxng` xizmati, kalitsiz), model natijalarni o'qib narxlarni ajratadi. Haqiqiy sinov (server qidiruvi + noutbukdagi `qwen3:8b`): "Сахар 1 кг" — 12 990 va 15 000 so'm, "Samsung Galaxy A55" — 2 450 000 va 4 553 800 so'm, har biri ~10 soniya, OpenRouter'siz. Sinovda model so'mni dollar deb o'qidi va natijada yo'q narxni yozdi — endi narx va valyuta qidiruv matnining o'zidan tekshiriladi, mos kelmagani tashlanadi. DuckDuckGo va Bing serverdan to'g'ridan-to'g'ri CAPTCHA berdi, SearXNG ishladi.
- **Mustaqil tekshiruvdan keyin tuzatildi:** internetdan o'qilgan narx endi aynan o'z natijasi matnida butun son sifatida turishi shart, valyuta yonidagi belgidan olinadi ("yetkazib" so'zi "y.e." deb o'qilardi; katta sonning bo'lagi, yil, telefon raqami narx bo'lib o'tardi); lokal model javob bera olmasa uning qidiruv natijalari keyingi provayder javobiga qo'llanmaydi; katalogga bog'lashda bitta umumiy so'z ("Go'sht" → go'sht maydalagich) yoki boshqa nav (AI-95 → AI-80) endi mos kelmaydi; platforma medianasida har sotuvchidan bitta raqam; o'lchov birligi tilga bog'liq emas; juda baland stavkalarda solishtirish 400 bermaydi.
- **Testlar:** 411 unit, 135 e2e.
- **Server (2026-12-03):** `main` (d0925c6) joylandi, zaxira `/root/backups/smp-2026-12-03-before-stage4-7.sql.gz`. Production'da sinaldi: solishtirish (Tandir non → tavsiya 4 200 so'm, bozorga qarab), benchmark tanlash va qaytarish, sotuvchiga `/admin/market` 403, admin bozor ko'rinishi (72 sotuvchi, 475 mahsulot, 25 kategoriya), regulyator summalari, konteyner ichidan lokal model qidiruvi (guruch, Galaxy A55 — 7 ta do'kon narxi, 8–19 soniya). Sinov foydalanuvchisi o'chirildi.

Cheklovlar: qonuniy tekshiruv dastlabki signal, rasmiy xulosa emas; regulyator raqamlari mock ma'lumotga asoslangan; "xarajat tushuntiradi" mezoni (tannarx narxning kamida yarmi tezligida o'sgan) qarordan emas, o'zimizning talqin; SearXNG tashqi qidiruv tizimlariga bog'liq — ular to'sib qo'ysa lokal qidiruv bo'sh qaytadi va navbat OpenRouter'ga o'tadi (kalit bo'lsa).

### Tanishuv suhbati (2026-12-03, 8 bosqichdan keyingi qo'shimcha)

Egasining talabi: foydalanuvchi kirganda suhbat boshlansin, AI qisqa savollar bilan tadbirkorni tanib olsin, internetdan qidirsin; savollar qolipdan bo'lmasin.

- **API:** `GET /me/intro`, `POST /me/intro/chat` (SSE), `POST /me/intro/restart`; `/auth/me` da `user.introRequired` va `user.businessProfile`.
- **Qanday ishlaydi:** har javobni model o'qiydi (faoliyat, rol, asosiy mahsulot, oylik hajm, sotuv joyi, hudud); keyingi savol nima noma'lumligiga qarab tanlanadi va tadbirkorning o'z so'zi bilan tuziladi. Yetarli ma'lumot yig'ilgach mahsulot kuzatuv katalogidan va internetdan qidiriladi, yaratiladi va birinchi xarajat savoli beriladi. Rol mahsulotning savollar to'plamini belgilaydi (ishlab chiqaruvchi → xomashyo, savdogar → xarid narxi).
- **O'lchov (haqiqiy `qwen3:8b`):** javobni tushunish uch tilda ham yaxshi, har qadam 2–4 soniya. Lekin model o'zi yozgan savol o'zbekchada buzuq ("Siz nima sifatida ishlaydiganizni aytaring?"), ruschada g'aliz ("Через какую продажу вы реализуете форму?"). Shuning uchun savol matnini ilova tuzadi; model yozishi `AI_INTRO_WORDING_LOCALES` bilan yoqiladi (standart bo'sh) — kuchliroq model ulanganda.
- **Model xatolaridan himoya (sinovda ko'rilgan):** nonvoyni keyingi qadamda "xizmat" deb o'zgartirdi, "400 ta atrofida"dan sotuv joyi yasadi, hududni o'ylab topdi. Endi ma'lum narsa qayta yozilmaydi (faqat tadbirkor raqam bilan tuzatsa), sotuv joyi va hudud faqat xabarda aytilgan bo'lsa olinadi, "olib sotaman" yoki "oyiga 30 ta" kabi aniq so'zlar model o'qishidan ustun turadi.
- **Katalog narxlari tekshirildi:** 499 ta bazaviy narx O'zbekiston bozoriga qarab ko'rib chiqildi (non 4 500, shakar 13 000, mol go'shti 95 000–119 000, AI-92 11 500, elektr 600/1000, gaz 1 500 va h.k.) — jiddiy nomuvofiqlik topilmadi, o'zgartirilmadi. Frontend serverga ulana olmaganda jimgina demo rejimga o'tib, `fixtures/` dagi namunaviy ("Futbolka") ma'lumot va tayyor suhbatni ko'rsatgan — "narxlar real emas" taassurotining ehtimoliy manbai shu.
- **Hujjat:** `FRONTEND_API.md` 1a, `FRONTEND_GUIDE.md` 3.2a, `ADMIN_API.md` 7 (katalog kategoriyalar bo'yicha).
- **Mustaqil tekshiruv (bir o'tish):** bir vaqtda kelgan ikki so'rov ikkita mahsulot ochmasligi uchun har foydalanuvchining navbati; "12,000" / "12.000" minglik deb o'qiladi, son davr so'ziga ("oyiga", "kuniga") yaqini olinadi; rol faqat butun so'zdan o'qiladi; salomlashuv, "bilmayman" va savol javob deb olinmaydi; ma'lum rol va hajmni keyingi gap o'zgartirmaydi; mahsulot yaratilishi bilan holat darhol saqlanadi.
- **Testlar:** 425 unit, 145 e2e.

## 2026-11-16: ma'lumot aniqligi, katalog, interfeys

**Bozor raqamlari aniqroq.** E'lon narxlari mahsulot sotiladigan o'lchov birligiga keltiriladi (`backend/src/common/units.ts`): 50 kg qop 36 000 so'm → 720 so'm/kg; dona sotiladigan mahsulotga kg yoki komplekt narxi solishtirilmaydi; birligi yozilmagan e'lon birligi ma'lum e'lonlar (yoki rasmiy narx) darajasidan 4 baravardan ortiq farq qilsa chiqariladi. Statistika qo'mitasi kuzatadigan mahsulotlarda rasmiy o'rtacha chakana narx alohida ko'rsatiladi (`market.official`). Sinov (real ma'lumot): "sement, 50 kg qop" da 7 ta kg narxi qop narxlaridan ajratildi; "guruch, kg" da rasmiy narx 14 999 so'm/kg, FixPrice ning 950 g lik qadog'i 21 053 so'm/kg ga keltirildi.

**Katalog 185 → 413 mahsulot, 14 toifa** (yangi: sport, agro, pets, business, textile, gifts), Telegram kanallar 18 → 20. Bu kompyuterdagi baza: 8 874 → 11 633 e'lon (9 837 tasi AI tekshirgan), 190 → 286 mahsulot (yig'ish davom etmoqda edi). Serverga ko'chirildi: 12 064 e'lon.

**AI xarajati o'lchovi (muhim).** Katalog e'lonlarini o'qish: 1000 e'lon ≈ 0.25 USD (Gemini Flash-Lite, matn 350 belgigacha qisqartirilgan holda ham). Birinchi urinishda oziq-ovqat toifasini to'liq qayta o'qish 8 daqiqada 1.32 USD sarfladi (taxmindan 3 baravar ko'p: Telegram postlari uzun, e'lonlarning ~90% i rad etiladi), yig'ish to'xtatildi. Shundan keyin qo'shildi: (1) modelga faqat mahsulot nomi sarlavha yoki birinchi 200 belgida uchraydigan e'lonlar beriladi (o'lchov: 31% tejaydi); (2) `CATALOG_AI_MAX_OFFERS` — bitta yig'ishda model o'qiydigan e'lonlar chegarasi (standart 500, serverda 200), tugagach yig'ish qoidalar bilan davom etadi; (3) mahsulotlar toifalar bo'yicha navbatma-navbat olinadi. Cheklangan yig'ish: 3 000 e'lon = 0.79 USD. Ogohlantirish: `CATALOG_USE_AI=true` bilan chegarasiz yangi katalogni serverda ishga tushirish bir kechada butun oylik limitni sarflashi mumkin edi.

**Chat.** `activity` hodisasi: AI yozishdan oldin nima qilayotgani (internetdan qidirish, yozib olish). Frontendda javob bir tekis chiqadi, mavzu View Transitions bilan almashadi.

**Ochiq.** Serverda bu kompyuterdagi qayta o'qish rad etgan 53 ta OLX e'loni qolgan (pitsa 21, somsa 8, non 6…): sinxronlash hech narsa o'chirmaydi, o'chirish foydalanuvchi qarori. Yangi mahsulotlarning bir qismi faqat qoidalar bilan yig'ilgan (tekshirilmagan); ular keyingi yig'ishlarda limit doirasida tekshiriladi.

## Holat

`CLAUDE_TASKS.md` dagi 0–10 bosqichlar bajarildi. 2026-11-15 da AI qatlami faqat OpenRouter ga o'tkazildi (Gemini va Claude adapterlari va SDK lari olib tashlandi) va real OpenRouter kaliti bilan sinaldi: suhbat, tool chaqiruvlari, bozor tahlili, hisobot, rasm va PDF o'qish ishladi. Tekshirilmagani (pastda): Docker.

Shu kuni avtomatik yig'ish qo'shildi: rasmiy narxlar (Markaziy bank, NarxStat, UZEX), 185 mahsulotli katalog va jadval (scheduler). Tafsilot: `ARCHITECTURE.md` 7-bo'lim, manbalar: `docs/SOURCES.md`.

| Bosqich | Holat | Izoh |
|---|---|---|
| 0. Loyiha asosi | Bajarildi | NestJS 11 + Fastify, Prisma 6, `/health`, Swagger `/docs` |
| 1. Sessiya, mahsulot, xarajatlar | Bajarildi | |
| 2. Hisoblash | Bajarildi | 29 unit test |
| 3. Checklist | Bajarildi | 4 korxona turi × 13 band, 3 tilda |
| 4. AI qatlami va chat | Bajarildi | Faqat OpenRouter (`openrouter.provider.ts`), real sinaldi; zaxira yo'riqchi |
| 5. Bozor bazasi | Bajarildi | |
| 6. Yig'uvchilar | Bajarildi | OLX + 18 Telegram kanal |
| 7. Jonli yig'ish | Bajarildi | BullMQ |
| 8. Hisobot | Bajarildi | |
| 9. Fayl tahlili | Bajarildi | pdf/rasm uchun AI kaliti shart |
| 10. Demo tayyorgarligi | Bajarildi | fixtures, loadtest, README |
| 12. Avtomatik yig'ish | Bajarildi | scheduler, `reference`, `catalog`, `listings.verified`, chat tooli `lookup_reference_price` |
| 11. Serverga tayyorlash | Bajarildi, Docker ishga tushirilmagan | `DEPLOY.md`, production compose, Caddy (HTTPS), IP limiti |

## Tekshiruv natijalari (2026-11-15)

| Tekshiruv | Natija |
|---|---|
| `npm run lint` | Toza |
| `npm run build` | O'tdi |
| `npm test` | 150 / 150 (OpenRouter adapteri uchun 10 ta yangi) |
| `npm run test:e2e` | 46 / 46 |
| OpenRouter, 6 ta model alohida (`claude-sonnet-5.5`, `claude-haiku-5.5`, `gemini-3.8-flash`, `gemini-3.5-flash-lite`, `gpt-6.1-terra`, `gpt-6-luna`) | Har biri tool chaqirdi, natijani olib javob yozdi va sxemaga mos JSON qaytardi; 1-4 s |
| OpenRouter, o'zbek ("Uy sharoitida tort", 3 xabar) | 3-5 s; bir xabardan hajm, hudud va xarajatni yozdi; mavzudan tashqari savolni rad etdi; soliq foizini saqladi |
| OpenRouter, rus (`Accept-Language: ru`, "Мужская футболка") | Rus tilida javob berdi, xarid narxini yozdi |
| OpenRouter, bozor tahlili va hisobot ("Мужская футболка") | 62 e'lon topildi, 54 tasi statistikaga kirdi, mediana 90 000, tavsiya 87 500, AI xulosasi yozildi |
| OpenRouter, bozor tahlili ("Uy sharoitida tort") | Faqat 1 ta mos e'lon topildi, bozor `insufficient`; hisobot tannarx asosida chiqdi |
| OpenRouter, fayl o'qish | Rasm (png) va PDF dan 3 tadan xarajat topildi |
| OpenRouter sarfi | Yuqoridagi barcha sinovlar taxminan $0.08 (kalit limiti oyiga $10) |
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

## Avtomatik yig'ish sinovi (2026-11-15, real manbalar)

- `npm run refresh`: 74 valyuta kursi, NarxStat 550 qator (37 tovar, mamlakat + 14 hudud), UZEX 1261 kotirovka bazaga yozildi.
- Qidiruv: "shakar" + Toshkent → mamlakat 12 327, Toshkent shahri 12 301 so'm/kg; "sement", "armatura", "AI-92" topildi; "futbolka" bo'yicha hech narsa yo'q (to'g'ri: tayyor mahsulot).
- Real suhbat (tort, Toshkent, "narxini bilmayman"): AI `lookup_reference_price` ni chaqirdi va un 7 434, shakar 12 301, sariyog' 94 964 so'm/kg ni NarxStat manbasi bilan taklif qildi.
- Katalog, 4 mahsulot (tort, sement, futbolka, krem):
  - AI siz: 16 soniya, 110 e'lon; orasida begona e'lonlar bor (krem → mikser, tort → qolip). Shuning uchun `verified=false`.
  - AI bilan birinchi yurish: $0.0156 (mahsulot boshiga ≈ $0.004). Keyingi yurishlar: $0.0025 va $0.0011, chunki faqat yangi e'lonlar tekshiriladi.
- To'liq katalog, AI bilan (185 mahsulot, 13:43–14:21, 38 daqiqa): 6 579 yangi e'lon, 800 tasi yangilandi. Oxirgi 35 soniyada tarmoq uzildi va 8 ta avto mahsulot bo'sh qoldi; ular alohida qayta yig'ildi (300 e'lon).
  - Bazada jami 7 557 e'lon (OLX 5 546, Telegram 2 011), 7 549 tasi AI tasdiqlagan. 186 mahsulot kalitidan 178 tasida kamida 5 ta tasdiqlangan chakana e'lon bor, ya'ni ular darhol javob beradi. Kam chiqqanlari: kolbasa 0, shag'al 1, pishloq 1, sariyog' 3, qatiq 3, shakar 3, mol go'shti 4, murabbo 4.
  - Xarajat: $1.14 (OpenRouter hisobi $0.21 → $1.35). Oldingi taxmin ($0.7) past chiqdi.
  - Keyingi kechalar xarajati to'liq katalogda o'lchanmagan; 4 mahsulotli sinovdan ko'paytirilsa kechasiga ≈ $0.05–0.15.
- Scheduler: serverda `Scheduler started: reference "0 7 * * *", catalogue "0 2 * * *"` chiqdi. Vazifaning belgilangan soatda o'zi ishga tushishi kutib ko'rilmagan.
- lint toza, 157 unit test, 47 e2e test.

## Server (2026-11-15)

Contabo VPS (6 vCPU, 12 GB), Docker Compose. API: `https://173-212-228-139.sslip.io/api/v1` (Caddy, Let's Encrypt sertifikati; o'z domeni yo'q, `sslip.io` nomi ishlatilgan). 4000-port tashqaridan yopiq. `CATALOG_USE_AI=true`. `ufw`, `fail2ban`, kunlik zaxira nusxa (`/root/backups`, 7 kun) yoqilgan.

Bazaga shu kompyuterdan 7 557 e'lon va 550 NarxStat qatori ko'chirildi (`scripts/sync-to-server.sh`).

Shu serverdan manbalar: CBU, UZEX va Telegram ishlaydi; `narx.stat.uz` ulanmaydi; OLX 403 qaytaradi. Oqibati: serverda OLX e'lonlari va NarxStat narxlari o'zi yangilanmaydi (ko'chirish skripti bilan yangilanadi), foydalanuvchi katalogda yo'q mahsulot so'rasa jonli qidiruv faqat Telegram kanallardan topadi. Tafsilot: `DEPLOY.md`.

### Tezlik (serverda o'lchangan, O'zbekistondan, tarmoq kechikishi ~140 ms)

| So'rov | Oldin | Keyin |
|---|---|---|
| `POST /products` (yangi nom) | 3,7 s | 2,0 s |
| `POST /products` (oldin so'ralgan nom) | 3,7 s | 0,19 s |
| `GET /report` (birinchi marta) | 3,4 s | 2,2 s |
| `GET /report` (takror) | 3,4 s | 0,15 s |
| Qolgan endpointlar | 0,15–0,3 s | o'zgarmadi |
| Chat: xarajat kartasi / matn boshlanishi | 1,6–1,9 s / 3,4 s | o'zgarmadi |

Qilingan: mahsulot nomini normallashtirish natijasi Redis da 30 kun saqlanadi; hisobot maslahati tez model bilan yoziladi, 24 soat keshlanadi, parallel so'rovlar bitta AI chaqiruvini bo'lishadi; javoblar siqiladi (SSE dan tashqari).

Chat tezlashmadi: xarajat yozilgan har xabar ikki AI bosqichi (tool chaqiruvi, keyin matn), har biri 1–1,9 s. Model sozlamasi bilan qisqarmaydi (Sonnet da reasoning ni o'chirib bo'lmaydi, Haiku tezroq emas); qisqartirish uchun chat siklini qayta qurish kerak.

## Internetdan real vaqtda qidirish (2026-11-16)

- **Internet qidiruvi** (`collector/web-search.ts`): mahsulot OpenRouter web qidiruvi (Exa) orqali ikki ibora bilan (o'zbekcha va ruscha) qidiriladi, model sahifalardagi narxlarni o'qiydi. Havolasi qidiruv qaytargan saytlarga tegishli bo'lmagan e'lon tashlanadi. Natija 6 soat keshlanadi. Bir mahsulot taxminan 2 sent.
- **Qachon ishlaydi:** mahsulot yaratilganda fonda (natija hakamdan o'tib bazaga yoziladi), chatning birinchi javobida (`check_product_online` vositasi, `market_preview` hodisasi) va jonli bozor tahlilida. Tungi katalogda ishlamaydi.
- **E'lon maydonlari:** `brand`, `condition` (new/used), `details`. Eski 7 562 e'lon `npm run enrich` bilan to'ldirildi (serverda: 2 723 tasida marka, 3 535 tasida variant).
- **Bozor javobi:** `basis` (nechta e'londan, qaysi manbadan, nechta va nega chiqarilgan), `brands` (brend bo'yicha narx), `excluded` (hisobga olinmagan e'lonlar sababi bilan). Ishlatilgan mahsulotlar yangilaridan alohida.
- **Brend va model:** brend aytilgan mahsulot faqat shu brend e'lonlari bilan solishtiriladi; model raqami boshqa e'lonlar aralashmaydi (A55 ≠ A35).

Serverda sinalgan (`https://173-212-228-139.sslip.io`): Artel televizor (Texnomart, Prom.uz, Elso, OLX; 10 e'lon), Nike Air Force 1 (OLX, Wildberries, Glotr; 17), Artel muzlatgich (Texnomart, Mytech, OLX; 27), Nutella 350 g (3), bolalar velosipedi 16" (16), do'ppi (22). Chatning birinchi javobi 5–9 s, bozor tahlili 1–7 s (mahsulot yaratilgandan keyin qidiruv fonda tugagan bo'lsa bir zumda).

Ma'lum kamchiliklar: OLX xususiy e'lonlarida holat ko'pincha yozilmagan, shuning uchun yangi va ishlatilgan narxlar aralashishi mumkin; kam uchraydigan brendli oziq-ovqatda 3–5 e'lon topiladi; bir brendning turli modellari (Artel muzlatgichning hammasi) bitta o'rtachaga kiradi.

## Tekshirilmagan

0. **Avtomatik yig'ish.** Butun katalogning ikkinchi (bosqichma-bosqich) yurishi va uning xarajati o'lchanmagan; jadval vaqti kelganda o'zi ishga tushishi kuzatilmagan.

1. **Docker (qisman tekshirildi).** Serverda `docker compose up -d --build` ishladi: to'rtta konteyner yondi, migratsiyalar qo'llandi, `health` hammasiga `true` qaytardi. HTTPS profili (Caddy) ham ishladi. Bu kompyuterda Docker ga ruxsat yo'q (`permission denied` on docker.sock). `docker compose config` sintaksisni qabul qildi, lekin konteynerlar ishga tushirilmagan. Xususan `USER node` ostida `prisma migrate deploy` ishlashi tekshirilmagan.
2. **AI hakam bilan to'liq bozor yig'ish (`npm run collect`).** Bazadagi 567 e'lon AI siz saralangan. Bitta jonli yig'ishda AI hakamning bir to'plami bo'sh javob qaytardi va qoidalarga o'tildi; sababi aniqlanmagan (endi bunday holda keyingi model sinaladi, tugash sababi logga yoziladi).
3. **OpenRouter modellari orasida avtomatik o'tish real nosozlikda.** Band yoki limitdagi modeldan keyingisiga o'tish faqat unit testlarda (soxta 429) tekshirilgan; real sinovda birinchi model har doim javob berdi.

## Rejadan chetlanishlar

- **Telegram:** GramJS o'rniga ochiq veb-ko'rinish (`t.me/s/<kanal>?q=`). API kalit va telefon raqam kerak emas.
- **Saytlar:** faqat OLX. asaxiy.uz, uzum.uz, glotr.uz, prom.uz `robots.txt` da qidiruvni botlar uchun yopgan, shuning uchun adapter yozilmadi.
- **Agentlar:** narx ajratuvchi va moslik tekshiruvchi bitta "e'lon hakami"ga birlashtirildi (AI chaqiruvlari ikki barobar kam).
- **Bozor keshi:** Redis o'rniga `listings` jadvalining o'zi kesh vazifasini bajaradi (30 kun).
- **AI provayder:** egasining talabi bilan faqat OpenRouter; Gemini va Claude adapterlari olib tashlandi (git tarixida bor).
- **Qo'shimcha:** qoidaga asoslangan zaxira chat; `POST /costs/skip`; `GET /jobs/:id/stream`.
- **Bozor tahlili sharti (REST):** kamida bitta tasdiqlangan xarajat. Chat orqali esa barcha majburiy kategoriyalar yopilgan bo'lishi shart.
- **NestJS 11** (12 emas): 12-versiya faqat ESM, Jest bilan barqaror ishlamadi.
- **e2e testlar** Supertest o'rniga haqiqiy HTTP (`fetch`) orqali.

## Ma'lum cheklovlar

- AI siz e'lonlarni saralash qo'pol: nom bo'yicha kalit so'z. Masalan "futbolka" qidiruvida bolalar futbolkasi ham kiradi. AI kaliti bilan hakam agent buni filtrlaydi.
- OLX qidiruvi ba'zi so'zlarga (masalan "tort") aloqasiz e'lonlar qaytaradi; bunday mahsulotlar uchun Telegram kanallari asosiy manba. Qandolat bo'yicha kanal bitta (`bento_torty`), ko'paytirish kerak.
- AI siz bazadagi e'lonlar faqat nom deyarli bir xil bo'lganda topiladi ("futbolka" ↔ "Futbolka"). "Erkaklar futbolkasi" jonli qidiruvga ketadi. AI normalizator ikkalasini bitta kalitga keltiradi.
- Zaxira chat partiya xarajatini oylik hajmga bo'ladi (partiya hajmini so'ray olmaydi).
- Gemini bilan sinovda `gemini-3.5-flash-lite` soliq foizini bir marta saqlamay o'tkazib yubordi (prompt kuchaytirildi, keyingi sinovda saqladi). Kuchsizroq modelda bunday holat qaytalanishi mumkin.
- Narx bo'yicha filtr (tannarxdan 10 barobar) qo'pol himoya: qog'oz paket kabi arzon aloqasiz e'lonlarni ushlamaydi, buni AI hakam qilishi kerak.
- AI hakam ham adashadi: sinovda "tort" bo'yicha krem surtish apparati tasdiqlangan e'lonlar orasida qoldi. Bunday chetdagi narxlarni hisobotda IQR filtri olib tashlaydi.
- Birliklar aralash: "sement" bo'yicha e'lonlarda narx kilogramm (520), qop (32 000) va tonna (2 800 000) uchun yozilgan, statistika ularni bir birlikka keltirmaydi.
- UZEX kotirovkalarida o'lchov birligi e'lon qilinmaydi (odatda tonna); AI ga shunday deb aytiladi.
- NarxStat sahifasining ichki tuzilishi o'zgarsa parser `dataset not found` xatosini beradi va o'sha kuni eski narxlar qoladi.

## Egadan kutilayotgan

0. `CATALOG_USE_AI` ni yoqish-yoqmaslik qarori (yoqilsa katalog sifati yaxshi, balansdan oyiga taxminan $2–5).
1. OpenRouter balansini kuzatish (kalit limiti oyiga $10). Xohlasangiz `npm run collect` ni qayta ishga tushirish: bazadagi 567 e'lon AI bilan qayta saralanadi (balansdan sarflaydi).
2. Server (VPS) va domen; `DEPLOY.md` bo'yicha ko'tarish.
3. Demo uchun asosiy mahsulotlar ro'yxati (keyin `npm run collect -- "..."`).
4. Qo'shimcha Telegram kanallar (ayniqsa oziq-ovqat va qandolat) — `backend/data/sources.json`.

## Lokal muhit (shu kompyuter)

- PostgreSQL: foydalanuvchi klasteri, port 5433 (`~/.local/share/ixtibor-pg`), rol `smp`, bazalar `smp_dev` va `smp_test`. Parol `backend/.env` da.
- Redis: tizimniki, 6379; dev uchun 3-baza, testlar uchun 4-baza.
- Docker ishlatib bo'lmaydi.
