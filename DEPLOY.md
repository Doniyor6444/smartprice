# Serverga qo'yish

Backend to'rtta qismdan iborat: `api` (HTTP), `worker` (bozor yig'ish, fayl o'qish va jadval bo'yicha avtomatik yig'ish), PostgreSQL, Redis. Pastda ikki yo'l bor; birinchisi tavsiya etiladi.

> **Tekshirilmagan:** ishlab chiqish kompyuterida Docker ga ruxsat bo'lmagani uchun `docker compose up` biror marta ham ishga tushirilmagan. Fayl sintaksisi `docker compose config` bilan tekshirilgan, xolos. Birinchi marta ko'targanda loglarni kuzating.

## Server talablari

Ubuntu 22.04+ VPS, 2 vCPU, 2 GB RAM, 20 GB disk. Tashqariga 80 va 443 portlar ochiq. HTTPS uchun serverning IP manziliga qaragan domen (masalan `api.smartprice.uz`).

Yig'iladigan ma'lumot kichik: bir yillik e'lonlar va rasmiy narxlar bir necha GB dan oshmaydi, protsessor yuki ham past (yig'ish tarmoqni kutadi). Kattaroq server tezlik bermaydi.

**Server qayerda turishi muhim.** Manbalarning bir qismi chet eldagi data-markaz IP manzilini qabul qilmaydi. 2026-11-15 da Contabo (Germaniya) serveridan sinalgan natija:

| Manba | Natija |
|---|---|
| cbu.uz, uzex.uz, t.me | Ishlaydi |
| narx.stat.uz | Ulanish yo'q (60 soniyada javob bermadi) |
| OLX | HTTP 403 |

Ya'ni chet eldagi serverda faqat Telegram kanallar, valyuta kursi va birja kotirovkalari o'zi yangilanadi. OLX e'lonlari va NarxStat narxlari uchun yo O'zbekistondagi provayderdan server kerak, yo ular O'zbekistondagi kompyuterda yig'ilib bazaga ko'chiriladi (`pg_dump --data-only -t listings`). Serverni olgach birinchi ish:

```bash
docker compose exec api npm run refresh                    # rates, narxstat, uzex: son chiqishi kerak, "failed" emas
docker compose exec api npm run refresh -- catalog tort    # jurnalda "OLX failed" bo'lmasligi kerak
```

## 1-yo'l: Docker Compose

```bash
# 1. Docker o'rnatish (bir marta)
curl -fsSL https://get.docker.com | sh

# 2. Kodni olish
git clone <repo-manzili> smartprice && cd smartprice

# 3. Sozlamalar
cp .env.example .env                      # POSTGRES_PASSWORD va DOMAIN ni yozing
cp backend/.env.example backend/.env      # OPENROUTER_API_KEY, CORS_ORIGIN

# 4. Ko'tarish (HTTPS bilan)
docker compose --profile https up -d --build

# 5. Tekshirish
curl https://<DOMAIN>/api/v1/health       # {"status":"ok","database":true,"redis":true,"ai":true}
```

`.env` ga `COMPOSE_PROFILES=https` yozib qo'ysangiz, keyingi safar oddiy `docker compose up -d` ham Caddy ni birga ko'taradi.

**Domen hali yo'q bo'lsa**, sertifikatni IP manzil bilan ham olish mumkin: `sslip.io` xizmati `173-212-228-139.sslip.io` ko'rinishidagi nomni o'sha IP ga yo'naltiradi. `.env` da `DOMAIN=<ip-chiziqcha-bilan>.sslip.io` yozing; Caddy Let's Encrypt sertifikatini o'zi oladi. O'z domeningiz paydo bo'lganda faqat `DOMAIN` ni almashtirasiz.

HTTPS umuman kerak bo'lmasa (faqat sinov): `.env` da `API_BIND=0.0.0.0`, `--profile https` siz. API `http://<server-ip>:4000` da ochiladi, lekin HTTPS saytdagi frontend unga so'rov yubora olmaydi.

### `backend/.env` da serverda o'zgartiriladiganlar

| O'zgaruvchi | Qiymat |
|---|---|
| `CORS_ORIGIN` | Frontend manzili, masalan `https://smartprice.uz` (`*` qoldirmang) |
| `OPENROUTER_API_KEY` | OpenRouter kaliti (`sk-or-v1-...`), balansda mablag' bo'lishi kerak (pastga qarang) |
| `CATALOG_USE_AI` | `true` qilinsa katalog e'lonlarini AI tekshiradi (aniqroq; har kecha balansdan sarflaydi) |
| `MONITORING_SEED_MOCK` | Demo server uchun `true`: bozor kuzatuvi jadvallari joriy oygacha mock ma'lumot bilan to'ldirib turiladi. Haqiqiy narxlar yig'iladigan serverda `false` (standart) — yoqilsa jadvallarni almashtiradi |

