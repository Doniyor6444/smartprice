# SmartPrice AI — nima bo'ladi, ekranma-ekran

Bu hujjat mahsulotni ko'z oldiga keltirish uchun. Chizmalar taxminiy joylashuvni ko'rsatadi (dizayn emas, frontend hali chizilmagan). Ichidagi raqamlar, AI javoblari va do'kon nomlari haqiqiy: ishlab turgan backenddan olingan ("Futbolka" va "Uy sharoitida tort" misollari).

Bog'liq hujjatlar: `FRONTEND_GUIDE.md` (frontendni qanday qurish), `FRONTEND_API.md` (har bir endpointning to'liq input/outputi).

---

## 1. Bir qarashda

Foydalanuvchi — kichik tadbirkor. U mahsulotini yozadi, AI bilan qisqa suhbatda xarajatlarini aytadi va oxirida uchta narsani oladi: **1 dona tannarx**, **bozordagi real narxlar** va **tavsiya etilgan sotuv narxi**.

```
  ┌─────────┐   ┌──────────┐   ┌───────────────┐   ┌──────────────┐   ┌──────────┐
  │ Kirish  │──▶│ Mahsulot │──▶│ Suhbat +      │──▶│ Bozor        │──▶│ Natija   │
  │         │   │ nomi     │   │ xarajatlar    │   │ tahlili      │   │ (hisobot)│
  └─────────┘   └──────────┘   └───────────────┘   └──────────────┘   └──────────┘
   salomlashuv   "Futbolka"     AI bittadan savol   5-40 soniya        tannarx, bozor,
   va bitta                     beradi, xarajatlar  kutish ekrani      tavsiya narx,
   input                        o'ngda yig'iladi                       stsenariylar
```

Login yo'q. Sahifa ochilganda sessiya yaratiladi va brauzerda saqlanadi.

---

## 2. Kirish ekrani

```
┌──────────────────────────────────────────────────────────────────────┐
│  SmartPrice AI                                        [ uz ▾ ]       │
│                                                                      │
│                                                                      │
│        Assalomu alaykum! Men SmartPrice AI man.                      │
│        Qaysi mahsulot narxini hisoblaymiz?                           │
│                                                                      │
│        ┌──────────────────────────────────────────────┐ ┌────────┐   │
│        │ Masalan: Futbolka                            │ │ Boshla │   │
│        └──────────────────────────────────────────────┘ └────────┘   │
│                                                                      │
│        [ Uy sharoitida tort ]  [ Erkaklar futbolkasi ]  [ Somsa ]    │
│                                                                      │
└──────────────────────────────────────────────────────────────────────┘
```

- Salomlashuv matni va uchta tezkor tugma backenddan keladi.
- Til tanlash: o'zbek (lotin), o'zbek (kirill), rus. Butun interfeys matni va AI javoblari shu tilda bo'ladi.
- Foydalanuvchi nom yozadi yoki tugmani bosadi → suhbat ekrani ochiladi.

---

## 3. Suhbat ekrani (asosiy ish joyi)

Chapda suhbat, o'ngda yig'ilayotgan xarajatlar va tannarx.

