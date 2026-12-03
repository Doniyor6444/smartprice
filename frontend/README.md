# SmartPrice AI — frontend

Bu papkada React JS da yoziladigan frontend turadi. Hozircha bo'sh: loyiha hali yaratilmagan.

Boshlashdan oldin o'qing (hammasi repo ildizida):

| Hujjat | Nima uchun |
|---|---|
| `../FRONTEND_GUIDE.md` | Ekranlar, marshrutlar, holat modeli, tayyor API mijozi |
| `../FRONTEND_API.md` | Har endpointning input/output shartnomasi |
| `../docs/VISUAL_GUIDE.md` | Ekranlar chizmasi va real misollar |
| `../fixtures/` | Backendsiz ishlash uchun namuna javoblar |

## Backend manzili

Backendni o'zingizda ishga tushirish shart emas, tayyor server bor:

```
VITE_API_URL=https://173-212-228-139.sslip.io/api/v1
```

Shu qatorni `frontend/.env.local` ga yozing (bu fayl gitga kirmaydi). Jonli sinash (Swagger): `https://173-212-228-139.sslip.io/docs`. Server har qanday manzildan so'rov qabul qiladi (CORS ochiq), `localhost` dan ham, HTTPS ga qo'yilgan saytdan (Vercel, Netlify) ham ishlaydi.

## Git bilan ishlash

Birinchi marta (repo private, avval egasi sizni Collaborators ga qo'shadi va siz taklifni qabul qilasiz):

```bash
git clone https://github.com/Doniyor6444/smartpriceai.git
cd smartpriceai/frontend
```

Har kuni ish boshlashdan oldin oxirgi kodni oling:

```bash
git checkout main
git pull
```

O'z ishingizni alohida branch da qiling va faqat `frontend/` ichidagi fayllarni o'zgartiring:

```bash
git checkout -b frontend/chat-ekrani      # branch nomi: frontend/<nima qilyapsiz>
# ... kod yozasiz ...
git add frontend
git commit -m "Chat ekrani"
git push -u origin frontend/chat-ekrani
```

Keyin GitHub da Pull request oching (`main` ga). `main` ga to'g'ridan-to'g'ri push qilmang: backend ham shu yerda turadi.

`.env.local`, kalit va parollarni commit qilmang.

---

## Ishga tushirish

```bash
npm install
cp .env.example .env.local   # VITE_API_URL va VITE_API_MODE
npm run dev                  # http://localhost:5173
npm run build                # tsc + vite build → dist/
```

`VITE_API_MODE`: `auto` (standart — `/health` javob bersa jonli backend, bo'lmasa demo), `live` yoki `mock`.
Demo rejim (`src/api/mock/`) `../fixtures/` dagi real API yozuvlarini ishlatadi va headerda **DEMO** belgisi bilan ko'rsatiladi. U narx yoki bozor ma'lumotini o'ylab topmaydi.

**Dizayn:** standart mavzu oq (qorong'i mavzu Sozlamalarda). Sahifa foni yumshoq sadaf oq (`--bg`), kartalar, maydonlar va yon panel toza oq va yumshoq soya bilan ko'tarilgan (`shadow-card`). Header yo'q: kompyuterda logotip yon panelda, telefonda yuqori chapdagi bitta dumaloq tugma menyuni ochadi. Rang ma'no bildiradi: yalpiz rang (`--brand`) = bosiladigan asosiy tugma va "sizning narxingiz"; to'q blok = tannarx; sariq = ogohlantirish; qizil = zarar. Yorug' fonda yalpiz matn o'qilmaydi, matn uchun `--brand-text` ishlatiladi.

**Shrift:** Onest (lotin va kirill), `@fontsource-variable/onest` orqali loyihaning o'zidan yuklanadi, tashqi serverga so'rov ketmaydi.

**Tezlik:** animatsiya kutubxonasi yo'q, harakatlar CSS da (`src/index.css` dagi `animate-in`, `animate-sheet` va boshqalar) va faqat foydalanuvchi harakatiga javoban. Ilova `/health` javobini kutmasdan darhol chiziladi. Logotiplar kichraytirilgan (`public/logo.webp`, `public/logo-text.webp`); asl nusxalar `logo.png` va `logo-text.png`.

**Chat harakati:** AI javobi qanday bo'lak-bo'lak kelmasin, ekranga bir tekis chiqadi (`src/hooks/useRevealedText.ts`): ko'rinadigan uzunlik kelgan matn ortidan yuguradi, orqada qolgan sari tezlashadi. Javob kelguncha kutish belgisi AI nima qilayotganini aytadi (`activity` hodisasi: "Internetdan narxlarni qidiryapman", "Yozib olyapman"). Xabarlarning React kaliti o'zgarmaydi (`UiMessage.key`), aks holda javob tugaganda pufak qayta chizilib "sakrardi". Suhbat oynasi o'sayotgan matn ortidan o'zi aylanadi (`src/hooks/useAutoScroll.ts`); foydalanuvchi yuqoriga aylantirsa to'xtaydi.

**Mavzu almashishi:** View Transitions API orqali: yangi mavzu bosilgan tugmadan doira bo'lib yoyiladi, sahifaning hamma qismi bir vaqtda o'zgaradi (`src/contexts/ThemeContext.tsx`). Bu API yo'q brauzerlarda va "kamroq harakat" sozlamasi yoqilganda ranglar qisqa so'nish bilan almashadi. Yon panel pastida tezkor tugma (oy/quyosh), to'liq tanlov Sozlamalarda.

**Telefon:** bosiladigan elementlar kamida 40–44 px, kiritish maydonlari 16 px (iPhone sahifani kattalashtirmasligi uchun), pastki oynani tutqichidan pastga tortib yopish mumkin.

## Tuzilma

| Papka | Ichida |
|---|---|
| `src/api/` | Turlar, HTTP mijoz (sessiya, SSE chat, 401 da qayta urinish), demo transport, `watchJob` |
| `src/contexts/` | `useTheme`, `useLanguage` (o'zbekcha matnlar), `usePreferences`, `useChatHistory`, `useToast`, `useLayout` |
| `src/hooks/` | `useProductChat` (suhbat + xarajatlar holati), `useAutoScroll`, `useClipboard`, `useMediaQuery` |
| `src/i18n/` | `uz.ts` — interfeysning barcha matnlari (interfeys faqat o'zbekcha) |
| `src/components/` | `layout/` (Header, Sidebar, AppShell, Logo), `chat/`, `costs/`, `report/`, `settings/`, `ui/` |
| `src/pages/` | `/`, `/p/:id`, `/p/:id/market`, `/p/:id/report` |

Stack: React 19, TypeScript, Vite, Tailwind CSS v4, Lucide, React Router.