`DATABASE_URL`, `REDIS_URL`, `PORT`, `TRUST_PROXY`, `RUN_WORKER_IN_API` ni compose fayli o'zi beradi; `.env` dagi qiymatlari Docker ichida e'tiborga olinmaydi.

### Lokal model uchun internet qidiruvi

`docker compose` o'zi `searxng` xizmatini ko'taradi va backendga `WEB_SEARCH_URL=http://searxng:8080` beradi:
`AI_PROVIDERS` da `ollama` birinchi tursa, narx qidiruvi lokal model bilan, OpenRouter xarajatisiz ishlaydi.
Xizmat tashqariga ochilmaydi. Sozlamasi `docker/searxng/settings.yml`; maxfiy kaliti `.env` dagi `SEARXNG_SECRET`
(berilmasa standart qiymat; xizmat tashqariga ochiq emas). Tekshirish: `docker compose exec api node -e "fetch('http://searxng:8080/search?q=shakar&format=json').then(r=>r.json()).then(d=>console.log(d.results.length))"`.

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

## AI kaliti haqida

Barcha AI so'rovlari OpenRouter orqali ketadi (`OPENROUTER_API_KEY`, https://openrouter.ai/keys). Boshqa provayder kaliti kerak emas.

- Modellar `OPENROUTER_MODEL_MAIN` va `OPENROUTER_MODEL_FAST` da, vergul bilan. Adapter ro'yxatni ketma-ket sinaydi: band (429, 5xx), topilmagan (404) yoki 15 soniya jim turgan model 2 daqiqa chetlab o'tiladi. Hech biri javob bermasa suhbat qoidaga asoslangan yo'riqchi bilan davom etadi.
- Kalit rad etilsa (401, 403) yoki balans tugasa (402) boshqa modellar sinalmaydi, tizim darhol zaxira rejimiga o'tadi. Sababi API logida `[OpenRouter]` yozuvida ko'rinadi.
- Bitta suhbat 10-20 so'rov sarflaydi, bozor tahlili yana 2-5 ta. Demo oldidan OpenRouter balansini tekshiring.
- `npm run loadtest` ni AI kaliti bilan ishga tushirmang: u minglab so'rov yuboradi va balansni sarflaydi.

## Xavfsizlik

- `.env` fayllari gitga kirmaydi; serverda `chmod 600`.
- PostgreSQL va Redis tashqariga ochilmagan (faqat Docker ichki tarmog'i).
- API porti (4000) faqat serverning o'zidan ochiq; tashqaridan faqat Caddy orqali (80, 443) kiriladi. Aks holda mijoz `X-Forwarded-For` ni o'zi yozib, IP bo'yicha cheklovni aylanib o'tishi mumkin.
- Serverda `ufw` (22, 80, 443 ochiq) va `fail2ban` (SSH parolini tanlashdan himoya) yoqing. SSH ga parol bilan emas, kalit bilan kiring.

## Zaxira nusxa

Bazaning kunlik nusxasi: `/usr/local/bin/smp-backup` (cron, har kuni 03:30) `pg_dump` ni `/root/backups/smp-<sana>.sql.gz` ga yozadi va 7 kundan eskisini o'chiradi. Tiklash:

```bash
zcat /root/backups/smp-2026-11-15.sql.gz | docker compose exec -T db psql -U smp -d smp
```

## Chet eldagi serverda OLX va NarxStat

Bu ikki manba chet el IP sidan ochilmaydi (yuqoriga qarang). Ularni O'zbekistondagi kompyuterda yig'ib, serverga ko'chirish mumkin:

```bash
cd backend && npm run refresh && npm run refresh -- catalog && cd ..   # shu kompyuterda yig'ish (katalog AI balansidan sarflaydi)
SERVER=root@<server-ip> scripts/sync-to-server.sh                      # serverga ko'chirish
```

Skript hech narsani o'chirmaydi: bor e'lonni yangilaydi, yo'g'ini qo'shadi. Haftada bir marta yetadi.
- Cheklovlar: bitta sessiyaga daqiqada 240 so'rov, bitta IP dan soatiga 120 ta yangi sessiya (`SESSIONS_PER_IP_PER_HOUR`). Ikkinchisi AI kreditini skript bilan tugatishdan himoya qiladi.
- Login yo'q: sessiya identifikatorini bilgan odam o'sha sessiya ma'lumotini ko'radi. Identifikator tasodifiy, lekin haqiqiy mijozlar bilan ishlashdan oldin login qo'shish kerak.
