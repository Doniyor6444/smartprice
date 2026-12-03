# SmartPrice AI — UX/UI yo'riqnomasi

Bu hujjat interfeys **qanday ko'rinishi va o'zini qanday tutishi** haqida. Qaysi ekranlar kerakligi —
`FRONTEND_GUIDE.md` da, ma'lumot qayerdan olinishi — `FRONTEND_API.md` va `ADMIN_API.md` da.

Loyihada dizayn asosi allaqachon bor (`frontend/src/index.css` dagi tokenlar, yalpiz rang, robot belgisi).
Bu hujjat uni bekor qilmaydi: shu asosni yangi ekranlarga (solishtirish, regulyator, admin bozori) bir xil
qo'llash qoidalarini beradi.

## 1. G'oya

**"Aqlli hisobchi do'st."** Foydalanuvchi — do'kon, nonvoyxona, ustaxona egasi; u jadval va atamalardan
charchagan. Interfeys unga bitta savolga javob beradi: *"Qanchaga sotsam foyda qilaman?"*

Uch tamoyil:

1. **Avval javob, keyin tafsilot.** Har ekranning tepasida bitta katta raqam yoki xulosa turadi
   ("Tavsiya narx: 4 200 so'm"). Jadval va grafiklar pastda, xohlagan odam ochadi.
2. **Raqam — bosh qahramon.** Bezak kam, raqam katta va aniq. Rang faqat ma'no bildirganda ishlatiladi.
3. **Sokin, lekin jonli.** Oq/qora sokin fon, bitta yorqin yalpiz urg'u, yumshoq harakat. Neon, gradient
   to'lqinlar, shisha effekti (glassmorphism) va "AI sehri" uchqunlari yo'q.

Admin panel o'sha tilda gapiradi, lekin zichroq: bu ish stoli, vitrina emas.

## 2. Rang

Faqat semantik tokenlar ishlatiladi (`bg-surface`, `text-muted`, …). Komponent ichida xom `#hex` yozilmaydi.

| Token | Yorug' | Qorong'i | Qayerda |
|---|---|---|---|
| `bg` | `#f5f6f3` | `#0c0f0e` | sahifa foni |
| `surface` / `surface-2` / `surface-3` | `#ffffff` / `#eef0ec` / `#e4e7e2` | `#131816` / `#1a201d` / `#232a26` | kartochka, ichki blok, bosilgan holat |
| `line` / `line-strong` | `#e1e4df` / `#cdd2cb` | `#222926` / `#303834` | chegaralar |
| `ink` / `muted` / `subtle` | `#111814` / `#5d6862` / `#8b958f` | `#e9eeeb` / `#9aa6a0` / `#6d7873` | matn: asosiy, ikkinchi darajali, izoh |
| `brand` | `rgb(0 255 191)` | o'sha | asosiy tugma foni, urg'u |
| `brand-ink` | `#04241b` | o'sha | yalpiz ustidagi matn (oq matn o'qilmaydi) |
| `brand-text` | `rgb(0 128 96)` | `rgb(0 255 191)` | oq fondagi yalpiz matn va chiziqlar |
| `brand-soft` | yalpiz 16% | yalpiz 12% | tanlangan qator, yumshoq belgi foni |
| `danger` / `danger-soft` | `#c2372f` / `#fbe9e7` | `#ef6b61` / `#2e1715` | zarar, xato, ogohlantirish |
| `warn-ink` / `warn-bg` | `#7a5208` / `#fdf3dc` | `#e8c27a` / `#2a2112` | e'tibor talab qiladigan, lekin xato emas |

Qoidalar:

- **Yalpiz — bitta ekranda bitta asosiy harakat uchun.** Ikkita yalpiz tugma yonma-yon turmaydi.
- **Qizil faqat ikki narsani bildiradi:** zarar va ogohlantirish. Bezak uchun ishlatilmaydi.
- **Yashil = foyda** degan alohida rang yo'q: foyda `brand-text` bilan, zarar `danger` bilan.
- Ma'no hech qachon faqat rang bilan berilmaydi: yonida belgi (▲ ▼), so'z yoki ikonka bo'ladi.