```
┌───────────────────────────────────────────────┬──────────────────────────────┐
│  Futbolka                                     │  XARAJATLAR                  │
│  ───────────────────────────────────────────  │                              │
│                                               │  Tovarning xarid narxi       │
│  AI   Mahsulotingizni qanday o'lchovda        │  45 000 so'm / dona      ✎ ✕ │
│       sotasiz? Masalan: dona, kg, litr.       │                              │
│                                               │  Olib kelish va bojxona      │
│                                  dona    SIZ  │  600 000 so'm / 200 dona ✎ ✕ │
│                                               │                              │
│  AI   Oyiga taxminan nechta sotasiz?          │  Do'kon ijarasi              │
│       Faqat sonini yozing.                    │  2 000 000 so'm / oy     ✎ ✕ │
│                                               │                              │
│                                200 ta    SIZ  │  [ + Xarajat qo'shish ]      │
│                                               │  [ 📎 Fayl yuklash ]         │
│  AI   Bir dona tovarni yetkazib beruvchidan   │  ──────────────────────────  │
│       necha so'mga sotib olasiz?              │  1 DONA TANNARX              │
│                                               │  58 000 so'm                 │
│                               45 ming    SIZ  │                              │
│                                               │  Xomashyo   ███████████ 77.6%│
│  AI   Rahmat, yozib oldim: Tovarning xarid    │  Ijara      ███          17.2%│
│       narxi — 45 000 so'm. Bir partiya        │  Logistika  █             5.2%│
│       tovarni olib kelish, bojxona va         │                              │
│       rasmiylashtirish uchun jami necha       │  ⚠ O'z mehnatingiz narxi     │
│       so'm to'laysiz?                         │    kiritilmagan              │
│                                               │                              │
│  ┌─────────────────────────────────┐ ┌─────┐  │  ┌────────────────────────┐  │
│  │ Xabar yozing...                 │ │  ➤  │  │  │ Bozorni tahlil qilish  │  │
│  └─────────────────────────────────┘ └─────┘  │  └────────────────────────┘  │
└───────────────────────────────────────────────┴──────────────────────────────┘
```

Nima sodir bo'ladi:

- **AI bittadan savol beradi.** Avval o'lchov birligi, oylik hajm, keyin xarajatlar: xomashyo, qadoq, mehnat, logistika, ijara, kommunal, reklama, soliq.
- **Javob harfma-harf chiqadi** (yozayotgandek).
- **Xarajat aytilishi bilan o'ng panelda paydo bo'ladi** va tannarx qayta hisoblanadi. Foydalanuvchi "45 ming" desa, AI uni 45 000 so'm, 1 dona uchun, "xomashyo" toifasida saqlaydi.
- **Partiya xarajatlari** to'g'ri bo'linadi: 200 dona uchun 600 000 so'm → donasiga 3 000 so'm.
- **Oylik xarajatlar** hajmga bo'linadi: ijara 2 000 000 / 200 dona → donasiga 10 000 so'm.
- Qo'lda qo'shish, tahrirlash (✎) va o'chirish (✕) ham bor.

### Bir xabardan bir nechta ma'lumot

Haqiqiy sinovdan (mahsulot: "Uy sharoitida tort"):

```
SIZ   Oyiga 60 ta tort pishiraman, uyda, Toshkentda. Bitta tortga un, shakar,
      tuxum, qaymoq uchun 70 ming ketadi

AI    Rahmat! Ma'lumotlarni yozib oldim. Endi bitta tortni qadoqlash, ya'ni
      quti, paket va yorliq uchun taxminan necha so'm ketadi?

      → o'ng panelda:  Xomashyo va materiallar — 70 000 so'm / dona
      → mahsulot:      birlik "dona", oyiga 60 ta, Toshkent, ishlab chiqarish
```

### Mavzudan tashqari savol

```
SIZ   Quti 8 ming, gaz va svet oyiga 300 ming. Bugun ob-havo qanday?

AI    Quti va gaz bilan svet xarajatlarini yozib oldim. Ob-havo haqida ma'lumot
      bera olmayman, men faqat tortingiz narxini hisoblashda yordam beraman.
      Yordamchi yoki ishchilaringizga oyiga jami necha so'm ish haqi to'laysiz?

      → o'ng panelda:  Quti — 8 000 so'm / dona
                       Gaz va svet — 300 000 so'm / oy
```

### Rus tilida

```
ВЫ    Покупаю оптом по 45 тысяч за штуку, продаю 200 штук в месяц

AI    Спасибо! Я записала закупку: 45 000 сумов за штуку, 200 штук в месяц.
      Сколько сумов уходит на упаковку одной футболки перед выдачей
      покупателю: пакет, бирка, лента?
```

---

## 4. "Bilmayman" — AI taklif qiladi (checkbox kartasi)

Foydalanuvchi summani bilmasa, AI avval tushuntiradi:

