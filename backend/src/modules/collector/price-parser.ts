/**
 * Extracts a price from free-form offer text written in Uzbek (Latin / Cyrillic) or Russian.
 *
 * Pure and dependency-free. Returns the amount in the currency the seller wrote it in;
 * use {@link toSom} to normalise to so'm.
 */
export type PriceCurrency = 'UZS' | 'USD';

export interface ParsedPrice {
  price: number;
  currency: PriceCurrency;
}

const CYR = 'а-яёўқғҳ';

/** "120 000", "120.000", "1,200,000", "1 200,50" (grouped thousands) or "120000", "1.5", "19,50". */
const NUM =
  '(?<![\\d.,])(\\d{1,3}(?:[ .,]\\d{3})+(?:[.,]\\d{1,2})?(?!\\d)|\\d+(?:[.,]\\d+)?)';

const MLN = `(?:mln|млн|million|milli?on|миллион)[a-z${CYR}]*\\.?`;
const MING = `(?:ming|минг)[a-z${CYR}]*|тыс(?:яч[${CYR}]*)?\\.?`;

const UZS_WORD = [
  "so'm[a-z]*",
  // plain "som" must not swallow "somsa"
  "som(?:dan|ga|gacha|lik|ni)?(?![a-z'])",
  'sum(?:dan|ga|gacha|lik|ni)?(?![a-z])',
  `сўм[${CYR}]*`,
  `сум(?:ов|а|дан|га|гача|лик|ни)?(?![${CYR}])`,
  `сом(?:дан|га|гача|лик)?(?![${CYR}])`,
  'uzs',
].join('|');

const USD_WORD = [
  '\\$',
  'у\\.\\s?е\\.?',
  `уе(?![${CYR}])`,
  'y\\.\\s?e\\.?',
  'usd',
  'dollar',
  'доллар',
  'долл\\.?',
].join('|');

const WS = '[ \\t]*';

/** number [k | mln | ming] [currency word] — at least one of multiplier / currency must be present. */
const SUFFIX_RE = new RegExp(
  `${NUM}(?:([kк])(?![a-z${CYR}])|${WS}(?:(${MLN})|(${MING})))?${WS}(?:(${UZS_WORD})|(${USD_WORD}))?`,
  'g',
);

/** "$10", "$ 1,200" */
const USD_PREFIX_RE = new RegExp(`\\$${WS}${NUM}`, 'g');

const KEYWORD = `(?:narx[a-z]*|narh[a-z]*|нарх[${CYR}]*|цена|цены|стоимость|price)`;
/** "Narxi: 150 000" — a bare number is only trusted right after a price keyword. */
const KEYWORD_RE = new RegExp(`${KEYWORD}[\\s:=\\-–—•.]*${NUM}`, 'g');
const KEYWORD_BEFORE_RE = new RegExp(`${KEYWORD}[^\\d\\n]{0,20}$`);

const MASKS: RegExp[] = [
  // +998 90 123 45 67, 998(90)123-45-67
  /\+?998[\s\-()]*\d{2}[\s\-()]*\d{3}[\s\-]*\d{2}[\s\-]*\d{2}/g,
  // 90 123 45 67, (90) 123-45-67
  /(?<!\d)\(?\d{2}\)?[\s\-]\d{3}[\s\-]\d{2}[\s\-]\d{2}(?!\d)/g,
  // 123-45-67
  /(?<!\d)\d{3}[\s\-]\d{2}[\s\-]\d{2}(?!\d)/g,
  // bare 9-12 digit runs (phone numbers) unless a currency word follows
  new RegExp(`(?<!\\d)\\d{9,12}(?!\\d)(?!${WS}(?:${UZS_WORD}))`, 'g'),
  // dates: 12.05.2024, 12/05/24, 2024-05-12
  /(?<!\d)\d{1,2}[./-]\d{1,2}[./-](?:\d{4}|\d{2})(?!\d)/g,
  /(?<!\d)\d{4}-\d{2}-\d{2}(?!\d)/g,
  // times: 09:00
  /(?<!\d)\d{1,2}:\d{2}(?!\d)/g,
];

interface Candidate extends ParsedPrice {
  index: number;
  score: number;
}

function normalize(text: string): string {
  let t = text
    .toLowerCase()
    .replace(/[    ]/g, ' ')
    .replace(/[ʻʼ‘’`′ʹ]/g, "'");
  for (const re of MASKS) {
    t = t.replace(re, (m) => '#'.repeat(m.length));
  }
  return t;
}

function parseNumber(raw: string, decimalGroup = false): number {
  const grouped = /^\d{1,3}(?:[ .,]\d{3})+(?:[.,]\d{1,2})?$/.test(raw);
  if (grouped) {
    // "1.250 mln" means 1.25 million, not 1250 million
    if (decimalGroup && /^\d{1,3}[.,]\d{3}$/.test(raw)) {
      return Number(raw.replace(',', '.'));
    }
    const m = /^(.*?)(?:[.,](\d{1,2}))?$/.exec(raw);
    const whole = Number((m?.[1] ?? raw).replace(/[ .,]/g, ''));
    return m?.[2] ? whole + Number(`0.${m[2]}`) : whole;
  }
  return Number(raw.replace(',', '.'));
}

function isSane(price: number, currency: PriceCurrency): boolean {
  if (!Number.isFinite(price)) return false;
  return currency === 'UZS' ? price >= 100 && price <= 1e11 : price > 0 && price <= 1e7;
}

export function parsePrice(text: string): ParsedPrice | null {
  if (!text) return null;
  const t = normalize(text);
  const candidates: Candidate[] = [];

  const push = (price: number, currency: PriceCurrency, index: number, score: number): void => {
    if (!isSane(price, currency)) return;
    const bonus = KEYWORD_BEFORE_RE.test(t.slice(Math.max(0, index - 30), index)) ? 1 : 0;
    candidates.push({ price, currency, index, score: score + bonus });
  };

  for (const m of t.matchAll(SUFFIX_RE)) {
    const [, raw, k, mln, ming, uzs, usd] = m;
    if (!k && !mln && !ming && !uzs && !usd) continue;
    let value = parseNumber(raw, Boolean(mln));
    const grouped = /[ .,]\d{3}/.test(raw);
    if (mln) {
      if (value < 1000) value *= 1_000_000;
    } else if (ming || k) {
      // "120.000 ming" / "15000 ming" already spell the thousands out
      if (!grouped && value < 10_000) value *= 1000;
    }
    const currency: PriceCurrency = usd ? 'USD' : 'UZS';
    push(currency === 'UZS' ? Math.round(value) : value, currency, m.index, uzs || usd ? 3 : 2);
  }

  for (const m of t.matchAll(USD_PREFIX_RE)) {
    push(parseNumber(m[1]), 'USD', m.index, 3);
  }

  for (const m of t.matchAll(KEYWORD_RE)) {
    const value = parseNumber(m[1]);
    if (value >= 1000) candidates.push({ price: Math.round(value), currency: 'UZS', index: m.index, score: 1 });
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.score - a.score || a.index - b.index);
  const best = candidates[0];
  return { price: best.price, currency: best.currency };
}

/** Converts a parsed price to so'm. `usdRate` is so'm per 1 USD. */
export function toSom(price: number, currency: PriceCurrency, usdRate: number): number {
  return currency === 'USD' ? Math.round(price * usdRate) : Math.round(price);
}