### Grafik ranglari

| Qator | Rang | Ko'rinish |
|---|---|---|
| Sizning mahsulotingiz / monopolist | `brand-text` | qalin chiziq (2.5 px), nuqtalar bilan |
| Bozor medianasi | `muted` | oddiy chiziq (1.5 px) |
| Bozor oralig'i (min–max) | `muted` 12% | chiziq ortidagi soya |
| Rasmiy narx / tarif | `ink` | punktir (4 4) |
| Tannarx | `subtle` | nuqtali gorizontal chiziq |
| Ogohlantirish oyi | `danger` | to'ldirilgan nuqta + yozuv |
| Zarar hududi | `danger-soft` | grafik ostidagi fon |

Bir grafikda bir nechta sotuvchi yoki kategoriya bo'lsa (admin), shu tartibdagi palitra:
`#0a8f6c`, `#3b6fd4`, `#c98a12`, `#8a5cd1`, `#d4573b`, `#4b9bb0`. Oltitadan ko'p qator bitta grafikka
solinmaydi — qolganlari "boshqalar" kulrang chizig'iga yoki alohida grafikka o'tadi.

## 3. Shrift va raqam

- **Inter** — hamma matn. **Fredoka** — faqat logotip va robot yonidagi so'z; sarlavha va tugmalarda emas.
- Raqamlar doim `font-variant-numeric: tabular-nums` bilan — ustunlarda tekis turadi, o'zgarganda sakramaydi.

| Uslub | O'lcham / qalinlik | Qayerda |
|---|---|---|
| Bosh raqam | 40–48 px / 700, harf oralig'i −0.02em | tavsiya narx, asosiy ko'rsatkich |
| Sarlavha 1 | 24 px / 600 | sahifa nomi |
| Sarlavha 2 | 18 px / 600 | bo'lim, kartochka nomi |
| Matn | 15–16 px / 400, qator balandligi 1.5 | asosiy matn |
| Yorliq | 13 px / 500, `muted` | maydon nomi, jadval sarlavhasi |
| Izoh | 12 px / 400, `subtle` | manba, vaqt, tushuntirish |

