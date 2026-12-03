/**
 * Units of sale as people write them in listings ("50 kg", "кг", "10 dona", "5 л", "kv.m") turned into
 * something prices can be compared by. Pure functions; nothing here touches the database or a model.
 */

export type Dimension = 'weight' | 'volume' | 'length' | 'area' | 'cubic' | 'count' | 'pack';

export interface ParsedUnit {
  dimension: Dimension;
  /** How much of the base unit (kg, litr, metr, m2, m3, dona) the price covers. For a pack: how many packs. */
  quantity: number;
  /** Canonical name of what was recognised: the base unit, or the kind of pack ("qop", "komplekt"). */
  name: string;
}

interface UnitDef {
  dimension: Dimension;
  name: string;
  /** Multiplier to the base unit of the dimension. */
  factor: number;
  words: string[];
}

const UNITS: UnitDef[] = [
  { dimension: 'weight', name: 'kg', factor: 1, words: ['kg', 'кг', 'kilo', 'кило', 'kilogramm', 'килограмм'] },
  { dimension: 'weight', name: 'kg', factor: 0.001, words: ['g', 'gr', 'г', 'гр', 'gramm', 'грамм'] },
  { dimension: 'weight', name: 'kg', factor: 1000, words: ['t', 'т', 'tonna', 'тонна', 'tn', 'тн'] },
  { dimension: 'volume', name: 'litr', factor: 1, words: ['l', 'л', 'litr', 'литр', 'liter', 'lt'] },
  { dimension: 'volume', name: 'litr', factor: 0.001, words: ['ml', 'мл'] },
  { dimension: 'area', name: 'm2', factor: 1, words: ['m2', 'м2', 'm²', 'м²', 'kv.m', 'kvm', 'kv', 'кв.м', 'квм', 'кв', 'kvadrat'] },
  { dimension: 'cubic', name: 'm3', factor: 1, words: ['m3', 'м3', 'm³', 'м³', 'kub', 'куб', 'kubometr'] },
  { dimension: 'length', name: 'metr', factor: 1, words: ['m', 'м', 'metr', 'метр', 'pog.m', 'пог.м', 'p.m'] },
  { dimension: 'length', name: 'metr', factor: 0.01, words: ['sm', 'см', 'cm'] },
  { dimension: 'count', name: 'dona', factor: 1, words: ['dona', 'дона', 'ta', 'та', 'sht', 'шт', 'штук', 'штука', 'pcs', 'pc', 'piece', 'unit', 'donasi'] },
  // A pair of shoes or gloves is one item to the buyer.
  { dimension: 'count', name: 'dona', factor: 1, words: ['juft', 'жуфт', 'para', 'пара'] },
  { dimension: 'pack', name: 'komplekt', factor: 1, words: ['komplekt', 'комплект', 'set', 'сет', 'nabor', 'набор', "to'plam", 'toplam'] },
  { dimension: 'pack', name: 'qop', factor: 1, words: ['qop', 'қоп', 'meshok', 'мешок'] },
  { dimension: 'pack', name: 'pachka', factor: 1, words: ['pachka', 'пачка', 'upakovka', 'упаковка', 'quti', 'қути', 'korobka', 'коробка', 'blok', 'блок'] },
  { dimension: 'pack', name: 'rulon', factor: 1, words: ['rulon', 'рулон'] },
  { dimension: 'pack', name: 'list', factor: 1, words: ['list', 'лист'] },
];

const BY_WORD = new Map<string, UnitDef>(UNITS.flatMap((unit) => unit.words.map((word) => [word, unit] as const)));
const WORD = /[\p{L}²³'’ʻ`.]+\d?/gu;
const NUMBER = /\d+(?:[.,]\d+)?/;

/**
 * Reads a unit with an optional amount in front: "kg" → 1 kg, "50kg" → 50 kg, "950 g" → 0.95 kg,
 * "10 dona" → 10 dona, "50 kg qop" → 50 kg. Returns null for text that names no known unit.
 */
export function parseUnit(text: string | null | undefined): ParsedUnit | null {
  const cleaned = (text ?? '').toLowerCase().replace(/[’ʻ`]/g, "'").trim();
  if (!cleaned) return null;
  const amount = Number(NUMBER.exec(cleaned)?.[0].replace(',', '.') ?? NaN);
  const found = (cleaned.match(WORD) ?? [])
    .map((word) => BY_WORD.get(word.replace(/\.+$/, '')) ?? BY_WORD.get(word))
    .filter((unit): unit is UnitDef => Boolean(unit));
  if (found.length === 0) return null;
  // "50 kg qop": the measurable unit says more than the kind of pack it comes in.
  const unit = found.find((u) => u.dimension !== 'pack') ?? found[0];
  // Rounded so that 950 g is 0.95 kg, not 0.9500000000000001.
  const quantity = Math.round((Number.isFinite(amount) && amount > 0 ? amount : 1) * unit.factor * 1e9) / 1e9;
  return { dimension: unit.dimension, quantity, name: unit.name };
}

export type Comparison =
  /** Both units are known and measure the same thing; `price` is restated for the product's unit. */
  | { kind: 'same' | 'converted'; price: number }
  /** One of the units is unknown, or a piece or pack of unstated size: the price is taken as it stands. */
  | { kind: 'assumed'; price: number }
  /** The units measure different things (a price per kg against a product sold by the piece). */
  | { kind: 'mismatch'; price: number };

const isMeasure = (dimension: Dimension) => dimension !== 'count' && dimension !== 'pack';

/** What `price`, quoted for `offerUnit`, comes to for one `productUnit` of the product. */
export function comparablePrice(price: number, offerUnit: string | null | undefined, productUnit: string | null | undefined): Comparison {
  const product = parseUnit(productUnit);
  const offer = parseUnit(offerUnit);
  if (!product || !offer) return { kind: 'assumed', price };
  if (product.dimension !== offer.dimension) {
    // A product sold by the piece cannot be compared with a price per kilogram or per set.
    if (product.dimension === 'count') return { kind: 'mismatch', price };
    // Two measures of different things (weight against volume) cannot be compared either.
    if (isMeasure(product.dimension) && isMeasure(offer.dimension)) return { kind: 'mismatch', price };
    // Otherwise one side is a piece or a pack of unstated size ("dona", "qop" for a product sold by the 50 kg sack):
    // it may well be the same thing, so the price stands and the price band decides.
    return { kind: 'assumed', price };
  }
  if (product.dimension === 'pack') return product.name === offer.name ? { kind: 'same', price: Math.round((price * product.quantity) / offer.quantity) } : { kind: 'assumed', price };
  const ratio = product.quantity / offer.quantity;
  return { kind: Math.abs(ratio - 1) < 1e-9 ? 'same' : 'converted', price: Math.round(price * ratio) };
}
