# 2-bosqich: lokal model (Ollama) va mahsulot turiga qarab savollar — dizayn

Sana: 2026-12-03. Holat: egasining tasdig'ini kutmoqda.

## Maqsad va sabab

Egasining talabi: AI lokal ishlasin (`qwen3:8b`, Ollama, egasining noutbukida, Tailscale orqali) va chat mahsulot turiga qarab savol berib tannarxni aniqlasin. Hozir AI faqat OpenRouter orqali, chat esa kuchli modelning o'zi savol tanlashiga va 9 ta vositani to'g'ri chaqirishiga tayanadi. 8 milliard parametrli model bunday erkin rejimda ishonchsiz: savolni takrorlaydi, raqamni saqlamay "saqladim" deydi.

## Maqsadlar

- AI so'rovlari avval lokal modelga boradi; u javob bermasa tizim to'xtab qolmaydi.
- Har mahsulot turi uchun o'z savollari: non uchun un, xamirturush, gaz; sement uchun klinker, elektr, qop; kiyim uchun gazlama, ip, yorliq.
- Kichik modelda ham tannarx har doim to'liq va to'g'ri yig'iladi.
- Frontend uchun chat shartnomasi (SSE hodisalari) o'zgarmaydi.
- Yangi mahsulot turi qo'shish = bitta JSON yozuv, kod o'zgarmaydi.

## Maqsad emas

- Lokal model uchun internet qidiruvi (7-bosqich). Ungacha qidiruvli so'rovlar zaxira provayderga o'tadi yoki o'tkazib yuboriladi.
- Rasm va PDF o'qish lokal modelda (`qwen3:8b` rasm ko'rmaydi): zaxira provayderga o'tadi.
- Xarajatlarni 54-son qaror moddalari bo'yicha guruhlash (4-bosqich).
- Mock data (3-bosqich).

## Bo'lmasligi kerak

- Noutbuk o'chiq bo'lganda har so'rov 30–60 soniya kutib qolmasligi kerak.
- Model raqam o'ylab topmasligi kerak: tannarxga faqat foydalanuvchi aytgan yoki tasdiqlagan summa kiradi (hozirgi qoida saqlanadi).
- OpenRouter kaliti bo'lmasa ham tizim ishlashi kerak (lokal model + qoidalar).

## Ko'rib chiqilgan yo'llar

| | Yo'l | Xulosa |
|---|---|---|
| **A (tanlandi)** | Alohida `OllamaProvider` + savollarni backend shablon bo'yicha boshqaradi; model faqat mahsulot turini aniqlaydi va javobdan faktlarni ajratadi | Kichik modelda barqaror, mahsulotga mos, kengayuvchan |
| B | Hozirgi erkin chatni Ollama'ga ulash | 8b model demoda adashadi |
| C | OpenRouter kodini Ollama'ning OpenAI-mos manziliga qaratish | Qwen'ning "o'ylash" rejimini boshqarib bo'lmaydi, javob bir necha baravar sekin |

## Dizayn

### 1. Provayderlar zanjiri

```
AiService → [ OllamaProvider, OpenRouterProvider ]   (tartib: AI_PROVIDERS=ollama,openrouter)
```

- `OllamaProvider` mavjud `AiProvider` interfeysini bajaradi (`chat`, `extract`), Ollama'ning o'z API si (`/api/chat`) orqali: o'ylash rejimi o'chiq (`think: false`), `extract` da JSON sxema `format` maydonida, javob Zod bilan tekshiriladi, noto'g'ri JSON bo'lsa bir marta qayta so'raladi.
- Mavjud `withFallback` zanjiri ishlatiladi: provayder xato bersa keyingisi sinaladi.
- **Tez voz kechish:** Ollama ulanmasa yoki vaqt chegarasidan o'tsa, u 60 soniya "sovutiladi" va so'rovlar to'g'ridan-to'g'ri keyingi provayderga boradi. Ulanish uchun alohida qisqa chegara (3 s), javob uchun `OLLAMA_TIMEOUT_MS` (standart 60 s).
- Lokal model bajara olmaydigan so'rov (internet qidiruvi, rasm, PDF) darhol keyingi provayderga o'tadi.
- `GET /health` har provayder holatini ko'rsatadi: `ai: { available, providers: [{ name, ok }] }`. (Hozirgi `ai: true|false` maydoni `aiAvailable` nomi bilan saqlanadi; frontend hujjati yangilanadi.)
- Sozlamalar: `AI_PROVIDERS` (standart `openrouter` — hozirgi xatti-harakat), `OLLAMA_BASE_URL`, `OLLAMA_MODEL=qwen3:8b`, `OLLAMA_TIMEOUT_MS=60000`, `OLLAMA_KEEP_ALIVE=30m` (model xotiradan tushib qolmasligi uchun).

### 2. Mahsulot turi shablonlari

`data/cost-templates.json`: taxminan 25 tur, O'zbekiston bozorida eng ko'p uchraydigan faoliyatlar va monopolistlar sohalari:

non va qandolat · tez ovqat · oziq-ovqat savdosi · go'sht va sut mahsulotlari · kiyim tikish · kiyim savdosi · poyabzal · to'qimachilik · elektronika savdosi · maishiy texnika ta'miri · qurilish materiallari ishlab chiqarish (sement, g'isht) · qurilish materiallari savdosi · mebel · kosmetika · go'zallik xizmatlari · dehqonchilik · chorvachilik · avtoehtiyot qismlar · avtoxizmat · yuk tashish · elektr energiyasi · gaz ta'minoti · suv ta'minoti · yoqilg'i · umumiy (hech biriga tushmasa).

Har tur:

