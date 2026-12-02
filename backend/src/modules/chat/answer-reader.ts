import { z } from 'zod';
import { MAX_MONEY } from '../../common/domain';
import { currentTopic, GuideAction, GuideState, NO, OTHER_PERIOD, parseNumber, som, UNSURE, YES } from './guided-fallback';

/**
 * What a model is asked to pull out of the seller's answer. It only reads: quantities and prices are
 * multiplied here, so a small model's arithmetic never reaches the cost sheet.
 */
export const readingSchema = z.object({
  kind: z
    .enum(['amount', 'calculation', 'none', 'unknown', 'other'])
    .describe('amount: a sum of money is stated. calculation: a quantity and a price per measure are stated. none: the seller has no such cost. unknown: the seller does not know. other: anything else'),
  amount: z.number().nullish().describe("The stated sum in so'm, as a plain number (45 ming = 45000, 1,2 mln = 1200000)"),
  quantity: z.number().nullish().describe('How much is used, e.g. 250'),
  quantityUnit: z.string().nullish().describe('Measure of the quantity: g, kg, t, ml, l, sm, m, dona, or the word the seller used'),
  price: z.number().nullish().describe("Price in so'm for one priceUnit"),
  priceUnit: z.string().nullish().describe('Measure the price is quoted for: kg, l, m, dona, or the word the seller used'),
  unit: z.string().nullish().describe('Only when asked how the product is sold: dona, kg, litr, metr, xizmat…'),
  monthlyVolume: z.number().nullish().describe('Only when asked how many are sold per month'),
});
export type Reading = z.infer<typeof readingSchema>;

export const READER_SYSTEM = `You read one answer a seller in Uzbekistan gave to a question about a cost of their product. The answer is in Uzbek (Latin or Cyrillic) or Russian. Extract what was said as JSON. Do not calculate, do not guess, do not add facts.

Number words: ming / минг / тыс = thousand, mln / million / млн = million, yarim / пол = half.

Examples:
"250 gramm, kilosi 7500" -> {"kind":"calculation","quantity":250,"quantityUnit":"g","price":7500,"priceUnit":"kg"}
"1,8 metr ketadi, metri 35 ming" -> {"kind":"calculation","quantity":1.8,"quantityUnit":"m","price":35000,"priceUnit":"m"}
"3 листа, лист по 450 тысяч" -> {"kind":"calculation","quantity":3,"quantityUnit":"list","price":450000,"priceUnit":"list"}
"taxminan 45 ming so'm" -> {"kind":"amount","amount":45000}
"oyiga 1,2 mln to'layman" -> {"kind":"amount","amount":1200000}
"gaz ishlatmayman" -> {"kind":"none"}
"такого расхода нет" -> {"kind":"none"}
"aniq bilmayman" -> {"kind":"unknown"}
"2 kg" -> {"kind":"other"}
"bozorda narx qancha?" -> {"kind":"other"}`;

const MEASURES: Array<{ dimension: string; factor: number; exact: string[]; stems: string[] }> = [
  { dimension: 'mass', factor: 1, exact: ['g', 'gr', 'г', 'гр'], stems: ['gram', 'грам'] },
  { dimension: 'mass', factor: 1000, exact: ['kg', 'кг'], stems: ['kilo', 'кило'] },
  { dimension: 'mass', factor: 100_000, exact: ['ц'], stems: ['sentner', 'центнер'] },
  { dimension: 'mass', factor: 1_000_000, exact: ['t', 'т'], stems: ['tonn', 'тонн'] },
  { dimension: 'volume', factor: 1, exact: ['ml', 'мл'], stems: ['millil', 'миллил'] },
  { dimension: 'volume', factor: 1000, exact: ['l', 'л'], stems: ['litr', 'литр'] },
  { dimension: 'length', factor: 1, exact: ['mm', 'мм'], stems: ['millim', 'миллим'] },
  { dimension: 'length', factor: 10, exact: ['sm', 'cm', 'см'], stems: ['santim', 'сантим'] },
  { dimension: 'length', factor: 1000, exact: ['m', 'м'], stems: ['metr', 'метр'] },
  { dimension: 'piece', factor: 1, exact: ['ta', 'шт', 'pcs', 'sht'], stems: ['dona', 'дона', 'штук'] },
];
const word = (unit: string) => unit.toLowerCase().replace(/[^\p{L}\p{N}²³]/gu, '');
const measureOf = (unit: string) => {
  const w = word(unit);
  // "m2", "sm3", "м²" are areas and volumes: none of the plain measures above.
  if (/[\d²³]/.test(w)) return undefined;
  return MEASURES.find((m) => m.exact.includes(w) || m.stems.some((stem) => w.startsWith(stem)));
};

/** `quantity` expressed in the measure the price is quoted for, or null when the two cannot be compared. */
export function convert(quantity: number, from: string | null | undefined, to: string | null | undefined): number | null {
  if (!from && !to) return quantity;
  if (!from || !to) return null; // one measure missing: "250 g" at "7 500" per what?
  if (word(from) === word(to)) return quantity;
  const [a, b] = [measureOf(from), measureOf(to)];
  if (!a || !b || a.dimension !== b.dimension) return null;
  return (quantity * a.factor) / b.factor;
}

