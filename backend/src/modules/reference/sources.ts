import * as cheerio from 'cheerio';
import { normalizeName } from '../../common/translit';
import { defaultFetch, FetchFn, httpGet } from '../collector/adapters/http';

/** One benchmark price as published by an official source. */
export interface ReferenceRow {
  source: 'narxstat' | 'uzex';
  itemCode: string;
  name: string;
  category: string | null;
  unit: string | null;
  /** Empty string for the whole country. */
  region: string;
  /** Whole so'm. */
  price: number;
  /** ISO date (YYYY-MM-DD) the price was observed on. */
  observedOn: string;
}

export interface RateRow {
  currency: string;
  /** So'm per one unit of the currency. */
  rate: number;
  date: string;
}

const CBU_URL = 'https://cbu.uz/ru/arkhiv-kursov-valyut/json/';
const NARXSTAT_URL = 'https://narx.stat.uz/prices';
const UZEX_URL = 'https://uzex.uz/WeeklyQuotes';
const UZEX_PAGE_SIZE = 200;
const UZEX_MAX_PAGES = 15;
const DATASET_MARKER = '"/api/dataset?format=compact":';

/** Central Bank of Uzbekistan official rates (public JSON feed). */
export async function fetchCbuRates(fetchFn: FetchFn = defaultFetch, signal?: AbortSignal): Promise<RateRow[]> {
  const res = await httpGet(fetchFn, CBU_URL, 'application/json', signal);
  return parseCbuRates(await res.json());
}

export function parseCbuRates(body: unknown): RateRow[] {
  if (!Array.isArray(body)) throw new Error('CBU: unexpected response shape');
  const rows: RateRow[] = [];
  for (const item of body as Record<string, unknown>[]) {
    const rate = Number(item.Rate) / (Number(item.Nominal) || 1);
    const date = isoFromDotted(String(item.Date ?? ''));
    if (typeof item.Ccy === 'string' && Number.isFinite(rate) && rate > 0 && date) rows.push({ currency: item.Ccy, rate, date });
  }
  return rows;
}

/**
 * Weekly average retail prices from the national statistics committee (narx.stat.uz/prices).
 * The page ships its dataset inside the HTML, so one page load is the whole collection;
 * robots.txt (checked 2026-11-15) allows the page and disallows /api/, which is not called.
 */
export async function fetchNarxStat(fetchFn: FetchFn = defaultFetch, signal?: AbortSignal): Promise<ReferenceRow[]> {
  const res = await httpGet(fetchFn, NARXSTAT_URL, 'text/html', signal);
  return parseNarxStat(await res.text());
}

export function parseNarxStat(html: string): ReferenceRow[] {
  // Next.js streams page data as string chunks: self.__next_f.push([1,"<escaped text>"])
  let payload = '';
  for (const match of html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)) {
    try {
      payload += JSON.parse(match[1]) as string;
    } catch {
      // a chunk that is not a plain string — skip it
    }
  }
  const start = payload.indexOf(DATASET_MARKER);
  if (start < 0) throw new Error('NarxStat: dataset not found in the page');
  const dataset = JSON.parse(balancedObject(payload, start + DATASET_MARKER.length)) as { products?: unknown };
  if (!Array.isArray(dataset.products)) throw new Error('NarxStat: dataset has no products');

  const rows: ReferenceRow[] = [];
  for (const product of dataset.products as Record<string, unknown>[]) {
    const name = typeof product.productName === 'string' ? product.productName.trim() : '';
    const itemCode = String(product.productId ?? '');
    if (!name || !itemCode) continue;
    const base = {
      source: 'narxstat' as const,
      itemCode,
      name,
      category: typeof product.category === 'string' ? product.category : null,
      unit: typeof product.unit === 'string' ? product.unit : null,
    };
    const push = (region: string, price: unknown, date: unknown) => {
      if (typeof price === 'number' && price > 0 && typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
        rows.push({ ...base, region, price: Math.round(price), observedOn: date });
      }
    };
    push('', product.price, product.latestDate);
    for (const region of Array.isArray(product.regions) ? (product.regions as Record<string, unknown>[]) : []) {
      if (typeof region.regionName === 'string' && region.regionName.trim()) push(region.regionName.trim(), region.price, region.date);
    }
  }
  return rows;
}