```
SIZ   bilmayman

AI    Yuk tashish, bojxona to'lovlari, vositachi haqi va yuk tushirish
      xarajatlari xarid narxidan alohida bo'lgani uchun ko'pincha unutiladi.
      Aniq bilmasangiz, taxminiy summani yozing, keyin tuzatish mumkin.
```

Yoki taxminiy summalar bilan taklif kartasini chiqaradi:

```
  ┌──────────────────────────────────────────────────────────────┐
  │  Bu xarajatlar ham bo'lishi mumkin                           │
  │                                                              │
  │  ☑  Qadoq (paket, yorliq)          [   2 000 ] so'm / dona   │
  │     Ko'pincha unutiladi, lekin har sotuvda takrorlanadi      │
  │                                                              │
  │  ☑  Telefon va internet            [ 150 000 ] so'm / oy     │
  │                                                              │
  │  ☐  Reklama (Instagram, Telegram)  [ 500 000 ] so'm / oy     │
  │                                                              │
  │                                        [ Tasdiqlash ]        │
  └──────────────────────────────────────────────────────────────┘
```

- Belgilanganlari hisobga kiradi, belgilanmaganlari yo'qoladi.
- Summani shu yerda tuzatish mumkin.
- **Tasdiqlanmaguncha taklif tannarxga qo'shilmaydi.**

(Kartadagi nomlar va summalar namuna; haqiqiylari mahsulot va korxona turiga qarab AI tomonidan beriladi.)

---

## 5. Fayl yuklash

Xarajatlar jadvalda, chek rasmida yoki PDF da bo'lsa, yozib o'tirish shart emas.

```
  [ 📎 Fayl yuklash ]  →  xarajatlar.png

  ┌──────────────────────────────────────────┐
  │  Fayl o'qilmoqda...                      │
  │  ████████████████░░░░░░░░  65%           │
  └──────────────────────────────────────────┘

  ┌──────────────────────────────────────────────────────────────┐
  │  Fayldan 3 ta xarajat topildi                                │
  │                                                              │
  │  ☑  Ijara                        [ 1 500 000 ] so'm / oy     │
  │  ☑  Reklama                      [   400 000 ] so'm / oy     │
  │  ☑  Yetkazib berish              [   250 000 ] so'm / oy     │
  │                                                              │
  │                                        [ Tasdiqlash ]        │
  └──────────────────────────────────────────────────────────────┘
```

- Turlar: `xlsx`, `csv`, `pdf`, `jpg`, `png`, 10 MB gacha.
- Topilganlar xuddi AI takliflaridek checkbox bilan chiqadi.
- Haqiqiy sinovda yuqoridagi uchta qator yozilgan rasm va PDF dan uchalasi ham topildi.

---

## 6. Bozor tahlili — kutish ekrani

Majburiy savollar tugagach "Bozorni tahlil qilish" tugmasi ajralib ko'rinadi (yoki AI o'zi so'raydi va foydalanuvchi "ha" deydi).

```
┌──────────────────────────────────────────────────────────────────────┐
│                                                                      │
│              Bozor narxlari qidirilmoqda                             │
│                                                                      │
│              ██████████████████░░░░░░░░░░░░░░░░░░  45%               │
│                                                                      │
│              E'lonlardan narxlar ajratilmoqda                        │
│              Topildi: 61 ta e'lon                                    │
│                                                                      │
└──────────────────────────────────────────────────────────────────────┘
```

- Narxlar OLX va Telegram kanallaridan olinadi. Soxta narx yo'q: har birida manba va havola bor.
- Mahsulot bazada bo'lsa natija darhol chiqadi; bo'lmasa jonli qidiruv 5–40 soniya davom etadi.
- AI har bir e'lonni tekshiradi: shu mahsulotmi, narxi nechchi, ulgurjimi. Aloqasiz e'lonlar tashlab yuboriladi.

---

## 7. Natija ekrani (hisobot)

