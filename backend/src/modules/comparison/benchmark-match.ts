/** Words that describe a size, not a product. */
const MEASURES = new Set(['kg', 'g', 'gr', 'gramm', 'litr', 'l', 'ml', 'dona', 'm', 'm2', 'm3', 'sm', 'mm', 'qop', 'кг', 'г', 'гр', 'грамм', 'литр', 'л', 'мл', 'дона', 'м', 'м2', 'м3', 'см', 'мм', 'қоп', 'шт', 'штук', 'мешок']);
/** How well a name must fit before it is offered as the benchmark. */
const GOOD_ENOUGH = 0.65;

function words(name: string): string[] {
  return name
    .toLowerCase()
    .replace(/[ʻʼ‘’`']/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length > 1 && !MEASURES.has(word) && !/^\d+$/.test(word));
}

/** Harmonic mean of "how much of the seller's name is in the candidate" and the reverse. */
function fit(query: string[], candidate: string[]): number {
  if (query.length === 0 || candidate.length === 0) return 0;
  const common = query.filter((word) => candidate.includes(word)).length;
  if (common === 0) return 0;
  const precision = common / query.length;
  const recall = common / candidate.length;
  return (2 * precision * recall) / (precision + recall);
}

const numbers = (name: string) => name.match(/\d+/g) ?? [];

/**
 * The monitored product a seller's product most likely is, or null when nothing fits well or several
 * different products fit equally (then the seller picks one). Sizes do not count as words: "shakar"
 * and "Shakar 1 kg" are the same product. Between packs of one product ("Shakar 1 kg", "Shakar 50 kg")
 * the one whose size the seller named wins, otherwise the first in the catalogue.
 */
export function matchBenchmark(name: string, catalogue: Array<{ id: string; names: string[] }>): { id: string; score: number } | null {
  const query = words(name);
  const asked = numbers(name);
  let best: Array<{ id: string; score: number; key: string; sizes: string[] }> = [];
  for (const entry of catalogue) {
    const scored = entry.names.map((candidate) => ({ candidate, score: fit(query, words(candidate)) })).sort((a, b) => b.score - a.score)[0];
    if (!scored || scored.score < GOOD_ENOUGH) continue;
    const row = { id: entry.id, score: scored.score, key: words(scored.candidate).sort().join(' '), sizes: numbers(scored.candidate) };
    if (best.length === 0 || row.score > best[0].score + 1e-9) best = [row];
    else if (Math.abs(row.score - best[0].score) <= 1e-9) best.push(row);
  }
  if (best.length === 0 || best.some((row) => row.key !== best[0].key)) return null;
  const sized = asked.length ? best.find((row) => row.sizes.length === asked.length && row.sizes.every((size, i) => size === asked[i])) : undefined;
  const chosen = sized ?? best[0];
  return { id: chosen.id, score: chosen.score };
}