/**
 * Weekly exchange quotes of the Uzbek commodity exchange (uzex.uz/WeeklyQuotes): the wholesale
 * price at which goods were actually traded. robots.txt (checked 2026-11-15) allows the page.
 */
export async function fetchUzexQuotes(fetchFn: FetchFn = defaultFetch, signal?: AbortSignal): Promise<ReferenceRow[]> {
  const rows: ReferenceRow[] = [];
  for (let page = 1; page <= UZEX_MAX_PAGES; page++) {
    const res = await httpGet(fetchFn, `${UZEX_URL}?page=${page}&length=${UZEX_PAGE_SIZE}`, 'text/html', signal);
    const found = parseUzexQuotes(await res.text());
    rows.push(...found);
    if (found.length < UZEX_PAGE_SIZE) break;
  }
  // The same commodity can be listed twice for one week; the last row wins.
  return [...new Map(rows.map((row) => [`${row.itemCode}|${row.observedOn}`, row])).values()];
}

export function parseUzexQuotes(html: string): ReferenceRow[] {
  const $ = cheerio.load(html);
  const rows: ReferenceRow[] = [];
  $('table tr').each((_, tr) => {
    const cells = $(tr)
      .find('td')
      .map((__, td) => $(td).text().replace(/\s+/g, ' ').trim())
      .get();
    // № | name | price | change | change % | week start | week end
    if (cells.length < 7) return;
    const name = cells[1];
    const price = Number(cells[2].replace(/\s/g, '').replace(',', '.'));
    const observedOn = isoFromDotted(cells[6]);
    const itemCode = referenceKey(name);
    if (!name || !itemCode || !Number.isFinite(price) || price <= 0 || !observedOn) return;
    rows.push({
      source: 'uzex',
      itemCode,
      name,
      category: null,
      // The exchange does not publish the unit; only names that carry it are labelled.
      unit: /\(litr\)/i.test(name) ? 'litr' : null,
      region: '',
      price: Math.round(price),
      observedOn,
    });
  });
  return rows;
}

const LOOKALIKES: Record<string, string> = { а: 'a', в: 'b', е: 'e', к: 'k', м: 'm', н: 'h', о: 'o', р: 'p', с: 'c', т: 't', у: 'y', х: 'x' };

/**
 * Search key for a commodity name or a query. Exchange names mix Cyrillic look-alike letters into
 * Latin text ("Аvtobenzin А-92" with a Cyrillic А), so look-alikes are always folded to Latin, on
 * both the stored name and the query; the key is for matching only and is never shown.
 */
export function referenceKey(name: string): string {
  return normalizeName(name).replace(/[авекмнорстух]/g, (ch) => LOOKALIKES[ch]);
}

/** "14.11.2026" → "2026-11-14"; empty string when the text is not a date. */
function isoFromDotted(text: string): string {
  const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(text.trim());
  return match ? `${match[3]}-${match[2]}-${match[1]}` : '';
}

/** The JSON object that starts at `from`, found by matching braces outside of strings. */
function balancedObject(text: string, from: number): string {
  if (text[from] !== '{') throw new Error('NarxStat: dataset is not an object');
  let depth = 0;
  let inString = false;
  for (let i = from; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (ch === '\\') i++;
      else if (ch === '"') inString = false;
    } else if (ch === '"') inString = true;
    else if (ch === '{') depth++;
    else if (ch === '}' && --depth === 0) return text.slice(from, i + 1);
  }
  throw new Error('NarxStat: dataset is cut off');
}
