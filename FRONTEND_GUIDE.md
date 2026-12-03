# SmartPrice AI — frontend uchun funksiyalar tavsifi

Yangilangan: 2026-12-03. Bu hujjat **nima qilish kerakligini** aytadi: ekranlar, funksiyalar, holatlar. So'rov va javoblarning aniq shakli `FRONTEND_API.md` da, admin qismi `ADMIN_API.md` da. Kod namunalari bu yerda ataylab yo'q: qanday yozishni frontend jamoasi tanlaydi.

API manzili: `https://173-212-228-139.sslip.io/api/v1`. Jonli hujjat (Swagger): `/api/v1/docs`.

## 1. Mahsulot nima qiladi

Tadbirkor mahsulot nomini yozadi. Tizim suhbat orqali uning tannarxini aniqlaydi, raqobatchilar va rasmiy narxlar bilan solishtiradi va qonuniy, foydali sotuv narxini tavsiya qiladi. Admin va nazoratchi (regulator) bozorni kuzatadi. Yo'nalish: "AI for market monitoring".

Uch xil foydalanuvchi:

| Kim | Qayerda | Qanday kiradi |
|---|---|---|
| Tadbirkor (yakka yoki yuridik shaxs) | asosiy ilova `/` | faqat Google orqali |
| Admin | `/admin` (o'sha domen, alohida dizayn) | email va parol |
| Nazoratchi | `/admin` ichida alohida bo'lim | admin hisobi bilan (6-bosqichda aniqlashadi) |

## 2. Texnik va dizayn talablari

Zamonaviy usulda yozilsin:

- **Stack:** React 19 + TypeScript (strict), Vite yoki Next.js (App Router), Tailwind CSS v4. Komponentlar: shadcn/ui yoki Radix asosida. Server holati: TanStack Query. Formalar: React Hook Form + Zod. Grafiklar: Recharts yoki visx. Ikonlar: Lucide.
- **Mobile first:** asosiy foydalanuvchi telefonda. 360 px kenglikda hamma narsa ishlashi shart, keyin planshet va kompyuter.
- **Uch til:** o'zbek (lotin), o'zbek (kirill), rus. Til har so'rovda `Accept-Language` bilan yuboriladi; backend matnlari (savollar, xatolar) shu tilda keladi. Interfeys matnlari i18n fayllarida.
- **Yorug' va qorong'i mavzu,** tizim sozlamasiga ergashadi.
- **Tezlik hissi:** har yuklanish uchun skeleton, bo'sh holat uchun tushuntirish va keyingi qadam tugmasi, xato uchun qayta urinish. Hech qachon bo'sh oq ekran yoki cheksiz aylanuvchi belgi qolmasin.
- **Optimistik yangilanish:** xarajatni tahrirlash, belgilash, o'chirish darhol ko'rinadi, xato bo'lsa orqaga qaytadi.
- **Oqim (streaming):** chat javobi harfma-harf chiqadi (SSE). Bozor tahlili jarayoni bosqichma-bosqich ko'rsatiladi.
- **Kirish imkoniyati (a11y):** klaviatura bilan to'liq boshqarish, ko'rinadigan fokus, WCAG AA kontrast, `prefers-reduced-motion` hurmat qilinadi, grafiklarda rangdan tashqari belgi yoki yozuv ham bo'ladi.
- **Raqamlar:** pul `1 875 so'm` ko'rinishida (minglik bo'shliq bilan), foiz bir xonali kasrgacha. Sanalar foydalanuvchi tilida.
- **Xatolar:** backend har xatoda `error.code` va tayyor `error.message` beradi. Xabarni ko'rsating, kod bo'yicha harakat qiling (masalan, `401` → tokenni yangilash, `403 ONBOARDING_REQUIRED` → ro'yxatdan o'tish ekrani).

## 3. Tadbirkor ilovasi: ekranlar va funksiyalar

### 3.1. Kirish

- Bitta tugma: "Google orqali kirish". Boshqa usul yo'q, anonim ishlash yo'q.
- Kirgandan keyin backend o'zining ikki tokenini beradi (qisqa muddatli va yangilovchi). Qisqa token muddati tugaganda foydalanuvchi sezmasdan yangilanadi; yangilab bo'lmasa kirish ekraniga qaytadi.
- Bloklangan foydalanuvchiga tushunarli xabar ko'rsatiladi.
- Chiqish tugmasi profil menyusida.

### 3.2. Ro'yxatdan o'tish (bir marta)