```
┌──────────────────────────────────────────────────────────────────────────────┐
│  Futbolka — natija                                                           │
│                                                                              │
│  ┌──────────────────┐  ┌──────────────────┐  ┌───────────────────────────┐   │
│  │ 1 DONA TANNARX   │  │ BOZOR (54 e'lon) │  │ TAVSIYA NARX              │   │
│  │                  │  │                  │  │                           │   │
│  │   58 000 so'm    │  │ eng past   5 000 │  │      87 500 so'm          │   │
│  │                  │  │ o'rtacha  90 000 │  │                           │   │
│  │ o'zgaruvchan     │  │ eng yuqori       │  │ marja 33.7%               │   │
│  │        48 000    │  │          332 800 │  │ donasiga foyda  29 500    │   │
│  │ doimiy 10 000    │  │                  │  │ oyiga foyda  5 900 000    │   │
│  └──────────────────┘  └──────────────────┘  └───────────────────────────┘   │
│                                                                              │
│  💬 Bozorda o'rtacha narx 90 000 so'm. 87 500 so'mdan sotsangiz, donasiga    │
│     29 500 so'm, oyiga 5 900 000 so'm foyda qoladi.                          │
│                                                                              │
│  TANNARX TARKIBI                                                             │
│  Xomashyo   ██████████████████████████████████████░░░░░░░░░░  77.6%  45 000  │
│  Ijara      ████████░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░  17.2%  10 000  │
│  Logistika  ██░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░   5.2%   3 000  │
│                                                                              │
└──────────────────────────────────────────────────────────────────────────────┘
```

### Stsenariylar

"Shu narxda sotsam nima bo'ladi?" — to'rtta tayyor variant:

```
┌───────────────────┬──────────┬────────┬──────────────┬─────────────┬──────────────┐
│ Stsenariy         │ Narx     │ Marja  │ Donasiga     │ Oyiga foyda │ Zararsizlik  │
│                   │          │        │ foyda        │             │ (oyiga dona) │
├───────────────────┼──────────┼────────┼──────────────┼─────────────┼──────────────┤
│ Arzon             │  64 500  │ 10.1%  │    6 500     │  1 300 000  │     122      │
│ ★ Tavsiya         │  87 500  │ 33.7%  │   29 500     │  5 900 000  │      51      │
│ Bozor o'rtachasi  │  90 000  │ 35.6%  │   32 000     │  6 400 000  │      48      │
│ Premium           │ 211 000  │ 72.5%  │  153 000     │ 30 600 000  │      13      │
└───────────────────┴──────────┴────────┴──────────────┴─────────────┴──────────────┘
```

"Zararsizlik" — doimiy xarajatlarni qoplash uchun oyiga nechta sotish kerak.

### Narx slayderi

```
  O'z narxingizni sinab ko'ring

  58 000 ├──────────────●──────────────────────────────────────┤ 332 800
                     95 000 so'm

  marja 38.9%   ·   donasiga 37 000   ·   oyiga 7 400 000   ·   zararsizlik 43 dona
  Bozorda: o'rtachadan yuqori  ·  raqobatchilarning 46% i sizdan qimmat  ·  30-o'rin
```

Slayder surilganda raqamlar darhol yangilanadi (AI chaqirilmaydi, ~30 ms).

### Do'konlar jadvali

Narx bo'yicha tartiblangan real e'lonlar. "Siz" qatori tavsiya narx bilan qayerda turishingizni ko'rsatadi.

```
┌─────┬────────────────────────┬──────────────────────────────┬──────────┬──────────────┐
│  #  │ Do'kon                 │ E'lon                        │ Narx     │ Manba        │
├─────┼────────────────────────┼──────────────────────────────┼──────────┼──────────────┤
│  1  │ Optim 1chi qo'l        │ 2-3 yosh futbolka            │   5 000  │ Telegram  ↗  │
│  2  │ Optim 1chi qo'l        │ Futbolka sho'rtik            │  10 000  │ Telegram  ↗  │
│  3  │ Зилола                 │ Футболка из 100% хб          │  17 500  │ OLX       ↗  │
│ ... │                        │                              │          │              │
│ 25  │ Fix Price Uzbekistan   │ #Fix_Price_ХИТ               │  80 000  │ Telegram  ↗  │
│ 26  │ DIVA TEXTILE           │ Жилетка, футболка, флисовая… │  85 000  │ OLX       ↗  │
│▶27  │ SIZ                    │                              │  87 500  │              │
│ 28  │ Diva Textile           │ Жилетка, футболка от произв… │  90 000  │ OLX       ↗  │
│ 29  │ Юлдуз                  │ Футболка. Турция размер Л    │  90 000  │ OLX       ↗  │
│ ... │                        │                              │          │              │
│ 55  │ OPTOM MODNO DRESS      │ #MRM                         │ 332 800  │ Telegram  ↗  │
└─────┴────────────────────────┴──────────────────────────────┴──────────┴──────────────┘
```

