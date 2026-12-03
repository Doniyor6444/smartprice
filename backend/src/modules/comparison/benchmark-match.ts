/** Words that describe a size, not a product. */
const MEASURES = new Set(['kg', 'g', 'gr', 'gramm', 'litr', 'l', 'ml', 'dona', 'm', 'm2', 'm3', 'sm', 'mm', 'qop', 'кг', 'г', 'гр', 'грамм', 'литр', 'л', 'мл', 'дона', 'м', 'м2', 'м3', 'см', 'мм', 'қоп', 'шт', 'штук', 'мешок']);
/** How well a name must fit before it is offered as the benchmark. */
const GOOD_ENOUGH = 0.65;

const MEASURE = [...MEASURES].sort((x, y) => y.length - x.length).join('|');
/** A size as written in a name: "1 kg", "1.5 l", "50кг". */
const SIZE = new RegExp(String.raw`(\d+(?:[.,]\d+)?)\s*(?:${MEASURE})(?![\p{L}\p{N}])`, 'giu');

interface Parsed {
  words: string[];
  /** Pack sizes ("1.5" in "1.5 l"): they tell packs of one product apart. */
  sizes: string[];
  /** Other numbers ("92" in "AI-92", "2.5" in "2.5%"): a grade, which makes it a different product. */
  grades: string[];
}

function parse(name: string): Parsed {
  const lower = name.toLowerCase().replace(/[ʻʼ‘’`']/g, '');
  const sizes = [...lower.matchAll(SIZE)].map((found) => found[1].replace(',', '.'));
  const rest = lower.replace(SIZE, ' ');
  return {
    words: rest.split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 1 && !MEASURES.has(word) && !/^\d+$/.test(word)),
    sizes,
    grades: (rest.match(/(?<![\p{L}\d])\d+(?:[.,]\d+)?(?![\p{L}\d])/gu) ?? []).map((grade) => grade.replace(',', '.')),
  };
}

/**
 * Harmonic mean of "how much of the seller's name is in the candidate" and the reverse. Zero when the
 * two name different grades, or share a single word without being the same name: a meat grinder is
 * not meat.
 */
function fit(query: Parsed, candidate: Parsed): number {
  if (query.words.length === 0 || candidate.words.length === 0) return 0;
  const common = query.words.filter((word) => candidate.words.includes(word)).length;
  if (common === 0) return 0;
  if (query.grades.length > 0 && candidate.grades.length > 0 && query.grades.join(' ') !== candidate.grades.join(' ')) return 0;
  const precision = common / query.words.length;
  const recall = common / candidate.words.length;
  if (common < 2 && (precision < 1 || recall < 1)) return 0;
  return (2 * precision * recall) / (precision + recall);
}

/**
 * The monitored product a seller's product most likely is, or null when nothing fits well or several
 * different products fit equally (then the seller picks one). Sizes do not count as words: "shakar"
 * and "Shakar 1 kg" are the same product. Between packs of one product ("Shakar 1 kg", "Shakar 50 kg")
 * the one whose size the seller named wins, otherwise the first in the catalogue.
 */
export function matchBenchmark(name: string, catalogue: Array<{ id: string; names: string[] }>): { id: string; score: number } | null {
  const query = parse(name);
  let best: Array<{ id: string; score: number; key: string; sizes: string[] }> = [];
  for (const entry of catalogue) {
    const scored = entry.names.map((candidate) => parsed(candidate)).map((candidate) => ({ candidate, score: fit(query, candidate) })).sort((a, b) => b.score - a.score)[0];
    if (!scored || scored.score < GOOD_ENOUGH) continue;
    const row = { id: entry.id, score: scored.score, key: [...scored.candidate.words].sort().join(' '), sizes: scored.candidate.sizes };
    if (best.length === 0 || row.score > best[0].score + 1e-9) best = [row];
    else if (Math.abs(row.score - best[0].score) <= 1e-9) best.push(row);
  }
  if (best.length === 0 || best.some((row) => row.key !== best[0].key)) return null;
  const sized = query.sizes.length ? best.find((row) => row.sizes.join(' ') === query.sizes.join(' ')) : undefined;
  const chosen = sized ?? best[0];
  return { id: chosen.id, score: chosen.score };
}

/** Catalogue names are parsed once: the catalogue is matched against for every product. */
const cache = new Map<string, Parsed>();
function parsed(name: string): Parsed {
  let hit = cache.get(name);
  if (!hit) {
    if (cache.size > 5000) cache.clear();
    cache.set(name, (hit = parse(name)));
  }
  return hit;
}

const plainWords = (text: string) => text.toLowerCase().replace(/[‘’ʻʼ`´]/g, "'").split(/[^\p{L}\p{N}']+/u).filter(Boolean);

/**
 * The monitored products a general name covers: "non" is every kind of bread whose name has the word
 * (tandir non, obi non, ...), in catalogue order. For the administrator's view only: a seller's own
 * comparison stays with matchBenchmark, which refuses to pick one kind for them.
 */
export function relatedBenchmarks(name: string, catalogue: Array<{ id: string; names: string[] }>): string[] {
  const query = plainWords(name);
  if (query.length === 0 || query.length > 3 || query.some((word) => word.length < 2)) return [];
  return catalogue.filter((entry) => entry.names.some((candidate) => { const words = plainWords(candidate); return query.every((word) => words.includes(word)); })).map((entry) => entry.id);
}