```json
{
  "id": "bakery",
  "name": { "uz": "Non va qandolat", "uz-Cyrl": "…", "ru": "…" },
  "businessType": "production",
  "match": { "catalogCategories": ["food"], "keywords": ["non", "tort", "somsa", "лепешка", "торт"] },
  "components": [
    {
      "key": "flour", "category": "material", "type": "variable", "per": "unit", "required": true,
      "name": { "uz": "Un", … },
      "question": { "uz": "Bir dona mahsulotga qancha un ketadi va 1 kg un necha so'mdan olasiz?", … },
      "hint": { "uz": "Masalan: 250 g, 1 kg = 7 500 so'm", … },
      "referenceQuery": "bug'doy uni"
    }
  ]
}
```

Qoidalar (yuklashda tekshiriladi, buzilsa server ishga tushmaydi): har matn uch tilda; har turda logistika komponenti bor; `key` lar takrorlanmaydi; kategoriya va tur mavjud ro'yxatlardan. Shablondagi savollardan keyin korxona turi bo'yicha umumiy checklist (ijara, soliq, reklama…) davom etadi, takrorlanadigan kategoriyalar bir marta so'raladi.

### 3. Boshqariladigan suhbat

`CHAT_MODE=guided | free`. Standart: birinchi provayder Ollama bo'lsa `guided`, aks holda `free` (hozirgi erkin chat o'zgarmaydi).

Bir xabarning yo'li (guided):

1. **Tur aniqlash** (mahsulot yaratilganda, bir marta): avval kalit so'z va katalog toifasi bo'yicha qoidalar; aniq chiqmasa model shablonlar ro'yxatidan bittasini tanlaydi (`extract`, javob faqat ro'yxatdagi `id`). Natija `products.cost_template` da saqlanadi. Foydalanuvchi noto'g'ri desa `PATCH /products/:id { costTemplate }` bilan o'zgartiradi.
2. **Javobni o'qish:** avval qoidalar (summa, "yo'q", "bilmayman" — mavjud `guided-fallback` mantiqi). Qoidalar tushunmasa yoki javobda hisob-kitob bo'lsa ("250 gramm, kilosi 7500") model javobdan faktlarni ajratadi: `{ amount, per, batchSize, notApplicable, unknown, unit, monthlyVolume, percent }`. Model hisoblamaydi: miqdor va narxni ajratadi, ko'paytirishni kod qiladi.
3. **"Bilmayman":** `referenceQuery` bo'lsa rasmiy narx (`ReferenceService`) asosida taklif chiqadi (`suggestions` hodisasi, foydalanuvchi belgilab tasdiqlaydi).
4. **Keyingi savol:** kod shablondan tanlaydi va matnini o'zi yuboradi (tez, bir xil). Modeldan matn yozdirilmaydi: noutbukdagi 8b modelda har qo'shimcha chaqiruv bir necha soniya.
5. Mavzudan tashqari savol: qisqa rad va joriy savol takrorlanadi.

Chat hodisalari o'zgarmaydi (`token`, `cost_added`, `suggestions`, `product_updated`, `stage`, `market_started`, `done`). Qo'shiladi: `GET /products/:id/questions` → `{ template, answered, total, current }` (progress chizig'i uchun), `GET /cost-templates` (turlar ro'yxati, tanlash uchun).

### 4. Kengayuvchanlik

- Yangi AI xizmati = `AiProvider` ni bajaradigan sinf + `AI_PROVIDERS` ga nom.
- Yangi mahsulot turi = `cost-templates.json` ga yozuv.
- Suhbat rejimi `ConversationStrategy` interfeysi ortida (`free`, `guided`); `ChatService` faqat tanlaydi.

### 5. Sinov

- `OllamaProvider`: testda ko'tariladigan lokal HTTP server Ollama formatidagi javoblarni qaytaradi (oqim, tool chaqiruvi, sxemali JSON, noto'g'ri JSON, 500, osilib qolish). Sovutish va zanjir bo'yicha o'tish tekshiriladi.
- Shablonlar: fayl qoidalari; har tur uchun tur aniqlash misollari (uz, kirill, rus).
- e2e (soxta AI bilan): uch tur bo'yicha to'liq suhbat (non, sement, kiyim savdosi) → barcha majburiy xarajatlar yozilgan, tannarx to'g'ri; "bilmayman" → taklif; "yo'q" → o'tkazib yuborish; erkin rejim testlari o'zgarmagan holda o'tadi.
- Haqiqiy `qwen3:8b`: Tailscale ulangach uch tilda bittadan to'liq suhbat, javob vaqtlari o'lchanadi. Ulanmasa bu band "tekshirilmagan" deb yoziladi.

## Reja (qadamlar)

1. Sozlamalar va `OllamaProvider.extract` (soxta Ollama serverda testlar).
2. `OllamaProvider.chat` (oqim, tool chaqiruvlari) — erkin rejim ham lokal modelda ishlay olishi uchun.
3. Provayderlar zanjiri, sovutish, bajara olmaydigan so'rovlarni o'tkazish, `/health`.
4. Shablonlar fayli (25 tur, uch tilda) va yuklovchi, tur aniqlash.
5. Boshqariladigan suhbat strategiyasi, `products.cost_template`, yangi ikki endpoint.
6. Hujjatlar (`FRONTEND_API.md`, `ARCHITECTURE.md`, `.env.example`, `PROGRESS.md`), haqiqiy model bilan sinov (ulanish bo'lsa).

## Egasidan kerak

- Tailscale: bu kompyuter va noutbuk bitta tarmoqda bo'lishi kerak (hozir alohida: bu kompyuter o'z tarmog'ida yolg'iz, `100.94.184.4` ko'rinmaydi).
- Noutbukda `OLLAMA_HOST=0.0.0.0` va `qwen3:8b` yuklangan bo'lishi.
- Production serverda ham Tailscale (chiqarish paytida).