const MULTIPLIERS: Array<[RegExp, number]> = [
  [/^(ming|минг|тыс|k$)/, 1e3],
  [/^(mln|million|млн|миллион)/, 1e6],
  [/^(mlrd|milliard|млрд|миллиард)/, 1e9],
];
/** Words that may stand next to a sum of money without changing what it means. */
const FILLER = /^(taxminan|taxminiy|atrofida|chamasi|jami|hammasi|bo'ladi|ketadi|chiqadi|тахминан|атрофида|жами|примерно|около|где-то|всего|итого|выходит|уходит|ну|ha|да)$/;
const CURRENCY = /so'?m|sum\b|сум|сўм|uzs/g;
const NOT_SOM = /[%$€₽]|foiz|фоиз|процент|dollar|доллар|usd|yevro|евро|eur|rubl|рубл/i;
const PER_MONTH = /(oyiga|oylik|bir oyda|har oy|ойига|ойлик|в месяц|за месяц|ежемесячно|помесячно)/i;
const NUMBER = /\d[\d  ]*(?:[.,]\d+)*/g;

const clean = (message: string) =>
  message
    .trim()
    .toLowerCase()
    .replace(/[ʻʼ’‘`]/g, "'");

/** Every value a number in the message can stand for: as written, and with the multiplier word after it. */
function numbersIn(message: string): number[] {
  const values: number[] = [];
  for (const match of clean(message).matchAll(/(\d[\d  ]*(?:[.,]\d+)*)\s*(\p{L}+)?/gu)) {
    const value = parseNumber(match[1]);
    if (value === null) continue;
    values.push(value);
    const multiplier = MULTIPLIERS.find(([pattern]) => pattern.test(match[2] ?? ''));
    if (multiplier) values.push(value * multiplier[1]);
  }
  return values;
}

/**
 * Whether the simple rules read this answer to a cost question correctly: a bare sum of money (with
 * "ming", "so'm", "taxminan" at most), or a plain yes / no / "I don't know". Anything else (a quantity,
 * a period, a count of people, a percentage, a range) is not plain: the rules would take its number
 * for so'm.
 */
export function isPlainAnswer(message: string): boolean {
  const text = clean(message);
  const numbers = text.match(NUMBER) ?? [];
  if (numbers.length === 0) return NO.test(text) || YES.test(text) || UNSURE.test(text);
  if (numbers.length > 1 || NOT_SOM.test(text) || /[-–—]\s*\d|\d\s*[-–—]/.test(text)) return false;
  const words = text
    .replace(CURRENCY, ' ')
    .split(/[^\p{L}']+/u)
    .filter(Boolean);
  return words.every((w) => FILLER.test(w) || MULTIPLIERS.some(([pattern]) => pattern.test(w)));
}

const plain = (value: number) => String(Math.round(value * 1000) / 1000).replace('.', ',');

/**
 * Turns what the model read into the same actions the rules produce. The model is not trusted: every
 * number it reports must be one the seller wrote, a percentage or a foreign currency is never so'm,
 * and a figure per day, week or year is not recorded at all.
 */
export function toAction(reading: Reading, state: GuideState, message: string): GuideAction {
  const topic = currentTopic(state);
  const written = numbersIn(message);
  const said = (value: number) => written.some((n) => Math.abs(n - value) <= 1e-6 * Math.max(1, Math.abs(value)));

  if (topic === 'unit') {
    const unit = reading.unit?.trim().toLowerCase();
    return unit && unit.length <= 30 && /^[\p{L}\p{N} .'-]+$/u.test(unit) ? { type: 'set_unit', unit } : { type: 'none' };
  }
  if (topic === 'volume') {
    const volume = reading.monthlyVolume ?? (reading.kind === 'amount' ? reading.amount : null);
    const usable = volume && Number.isInteger(volume) && volume >= 1 && volume <= 100_000_000 && said(volume) && !OTHER_PERIOD.test(message);
    return usable ? { type: 'set_volume', monthlyVolume: volume } : { type: 'none' };
  }
  if (topic !== 'cost') return { type: 'none' };

  const item = state.pending[0];
  if (reading.kind === 'none') return { type: 'skip', item };
  if (reading.kind === 'unknown') return { type: 'unsure', item };
  if (reading.kind !== 'amount' && reading.kind !== 'calculation') return { type: 'none' };
  if (NOT_SOM.test(message) || OTHER_PERIOD.test(message)) return { type: 'none' };

  // "oyiga 3 mln" answering a per-unit question is a monthly cost, not three million per unit.
  const per = item.per === 'unit' && PER_MONTH.test(message) ? ({ per: 'month' } as const) : {};
  const valid = (amount: number) => Number.isFinite(amount) && Math.round(amount) >= 1 && amount <= MAX_MONEY;
  if (reading.kind === 'calculation') {
    const { quantity, price } = reading;
    if (!quantity || !price || quantity <= 0 || price <= 0 || !said(quantity) || !said(price)) return { type: 'none' };
    const converted = convert(quantity, reading.quantityUnit, reading.priceUnit);
    if (converted === null) return { type: 'none' };
    const amount = converted * price;
    const unit = (reading.quantityUnit ?? '').slice(0, 12);
    return valid(amount) ? { type: 'add_cost', item, amount: Math.round(amount), note: `${plain(quantity)} ${unit} × ${som(price)}`.replace(/\s+/g, ' '), ...per } : { type: 'none' };
  }
  if (reading.amount != null && valid(reading.amount) && said(reading.amount)) return { type: 'add_cost', item, amount: Math.round(reading.amount), ...per };
  return { type: 'none' };
}