Eslatma: bu raqobatchilarning **sotuv narxi**. Ularning tannarxini bilib bo'lmaydi.

---

## 8. Maxsus holatlar

### Bozor topilmadi

"Uy sharoitida tort" bilan haqiqiy sinovda faqat 1 ta mos e'lon topildi (kamida 3 ta kerak):

```
┌──────────────────────────────────────────────────────────────────────────────┐
│  ⚠ Bu mahsulot bo'yicha yetarli bozor narxi topilmadi                        │
│                                                                              │
│  1 DONA TANNARX   83 000 so'm         TAVSIYA NARX   117 000 so'm            │
│                                       marja 25.1% · oyiga 1 759 200 so'm     │
│                                                                              │
│  Stsenariylar:  Arzon 103 000  ·  ★ Tavsiya 117 000  ·  Premium ...          │
│                                                                              │
│  (do'konlar jadvali va "bozorda o'rningiz" ko'rsatilmaydi)                   │
└──────────────────────────────────────────────────────────────────────────────┘
```

Narx faqat tannarx asosida tavsiya qilinadi. Hisobot baribir chiqadi.

### Tannarx bozordan yuqori

```
  ⚠ Tannarxingiz bozordagi o'rtacha narxdan yuqori

  Bozor o'rtachasi   90 000    marja −12%    donasiga −10 800   ← qizil, "zarar"
```

Bozor narxidagi stsenariylar zarar deb belgilanadi. (Bu chizmadagi raqamlar namuna, real sinovdan emas.)

### Ogohlantirishlar (tannarx ostida)

```
  ⚠ O'z mehnatingiz narxi kiritilmagan
  ⚠ Logistika (yetkazib berish) xarajati kiritilmagan
  ⚠ Oylik hajm kiritilmagan, doimiy xarajatlar donaga bo'linmadi
```

### AI ishlamay qolsa

Foydalanuvchi deyarli sezmaydi: suhbat qoidaga asoslangan yo'riqchi bilan davom etadi (savollar ro'yxat bo'yicha, summalar matndan o'qiladi). Faqat PDF va rasm o'qish ishlamaydi.

---

## 9. Ichkarida nima ishlaydi (qisqacha)

```
  Brauzer (frontend)
        │  HTTP + SSE
        ▼
  Backend API (NestJS)  ──▶  PostgreSQL  (mahsulot, xarajatlar, e'lonlar)
        │               ──▶  Redis       (fon vazifalari, limitlar)
        │
        ├──▶ OpenRouter ──▶ AI modellar (Claude, Gemini, GPT — ro'yxat .env da)
        │      suhbat, e'lonlarni saralash, fayl o'qish, yakuniy xulosa
        │
        └──▶ OLX, Telegram kanallari (real e'lonlar)
```

- **Hisob-kitobni kod qiladi, AI emas.** AI faqat suhbatni olib boradi va matnni tushunadi; tannarx, marja va tavsiya narx formulalar bilan hisoblanadi, shuning uchun raqamlar har doim bir xil va tekshiriladigan.
- **AI faqat OpenRouter orqali.** Bitta model band bo'lsa keyingisi javob beradi.
- Javob vaqti (o'lchangan): suhbatda 3–5 soniya, slayderda ~30 ms, jonli bozor qidiruvida 5–40 soniya.
