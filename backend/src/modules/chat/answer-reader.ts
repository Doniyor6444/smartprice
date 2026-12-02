import { z } from 'zod';
import { MAX_MONEY } from '../../common/domain';
import { currentTopic, GuideAction, GuideState, NO, som, UNSURE, YES } from './guided-fallback';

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
/** Words that are a measure but have no fixed size; they only match themselves. */
const LOOSE_MEASURES = ['qop', 'меш', 'list', 'лист', 'foiz', 'процент', 'quti', 'короб', 'paket', 'пакет', 'juft', 'пар'];

const word = (unit: string) => unit.toLowerCase().replace(/[^\p{L}]/gu, '');
const measureOf = (unit: string) => {
  const w = word(unit);
  return MEASURES.find((m) => m.exact.includes(w) || m.stems.some((stem) => w.startsWith(stem)));
};

/** `quantity` expressed in the measure the price is quoted for, or null when the two cannot be compared. */
export function convert(quantity: number, from: string | null | undefined, to: string | null | undefined): number | null {
  if (!from || !to || word(from) === word(to)) return quantity;
  const [a, b] = [measureOf(from), measureOf(to)];
  if (!a || !b || a.dimension !== b.dimension) return null;
  return (quantity * a.factor) / b.factor;
}

/**
 * Whether the simple rules read this answer to a cost question correctly: a bare sum of money, or a
 * plain yes / no / "I don't know". Anything with a quantity ("250 gramm, kilosi 7500") is not plain:
 * the rules would take the first number for the amount.
 */
export function isPlainAnswer(message: string): boolean {
  const text = message
    .trim()
    .toLowerCase()
    .replace(/[ʻʼ’‘`]/g, "'")
    .replace(/so'?m|sum\b|сум|сўм|uzs/g, ' ');
  const numbers = text.match(/\d[\d\s.,]*/g) ?? [];
  if (numbers.length === 0) return NO.test(text) || YES.test(text) || UNSURE.test(text);
  if (numbers.length > 1) return false;
  const words = text.split(/[^\p{L}%]+/u).filter(Boolean);
  return !words.some((w) => w === '%' || measureOf(w) !== undefined || LOOSE_MEASURES.some((stem) => w.startsWith(stem)));
}

const plain = (value: number) => String(Math.round(value * 1000) / 1000).replace('.', ',');

/** Turns what the model read into the same actions the rules produce, refusing anything it cannot stand behind. */
export function toAction(reading: Reading, state: GuideState): GuideAction {
  const topic = currentTopic(state);
  if (topic === 'unit') {
    const unit = reading.unit?.trim().toLowerCase();
    return unit && unit.length <= 30 ? { type: 'set_unit', unit } : { type: 'none' };
  }
  if (topic === 'volume') {
    const volume = reading.monthlyVolume ?? (reading.kind === 'amount' ? reading.amount : null);
    return volume && Number.isInteger(volume) && volume >= 1 && volume <= 100_000_000 ? { type: 'set_volume', monthlyVolume: volume } : { type: 'none' };
  }
  if (topic !== 'cost') return { type: 'none' };

  const item = state.pending[0];
  if (reading.kind === 'none') return { type: 'skip', item };
  if (reading.kind === 'unknown') return { type: 'unsure', item };
  if (reading.kind !== 'amount' && reading.kind !== 'calculation') return { type: 'none' };

  const valid = (amount: number) => Number.isFinite(amount) && Math.round(amount) >= 1 && amount <= MAX_MONEY;
  if (reading.quantity && reading.price && reading.quantity > 0 && reading.price > 0) {
    const quantity = convert(reading.quantity, reading.quantityUnit, reading.priceUnit);
    if (quantity === null) return { type: 'none' };
    const amount = quantity * reading.price;
    const unit = reading.quantityUnit ?? reading.priceUnit ?? '';
    return valid(amount) ? { type: 'add_cost', item, amount: Math.round(amount), note: `${plain(reading.quantity)} ${unit} × ${som(reading.price)}`.replace(/\s+/g, ' ') } : { type: 'none' };
  }
  if (reading.kind === 'amount' && reading.amount != null && valid(reading.amount)) return { type: 'add_cost', item, amount: Math.round(reading.amount) };
  return { type: 'none' };
}
