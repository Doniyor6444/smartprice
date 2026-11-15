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
