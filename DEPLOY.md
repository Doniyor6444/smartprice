# Serverga qo'yish

Backend to'rtta qismdan iborat: `api` (HTTP), `worker` (bozor yig'ish va fayl o'qish), PostgreSQL, Redis. Pastda ikki yo'l bor; birinchisi tavsiya etiladi.

> **Tekshirilmagan:** ishlab chiqish kompyuterida Docker ga ruxsat bo'lmagani uchun `docker compose up` biror marta ham ishga tushirilmagan. Fayl sintaksisi `docker compose config` bilan tekshirilgan, xolos. Birinchi marta ko'targanda loglarni kuzating.

## Server talablari

Ubuntu 22.04+ VPS, 2 vCPU, 2 GB RAM, 20 GB disk. Tashqariga 80 va 443 portlar ochiq. HTTPS uchun serverning IP manziliga qaragan domen (masalan `api.smartprice.uz`).

## 1-yo'l: Docker Compose

```bash
# 1. Docker o'rnatish (bir marta)
curl -fsSL https://get.docker.com | sh

# 2. Kodni olish
git clone <repo-manzili> smartprice && cd smartprice

# 3. Sozlamalar
cp .env.example .env                      # POSTGRES_PASSWORD va DOMAIN ni yozing
cp backend/.env.example backend/.env      # AI kalitlari, CORS_ORIGIN

# 4. Ko'tarish (HTTPS bilan)
docker compose --profile https up -d --build

# 5. Tekshirish
curl https://<DOMAIN>/api/v1/health       # {"status":"ok","database":true,"redis":true,"ai":true}
```

Domen hali yo'q bo'lsa: `.env` da `API_BIND=0.0.0.0` qilib, `--profile https` siz ko'taring. API `http://<server-ip>:4000` da ochiladi. Bu faqat sinov uchun: HTTPS siz brauzer HTTPS saytdan (frontend) so'rov yuborishga ruxsat bermaydi.

### `backend/.env` da serverda o'zgartiriladiganlar

| O'zgaruvchi | Qiymat |
|---|---|
| `CORS_ORIGIN` | Frontend manzili, masalan `https://smartprice.uz` (`*` qoldirmang) |
| `ANTHROPIC_API_KEY` / `GEMINI_API_KEY` | Kamida bittasi. Bepul Gemini tarifi demo uchun yetmaydi (pastga qarang) |
| `USD_RATE` | Joriy kurs |

`DATABASE_URL`, `REDIS_URL`, `PORT`, `TRUST_PROXY`, `RUN_WORKER_IN_API` ni compose fayli o'zi beradi; `.env` dagi qiymatlari Docker ichida e'tiborga olinmaydi.

### Kundalik buyruqlar

```bash
docker compose logs -f api worker          # loglar
docker compose ps                          # holat
git pull && docker compose --profile https up -d --build   # yangi versiya (migratsiyalar o'zi qo'llanadi)
docker compose exec worker node dist/scripts/collect.js           # demo mahsulotlar narxini yig'ish
docker compose exec worker node dist/scripts/collect.js "tort"    # bitta mahsulot
docker compose exec db pg_dump -U smp smp > backup.sql            # zaxira nusxa
```

Narxlar eskirmasligi uchun yig'ishni har kecha ishga tushiring (`crontab -e`):

```
0 3 * * * cd /root/smartprice && docker compose exec -T worker node dist/scripts/collect.js >> collect.log 2>&1
```

## 2-yo'l: Docker siz (systemd)

Node.js 22+, PostgreSQL 14+, Redis 6+ o'rnatilgan bo'lsin.

```bash
sudo -u postgres psql -c "CREATE ROLE smp LOGIN PASSWORD '<parol>'" -c "CREATE DATABASE smp OWNER smp"
sudo -u postgres psql -d smp -c "CREATE EXTENSION IF NOT EXISTS pg_trgm"

cd backend && cp .env.example .env    # DATABASE_URL, kalitlar, CORS_ORIGIN, TRUST_PROXY=true
npm ci && npm run build && npm run migrate
```

`/etc/systemd/system/smp-api.service` (worker uchun xuddi shunday, `ExecStart=/usr/bin/node dist/worker.js`):

```ini
[Unit]
Description=SmartPrice API
After=network.target postgresql.service redis-server.service

[Service]
WorkingDirectory=/opt/smartprice/backend
ExecStart=/usr/bin/node dist/main.js
Environment=NODE_ENV=production
Restart=always
User=smp

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl enable --now smp-api smp-worker
```

Oldiga Caddy yoki nginx qo'ying. nginx da SSE (chat oqimi) uchun shart: `proxy_buffering off; proxy_read_timeout 300s;`.

## AI kalitlari haqida (2026-11-15 da o'lchangan)

Bepul Gemini kaliti bilan sinab ko'rildi:

- Har bir model uchun kuniga **20 ta** so'rov va daqiqasiga 5 ta. Bitta suhbat 10-20 so'rov sarflaydi, bozor tahlili yana 2-5 ta.
- `gemini-3.8-flash` ko'pincha 503 ("high demand") qaytardi yoki 10+ soniya jim turdi.
- `gemini-3.5-flash-lite` barqaror va tez (1-3 s) ishladi.

Shuning uchun adapter modellar ro'yxatini ketma-ket sinaydi (`GEMINI_MODEL_MAIN`, vergul bilan), band yoki limiti tugagan modelni chetlab o'tadi, hech biri javob bermasa suhbat qoidaga asoslangan yo'riqchi bilan davom etadi. Demo kuni uchun: Google AI Studio da to'lovni yoqing yoki `ANTHROPIC_API_KEY` qo'ying. `npm run loadtest` ni AI kaliti bilan ishga tushirmang, u kunlik limitni bir zumda tugatadi.

## Xavfsizlik

- `.env` fayllari gitga kirmaydi; serverda `chmod 600`.
- PostgreSQL va Redis tashqariga ochilmagan (faqat Docker ichki tarmog'i).
- Cheklovlar: bitta sessiyaga daqiqada 240 so'rov, bitta IP dan soatiga 120 ta yangi sessiya (`SESSIONS_PER_IP_PER_HOUR`). Ikkinchisi AI kreditini skript bilan tugatishdan himoya qiladi.
- Login yo'q: sessiya identifikatorini bilgan odam o'sha sessiya ma'lumotini ko'radi. Identifikator tasodifiy, lekin haqiqiy mijozlar bilan ishlashdan oldin login qo'shish kerak.