- Birinchi kirishda hisob turi so'raladi: **yakka tadbirkor** yoki **yuridik shaxs**.
- Yuridik shaxs korxona nomi va 9 xonali STIR kiritadi. STIR formati darhol tekshiriladi.
- STIR ustun mavqedagi korxonalar reyestrida bo'lsa, hisob "tekshiruvda" holatiga o'tadi. Foydalanuvchi ishlashda davom etadi, lekin profilida holat ko'rinadi: tekshiruvda / tasdiqlangan monopolist / rad etilgan.
- Bu qadam tugamaguncha boshqa ekranlar ochilmaydi.

### 3.2a. Tanishuv suhbati (birinchi kirishda)

- `user.introRequired === true` bo'lsa, ro'yxatdan o'tishdan keyin bosh sahifa emas, **to'liq ekranli suhbat** ochiladi (API: `FRONTEND_API.md` 1a-bo'lim).
- Yordamchi salomlashadi va bitta qisqa savol beradi. Har javobdan keyin keyingi qisqa savol keladi; odatda 2–5 ta.
- Savol ostida **tayyor javob tugmalari** (`quickReplies`) bo'lsa, ularni chip qilib ko'rsating — bosish yozishdan tez.
- Ekranning tepasida yoki yonida kichik "Siz haqingizda" bloki: bilib olingan narsalar chip bo'lib qo'shilib boradi (nonvoyxona · tandir non · o'zi tayyorlaydi · oyiga 12 000 ta). Bu "AI meni tushundi" hissini beradi.
- Yakuniy qadamda "Internetdan narx qidirilmoqda…" holati (35 soniyagacha), keyin xulosa, bozor narxi va birinchi xarajat savoli keladi. Shu joyda ekran **almashmasdan** mahsulot suhbatiga o'tadi (3.5): keyingi xabarlar `POST /products/:id/chat` ga yuboriladi.
- "Qaytadan boshlash" — kichik havola (`POST /me/intro/restart`).
- "O'tkazib yuborish" tugmasi ham bo'lsin: bosilsa odatdagi "Yangi mahsulot" formasi (3.4) ochiladi.
- Tanishuv bir marta bo'ladi. Keyingi mahsulotlar "Yangi mahsulot" orqali qo'shiladi.

### 3.3. Bosh sahifa: mahsulotlarim

- Foydalanuvchining mahsulotlari ro'yxati (`GET /products`, yangilari tepada): nomi, bosqichi (xarajatlar yig'ilmoqda / bozor tahliliga tayyor / tahlil qilinmoqda / tayyor), tannarx va tavsiya etilgan narx (bor bo'lsa).
- "Yangi mahsulot" tugmasi. Bo'sh holatda bitta katta taklif va misollar (backend `GET /auth/me` da misol nomlarni beradi).

### 3.4. Yangi mahsulot

- Majburiy maydon faqat **nom** ("Tandir non", "Sement M400", "Erkaklar ko'ylagi").
- Ixtiyoriy: faoliyat turi (ishlab chiqarish / savdo / xizmat / pudrat), o'lchov birligi, oylik hajm, hudud.
- Yaratish 1–7 soniya olishi mumkin (AI mahsulotni tahlil qiladi). Shu vaqtda "Mahsulot o'rganilmoqda" holati ko'rsatiladi.
- Natijada backend **mahsulot turini** (24 turdan biri, masalan "Non va qandolat") va **birinchi savolni** qaytaradi. Tur noto'g'ri bo'lsa, foydalanuvchi ro'yxatdan boshqasini tanlay oladi.

### 3.5. Suhbat: tannarxni aniqlash (asosiy ekran)

Ikki qismli ekran: chapda (telefonda tepada) suhbat, o'ngda (telefonda pastki varaqda) jonli xarajatlar jadvali va tannarx.

Suhbat:

- Savolni tizim beradi, mahsulotga qarab: non uchun un, masalliqlar, gaz; sement uchun xomashyo, energiya, qop.
- Foydalanuvchi erkin yozadi. Tizim tushunadigan javoblar: `45 ming`, `1,2 mln`, `250 gramm, kilosi 7500` (o'zi hisoblaydi), `yo'q` (bunday xarajat yo'q), `bilmayman` (maslahat va bor bo'lsa rasmiy narx beradi).
- Javob oqim bilan chiqadi. Oqim ichida hodisalar keladi: yangi xarajat yozildi, mahsulot ma'lumoti yangilandi, bosqich o'zgardi, tavsiyalar chiqdi, bozor tahlili boshlandi. Har hodisa interfeysda darhol aks etadi (masalan, yozilgan xarajat jadvalga animatsiya bilan qo'shiladi).
- Tez javob tugmalari: "Yo'q", "Bilmayman", va summa uchun raqamli klaviatura (telefonda).
- **Progress chizig'i:** nechta majburiy savoldan nechtasi yopilgani va hozirgi savol nomi.
- Tizim taklif qilgan xarajatlar belgilash katakchalari bilan chiqadi; foydalanuvchi keraklisini belgilaydi, summani tuzatadi va tasdiqlaydi.
- Fayl yuklash (chek, hisob-faktura rasmi yoki PDF): tizim undan xarajatlarni o'qib, taklif sifatida ko'rsatadi.
- Suhbat tarixi saqlanadi; sahifa qayta ochilganda davom etadi.

Xarajatlar jadvali:

- Har qator: nom, kategoriya, summa, hisoblash usuli (bir birlikka / partiyaga / oyiga), manba (foydalanuvchi / AI / fayl).
- Qo'lda qo'shish, tahrirlash, o'chirish. "Bunday xarajatim yo'q" deb kategoriyani yopish.
- Pastda jonli hisob: bir birlik tannarxi, o'zgaruvchan va doimiy qism, zararsizlik nuqtasi. Har o'zgarishda qayta hisoblanadi.
- Soliq, komissiya va brak foizlari alohida sozlanadi.
- Nima yetishmayotgani ko'rsatiladi (qaysi majburiy kategoriyalar hali yopilmagan).

### 3.6. Bozor tahlili

- Barcha majburiy savollar yopilgach "Bozorni tahlil qilish" tugmasi faollashadi (yoki suhbatda "ha" deyiladi).
- Tahlil fon ishi: bosqichlari jonli ko'rsatiladi (manbalar qidirilmoqda → e'lonlar o'qilmoqda → hisoblanmoqda). Bir necha soniyadan bir daqiqagacha.
- Natija:
  - **Raqobatchilar narxlari grafigi:** taqsimot (eng past, median, eng yuqori) va foydalanuvchi tannarxi hamda tavsiya narxi shu grafikda belgilangan.
  - **Takliflar jadvali:** do'kon, narx, manba, havola; saralash va filtr (yangi / ishlatilgan).
  - **Davlat (rasmiy) narxi:** diagramma va jadval — statistika qo'mitasi va tovar-xomashyo birjasi ko'rsatkichlari, sana va manba bilan.
- Ma'lumot kam bo'lsa, bu ochiq aytiladi ("3 ta taklif topildi, xulosa taxminiy").

### 3.7. Yakuniy tavsiya (hisobot)

- Tavsiya etilgan narx va qisqa izoh (oddiy tilda, bir-ikki gap).
- **Marja, foyda va zarar grafiklari:** narx o'zgarsa bir birlikdan va oyiga qancha foyda qolishi; zararsizlik nuqtasi; to'rt stsenariy (arzon / tavsiya etilgan / bozor darajasida / premium), har biri uchun foyda va bozordagi o'rni.
- Narx slayderi: foydalanuvchi narxni suradi, foyda va bozordagi o'rni darhol yangilanadi.
- **Qonuniylik belgisi** (4-bosqichda qo'shiladi): narx Vazirlar Mahkamasining 722-son va 54-son qarorlari talablariga mosligi, monopolist uchun rentabellik chegarasi, buzilish bo'lsa aniq sababi.
- Hisobotni chop etish yoki PDF sifatida saqlash (brauzerning o'zida, chop etish uchun alohida ko'rinish bilan).

### 3.8. Bozor kuzatuvi

- Keng tarqalgan 499 ta mahsulot va xizmat katalogi: kategoriyalar (25 ta), qidiruv (uch tilda), "davlat tarifi bor" va "statistik o'rtacha narxi bor" filtrlari (bir vaqtda bittasi). Tarifli mahsulotlarda bozor narxi ko'rsatilmaydi, faqat tarif.
- Ro'yxatda har mahsulot uchun: oxirgi oydagi median narx, eng past va eng yuqori narx, rasmiy narx (bo'lsa), bir oydagi o'zgarish foizi (strelka bilan).
- Mahsulot sahifasi: oyma-oy grafik (standart oxirgi 4 oy; 6 va 12 oyga almashtirish mumkin) — median chiziq, eng past–eng yuqori oraliq, rasmiy narx punktir chiziq.
- Hech bir sotuvchining nomi ko'rsatilmaydi; API ham bermaydi.
- Tadbirkor o'z mahsulotini shu ma'lumot bilan solishtiradi — 3.8a bo'lim.

### 3.8a. Solishtirish (mahsulot sahifasidagi alohida bo'lim; API: `FRONTEND_API.md` "Solishtirish")

- **Nima bilan solishtirilmoqda:** kuzatuvdagi mahsulot nomi va "avtomatik topildi" / "siz tanladingiz" belgisi; "o'zgartirish" tugmasi katalogdan boshqasini tanlashga, "avtomatikka qaytarish" esa tanlovni bekor qilishga xizmat qiladi. Topilmasa — katalogdan tanlash taklifi.
- **Oyma-oy grafik** (4, 6, 12 oy): bozor medianasi chiziq, eng past–eng yuqori oraliq soya, rasmiy narx punktir, ustidan gorizontal chiziqlar — sizning tannarxingiz va tavsiya narx.
- **Tannarx tarkibi:** doiraviy diagramma (moddiy xarajatlar, mehnat haqi, amortizatsiya, sotish, ma'muriy, moliyaviy va h.k.) va raqamlar: ishlab chiqarish tannarxi, davr xarajatlari, to'liq tannarx. Tannarxga kirmaydigan xarajatlar (jarima, penya) alohida ro'yxatda, izoh bilan.
- **Narxlar jadvali:** zararsiz narx, arzon, tavsiya, bozor o'rtachasi, premium, rasmiy narx — har biri uchun marja, donasiga va oyiga foyda, bozordan va rasmiy narxdan farqi (foizda). Zarar qatorlari qizil, tavsiya qatori ajratilgan.
- **Foyda grafigi:** narx o'sgani sari oylik foyda; zarar qismi qizil, foyda qismi yashil, tavsiya narx nuqtasi belgilangan.
- **Slayder "o'z narxim":** narxni surganda marja, foyda, bozordan farq darhol yangilanadi (debounce bilan).
- **Tavsiya kartochkasi:** narx, nimaga asoslangani (bozor / tannarx / davlat tarifi) va tayyor izoh.
- **Monopolist uchun qonuniy tekshiruv bloki** (faqat `legal.applies: true` bo'lsa ko'rsatiladi): rentabellik foizi va signallar ro'yxati — narxni deklaratsiya qilish, tarifdan baland narx (asossiz daromad va ehtimoliy jarima summasi bilan), tannarxga kirmaydigan xarajatlar. Har signal yonida qaror bandi. Pastida izoh: "Bu dastlabki tekshiruv, rasmiy xulosa emas".

### 3.9. Profil

- Ism, email, hisob turi, korxona nomi va STIR, monopolist holati.
- Til va mavzu tanlash. Chiqish.

## 4. Admin panel (`/admin`)

Alohida kirish ekrani (email va parol) va alohida, ma'lumotga boy dizayn: yon menyu, jadvallar, filtrlar, grafiklar. Kompyuter ekrani asosiy, lekin planshetda ham ishlasin.

Hozir tayyor funksiyalar:

- **Foydalanuvchilar:** ro'yxat, qidiruv, hisob turi va holati bo'yicha filtr, bloklash va blokdan chiqarish (admin adminni bloklay olmaydi).
- **Korxonalar:** yuridik shaxslar ro'yxati; "tekshiruvda" turganlar alohida navbatda.
- **Monopolist qarori:** tasdiqlash yoki rad etish, izoh bilan; qarorni keyin o'zgartirish mumkin.
- **Ustun mavqedagi korxonalar reyestri:** ko'rish.

**Regulyator bo'limi (API tayyor, `ADMIN_API.md` 5-bo'lim):**

- **Umumiy sahifa:** to'rtta ko'rsatkich (monopolistlar soni, kuzatuvdagi mahsulotlar, ogohlantirishlar, shundan keskin o'sishlar) va oylar bo'yicha ogohlantirishlar ustunli diagrammasi.
- **Monopolistlar ro'yxati:** nomi, STIR, bozori, hududi, mahsulotlar soni, ogohlantirishlar soni, davrdagi o'rtacha narx o'zgarishi. Ogohlantirishi borlar tepada.
- **Monopolist sahifasi:** har mahsulot uchun **oyma-oy narx grafigi** — monopolist narxi, rasmiy narx va nomsiz bozor medianasi bir grafikda. Standart ko'rinish **oxirgi 4 oy**, 6 va 12 oyga almashtiriladi. Yonida "Grafik / Jadval" almashtirgichi: jadvalda qaysi oyda qancha bo'lgani aniq raqamlarda.
- **Mahsulot bo'yicha solishtirish:** shu mahsulotni sotadigan barcha monopolistlar bir grafikda, boshqa sotuvchilar faqat nomsiz narx oralig'i sifatida.
- **Ogohlantirishlar:** bir oyda 15% va undan ko'p o'sish, rasmiy narxdan 5% dan ko'p yuqori narx. Grafikda shu oy nuqtasi ajratiladi, sababi yozuv bilan ko'rsatiladi. Bu signal, hukm emas — matnda ham shunday yozilsin.
- Tadbirkorlar bu bo'limda hech qachon nomi bilan ko'rinmaydi.
- Dizayn: zamonaviy boshqaruv paneli uslubi — toza kartochkalar, yumshoq soyalar, bir xil rang tizimi (asosiy rang monopolist chizig'i, kulrang bozor, qizil faqat ogohlantirish uchun), grafiklarda silliq paydo bo'lish animatsiyasi (`prefers-reduced-motion` da o'chadi), ustiga borganda tooltip, telefon va planshetda ham o'qiladigan o'lcham.

**Regulyator: VM 722 hisoblari (API tayyor, `ADMIN_API.md` 5-bo'lim oxiri):**

- Umumiy sahifada yana ikki ko'rsatkich: jami ehtimoliy asossiz daromad va jami ehtimoliy jarima (so'mda, qisqartirib: "2,6 mlrd").
- Ogohlantirish kartochkasida: keskin o'sishda — "tannarx shu oyda X% o'zgargan, o'sishni xarajat tushuntirmaydi / tushuntiradi"; tarifdan baland narxda — asossiz daromad va ehtimoliy jarima summasi.
- Monopolist va mahsulot grafiklarida narx ostida rentabellik chizig'i (foizda, alohida o'q).
- Hamma joyda "ehtimoliy" so'zi: bu signal, qonuniy xulosa emas.

**Bozor: oddiy tadbirkorlar, nomsiz (API tayyor, `ADMIN_API.md` 6-bo'lim):**

- Ko'rsatkichlar: nomsiz sotuvchilar soni, yetarli ma'lumotli mahsulotlar soni, platformadagi haqiqiy foydalanuvchilar va ularning mahsulotlari soni.
- **Kategoriyalar bo'yicha narx indeksi:** chiziqli grafik (birinchi oy = 100), 4/6/12 oy; yonida davrdagi o'zgarish foizi bo'yicha saralangan jadval.
- **Eng ko'p qimmatlagan va arzonlagan mahsulotlar:** ikki ro'yxat, "oldin → hozir" narx va foiz bilan; bosilganda mahsulotning nomsiz oyma-oy grafigi (`/monitoring/products/:id`).
- **Hududlar bo'yicha sotuvchilar soni:** ustunli grafik.
- **Platforma ma'lumoti:** tadbirkorlar kiritgan o'rtacha tannarx va bozor medianasi yonma-yon (ustunli juftlik). Kamida 3 sotuvchi kiritgan mahsulotlargina ko'rinadi.
- Bu bo'limda hech qayerda nom, STIR yoki alohida sotuvchi narxi yo'q — API ham bermaydi.

## 5. Har ekranda bo'lishi shart bo'lgan holatlar

| Holat | Nima ko'rsatiladi |
|---|---|
| Yuklanmoqda | skeleton (kontent shaklida) |
| Bo'sh | nima uchun bo'sh va nima qilish kerakligi, bitta asosiy tugma |
| Xato | backend xabari va "Qayta urinish" |
| Internet yo'q | ogohlantirish chizig'i; yozilgan xabar yo'qolmaydi |
| AI ishlamayapti | suhbat baribir davom etadi (backend qoidalar bilan javob beradi); foydalanuvchiga xalaqit berilmaydi |
| Sessiya tugadi | kirish ekrani, kirgach o'sha sahifaga qaytadi |
| Juda ko'p so'rov (`429`) | "Biroz kuting" va qachon qayta urinish mumkinligi |

## 6. Ishni boshlash tartibi

1. Kirish, tokenlarni yangilash, ro'yxatdan o'tish (`FRONTEND_API.md` 1-bo'lim).
2. Mahsulot yaratish va suhbat ekrani (2–5-bo'limlar). Bu mahsulotning yuragi, eng ko'p e'tibor shu yerga.
3. Bozor tahlili va hisobot (6–7-bo'limlar).
4. Admin panel (`ADMIN_API.md`).

Google tugmasi uchun Client ID hali berilmagan. Ungacha test serverida maxsus kirish yo'li bor (`POST /auth/dev-login`, kalitni backend jamoasidan oling); u faqat ishlab chiqish uchun, tayyor ilovada ishlatilmaydi.