Pul: `4 200 so'm` (minglik bo'shliq bilan, "so'm" kichikroq va `muted`). Katta summalar qisqaradi:
`1,7 mlrd so'm`, to'liq qiymat ustiga kelganda chiqadi. Foiz: bitta kasr xonasi, belgi bilan: `+4,8%`, `−3,2%`.

## 4. Joylashuv

- **Telefon birinchi.** 360 px da hamma narsa ishlaydi. Kontent kengligi: telefonda to'liq (16 px chet),
  kompyuterda 720 px (o'qish ekranlari) yoki 1120 px (grafikli ekranlar).
- Oraliqlar 4 ga karrali: 4, 8, 12, 16, 24, 32, 48. Kartochka ichi 16 (telefon) / 24 (kompyuter).
- Burchaklar: kartochka 16 px, tugma va maydon 12 px, belgi (chip) to'liq yumaloq.
- Soya faqat ko'tarilgan narsada (`shadow` — kartochka, `shadow-lg` — oyna). Chegara va soya birga ishlatilmaydi.
- Telefonda asosiy harakat tugmasi ekran pastiga yopishadi (bosh barmoq yetadigan joy), `safe-area` hisobga olinadi.
- Navigatsiya: telefonda pastki panel (4 ta bo'lim: Mahsulotlar, Bozor, Solishtirish, Profil),
  kompyuterda chap yon panel.

## 5. Komponentlar

**Tugma.** Uch daraja: asosiy (yalpiz fon, `brand-ink` matn), ikkinchi (chegara, `ink` matn), matnli.
Balandligi 44 px (telefonda bosish maydoni kamida 44×44). Yuklanayotganda eni o'zgarmaydi — matn o'rniga
aylanuvchi belgi.

**Ko'rsatkich kartochkasi.** Yorliq (13 px, `muted`) → raqam (28–32 px, 700) → o'zgarish belgisi (▲ +4,8%).
Bir qatorda telefonda 2 ta, kompyuterda 4 ta.

**Holat belgisi (chip).** Yumaloq, `surface-2` fon. Ma'noli bo'lsa: `brand-soft` (yaxshi),
`warn-bg` (e'tibor), `danger-soft` (muammo). Har doim ikonka yoki so'z bilan.

**Jadval.** Sarlavha yopishib turadi. Raqamlar o'ngga tekislanadi. Zebra yo'q — ingichka chiziq.
Telefonda jadval kartochkalar ro'yxatiga aylanadi (yon tomonga aylantirish — oxirgi chora).
Tavsiya qilingan qator `brand-soft` fon bilan ajratiladi, zarar qatori raqami `danger`.

**Slayder ("o'z narxim").** Katta tutqich (28 px), ustida joriy narx. Yo'lakda belgilar: zararsiz narx,
bozor medianasi, rasmiy narx. Zararsiz narxdan chap tomon qizg'ish. Yonidagi raqamlar surilganda
silliq o'zgaradi (150 ms), sakramaydi.

**Bo'sh holat.** Kichik chizma yoki ikonka, bitta jumla ("Hali xarajat kiritilmagan"), bitta tugma
("Suhbatni boshlash"). Hech qachon bo'sh oq joy.

**Xabar (toast).** Pastdan chiqadi, 4 soniya, bitta qator. Xato xabari yopilmaguncha turadi va
"qayta urinish" tugmasi bo'ladi.

## 6. Asosiy ekranlar: UX

**Suhbat.** Messenjerga o'xshash, tanish. Javob harfma-harf chiqadi. Model o'ylayotganda uch nuqta emas,
nima qilayotgani yoziladi ("Xarajatlarni hisoblayapman…"). Tezkor javob tugmalari kiritish maydoni ustida.
Tepada ingichka progress: "7 savoldan 4 tasi". AI topgan xarajat — tasdiqlash belgisi bor kartochka.

**Hisobot (natija).** Tepada qorong'i `hero` blok: tavsiya narx katta raqamda, ostida bir jumla izoh va
ikkita raqam (donasiga foyda, oyiga foyda). Pastda: narx senariylari kartochkalari, tannarx tarkibi.

**Solishtirish.** Yuqoridan pastga hikoya tartibida:

1. Tavsiya kartochkasi — narx, nimaga asoslangani (bozor / tannarx / davlat tarifi), izoh.
2. Oyma-oy grafik — bozor, rasmiy narx, ustidan tannarx va tavsiya chiziqlari. 4 / 6 / 12 oy tugmalari.
3. "O'z narxim" slayderi — raqamlar darhol yangilanadi.
4. Narxlar jadvali — zararsiz narxdan rasmiy narxgacha.
5. Foyda grafigi — nol chizig'i aniq, zarar tomoni qizg'ish.
6. Tannarx tarkibi — halqa diagramma (doira emas), markazida to'liq tannarx; yonida ro'yxat.
7. Monopolist uchun qonuniy tekshiruv bloki — faqat unga ko'rinadi.

Solishtiriladigan mahsulot nomi tepada chip sifatida turadi ("Tandir non · avtomatik"), bosilsa
katalogdan tanlash oynasi ochiladi.

**Bozor kuzatuvi.** Qidiruv tepada va doim ko'rinadi. Kategoriyalar — yon tomonga suriladigan chiplar.
Ro'yxatda har qatorda: nom, mediana narx, kichik chiziqcha (sparkline), o'zgarish foizi.

**Qonuniy signallar.** Sokin ohang: sariq (`warn`) blok, qizil emas — bu ayblov emas, eslatma. Har signal:
ikonka, bitta jumla, kichik chip bilan qaror bandi ("VM 722, 48-band"). Summa bo'lsa, "ehtimoliy" so'zi bilan.
Blok ostida doim: *"Bu dastlabki tekshiruv, rasmiy xulosa emas."*

## 7. Admin panel

- Chap yon panel (yig'iladi), tepada sahifa nomi va davr tanlagich (4 / 6 / 12 oy) — hamma grafik unga bo'ysunadi.
- Fon `bg`, kartochkalar `surface`; yalpiz kamroq — faqat tanlangan menyu va asosiy chiziq.
- Zichlik yuqoriroq: matn 14 px, jadval qatori 40 px, kartochka ichi 16–20 px.
- **Regulyator umumiy sahifasi:** 4–6 ko'rsatkich kartochkasi → oylar bo'yicha ogohlantirishlar ustunli grafigi →
  oxirgi ogohlantirishlar ro'yxati. Summalar qisqartirilgan (`2,6 mlrd`) va "ehtimoliy" yorlig'i bilan.
- **Monopolist sahifasi:** har mahsulot — alohida kartochka, ichida grafik. Ogohlantirish oyi qizil nuqta,
  ustiga kelganda sababi ("Bir oyda +24%, tannarx −1%").
- **Bozor (nomsiz):** kategoriya indeksi — chiziqli grafik, afsonada kategoriyani bosib yoqish/o'chirish.
  "Qimmatlaganlar" va "arzonlaganlar" — yonma-yon ikki ro'yxat, `eski → yangi` narx va foiz bilan.
  Hududlar — gorizontal ustunlar (xaritadan o'qish osonroq).
- Ekranda biror tadbirkor nomi chiqishi mumkin bo'lgan joy yo'q; bo'sh joyga "nomsiz" deb yozilmaydi ham —
  shunchaki raqam va diagramma.

## 8. Grafik qoidalari

- Kutubxona: Recharts yoki visx. Bitta umumiy `<Chart>` o'rami: o'qlar, panjara, maslahat oynasi hamma joyda bir xil.
- Panjara: faqat gorizontal, `line` rangida, juda nozik. Vertikal chiziqlar yo'q.
- Y o'qi noldan boshlanishi shart emas (narx grafiklarida farq ko'rinsin), lekin ustunli grafikda doim noldan.
- O'q yozuvlari 12 px `subtle`; pul qisqartirilgan (`4,2 ming`, `1,2 mln`).
- Maslahat oynasi (tooltip): oy nomi, har qator rangi bilan qiymati. Telefonda barmoq bilan surilganda ishlaydi.
- Ma'lumot yo'q oy (`null`) — chiziq uziladi, nolga tushmaydi.
- Afsona grafik ustida, bir qatorda. Rangdan tashqari chiziq turi ham farq qiladi (qalin / oddiy / punktir).
- Grafik ostida bir qator matnli xulosa ("4 oyda bozor narxi 4,6% oshdi") — ekran o'quvchi va shoshgan odam uchun.
- Birinchi ko'rinishda chiziq 400 ms da chiziladi; davr o'zgarganda silliq o'tadi.

## 9. Harakat

- Davomiylik: 150 ms (bosish, rang), 250 ms (ochilish, o'tish), 400 ms (grafik). Egri chiziq: `ease-out`.
- Sahifalar orasida: yengil paydo bo'lish + 8 px yuqoriga siljish. Katta siljish va aylanish yo'q.
- Raqam o'zgarsa — sanab chiqadi (count-up), 300 ms dan uzoq emas.
- Ro'yxat elementlari ketma-ket paydo bo'ladi (har biri 30 ms kechikish, ko'pi bilan 8 ta).
- `prefers-reduced-motion` yoqilgan bo'lsa — hamma harakat o'chadi, faqat rang o'zgarishi qoladi.
- Robot animatsiyasi faqat kirish ekranida va bo'sh holatlarda; ish ekranlarida chalg'itmaydi.

## 10. Holatlar

Har ekran va har blok to'rt holatda chizilgan bo'lishi shart:

| Holat | Qanday |
|---|---|
| Yuklanmoqda | Skeleton — yakuniy shaklni takrorlaydi (kartochka, grafik o'rni). Aylanuvchi belgi faqat tugma ichida |
| Bo'sh | Tushuntirish + keyingi qadam tugmasi |
| Xato | Backenddan kelgan `error.message` + "Qayta urinish". Butun sahifa emas, faqat shu blok |
| Qisman | Masalan, xarajat yo'q, lekin bozor bor: grafik ko'rinadi, jadval o'rnida "Avval xarajatlarni kiriting" |

Sekin javoblar (suhbat, bozor tahlili): 1 soniyadan keyin nima bo'layotgani yoziladi, 10 soniyadan keyin
"Biroz ko'proq vaqt ketmoqda" qo'shiladi. Foydalanuvchi hech qachon "qotib qoldimi?" deb o'ylamasin.

## 11. Matn ohangi

- Sodda va qisqa: "Tannarx" — ha, "tannarx kalkulyatsiyasi" — yo'q. Atama kerak bo'lsa, yonida (i) bilan izoh.
- "Siz" bilan, buyruq ohangisiz: "Xarajatlarni kiriting" o'rniga "Xarajatlaringizni qo'shamizmi?" ham bo'ladi.
- Xato xabari aybni foydalanuvchiga qo'ymaydi va nima qilishni aytadi.
- Tugmada fe'l: "Saqlash", "Solishtirish", "Tanlash". "OK", "Ha" emas.
- Uch tilda (o'zbek lotin, o'zbek kirill, rus) bir xil ma'no; ruscha matn uzunroq — tugma va chiplar cho'zilishga tayyor bo'lsin.

## 12. Kirish imkoniyati

- Kontrast WCAG AA: matn 4.5:1, yirik matn va grafik chiziqlari 3:1. Oq fonda yalpiz matn — faqat `brand-text`.
- Klaviatura bilan hamma narsa: ko'rinadigan fokus halqasi (`focus` rangi, 2 px, 2 px oraliq).
- Bosish maydoni kamida 44×44 px.
- Grafiklarda `aria-label` bilan xulosa; jadval ko'rinishiga o'tish imkoni.
- Shrift kattalashtirilganda (200%) joylashuv buzilmaydi.

## 13. Qilinmaydigan ishlar

- Binafsha-ko'k gradientlar, shisha effekti, neon soyalar, "AI" uchqunlari.
- Bir ekranda uchtadan ko'p urg'u rangi.
- Doira (pie) diagrammada 6 tadan ko'p bo'lak; 3D va soyali grafiklar.
- Markazlashtirilgan uzun matn; faqat katta harflar bilan yozilgan sarlavhalar.
- Faqat rang bilan berilgan ma'no; faqat ikonka bilan berilgan tugma (yorliqsiz).
- Butun ekranni to'sadigan yuklanish belgisi.
- Qonuniy signallarda qo'rqituvchi qizil va "qoidabuzarlik" so'zi.

## 14. Topshirishdan oldin tekshiruv

- [ ] 360 px, 768 px, 1280 px da ko'rildi
- [ ] Yorug' va qorong'i mavzuda ko'rildi
- [ ] Uch tilda ko'rildi (ruscha matn sig'adi)
- [ ] To'rt holat bor: yuklanmoqda, bo'sh, xato, qisman
- [ ] Faqat klaviatura bilan o'tib chiqildi
- [ ] Sekin tarmoqda (Slow 3G) sinaldi — skeleton ko'rinadi, sakrash yo'q
- [ ] Raqamlar `tabular-nums`, pul va foiz formati bir xil
- [ ] Xom rang (`#hex`) komponent ichida yo'q
