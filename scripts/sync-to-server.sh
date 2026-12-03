#!/usr/bin/env bash
# Shu kompyuterda yig'ilgan e'lonlar va NarxStat narxlarini serverdagi bazaga ko'chiradi.
#
# Nega kerak: chet eldagi serverdan OLX (HTTP 403) va narx.stat.uz ochilmaydi, O'zbekistondagi
# kompyuterdan esa ochiladi. Shu kompyuterda yig'ib, natijani serverga yuborish ularni yangilab turadi.
#
# Ishlatish (repo ildizidan):
#   cd backend && npm run refresh && npm run refresh -- catalog && cd ..   # avval shu yerda yig'ish
#   SERVER=root@<server-ip> scripts/sync-to-server.sh                      # keyin ko'chirish
#
# Xavfsiz qayta ishga tushirsa bo'ladi: bor e'lon yangilanadi, yo'g'i qo'shiladi, hech narsa o'chirilmaydi.
set -euo pipefail

: "${SERVER:?SERVER=root@<server-ip> ni bering}"
REMOTE_DIR="${REMOTE_DIR:-smartpriceai}"
cd "$(dirname "$0")/.."

DATABASE_URL="$(grep -E '^DATABASE_URL=' backend/.env | head -1 | cut -d= -f2-)"
[ -n "$DATABASE_URL" ] || { echo "backend/.env da DATABASE_URL yo'q" >&2; exit 1; }

LISTING_COLS="id,product_key,source_type,source_name,shop_name,title,price,unit,is_wholesale,verified,url,region,brand,condition,details,collected_at"
REFERENCE_COLS="id,source,item_code,name,name_key,category,unit,region,price,observed_on,collected_at"
remote_psql() { ssh -o BatchMode=yes "$SERVER" "cd $REMOTE_DIR && docker compose exec -T db psql -U smp -d smp -v ON_ERROR_STOP=1 -q $*"; }

echo "E'lonlar ko'chirilmoqda..."
psql "$DATABASE_URL" -q -c "\copy (select $LISTING_COLS from listings where collected_at > now() - interval '30 days') to stdout csv" |
  remote_psql \
    -c "'create temp table incoming (like listings including defaults)'" \
    -c "'\copy incoming ($LISTING_COLS) from stdin csv'" \
    -c "'insert into listings ($LISTING_COLS) select $LISTING_COLS from incoming where not exists (select 1 from listings l where l.id = incoming.id and l.url <> incoming.url) on conflict (url) do update set price = excluded.price, title = excluded.title, shop_name = excluded.shop_name, unit = excluded.unit, is_wholesale = excluded.is_wholesale, region = excluded.region, product_key = excluded.product_key, verified = listings.verified or excluded.verified, brand = coalesce(excluded.brand, listings.brand), condition = coalesce(excluded.condition, listings.condition), details = coalesce(excluded.details, listings.details), collected_at = greatest(listings.collected_at, excluded.collected_at)'" \
    -c "'select count(*) as serverdagi_elonlar, count(*) filter (where verified) as tasdiqlangan from listings'"

echo "NarxStat narxlari ko'chirilmoqda..."
psql "$DATABASE_URL" -q -c "\copy (select $REFERENCE_COLS from reference_prices where source = 'narxstat') to stdout csv" |
  remote_psql \
    -c "'create temp table incoming (like reference_prices including defaults)'" \
    -c "'\copy incoming ($REFERENCE_COLS) from stdin csv'" \
    -c "'insert into reference_prices ($REFERENCE_COLS) select $REFERENCE_COLS from incoming on conflict (source, item_code, region, observed_on) do update set price = excluded.price, name = excluded.name, name_key = excluded.name_key, collected_at = excluded.collected_at'" \
    -c "'select source, count(*), max(observed_on) as oxirgi_sana from reference_prices group by source order by source'"

echo "Tayyor."
