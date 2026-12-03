import { loadCatalogue } from '../monitoring/mock-market';
import { matchBenchmark } from './benchmark-match';

const catalogue = loadCatalogue('data').products.map((p) => ({ id: p.id, names: [p.name.uz, p.name['uz-Cyrl'], p.name.ru] }));
const match = (name: string) => matchBenchmark(name, catalogue)?.id ?? null;

describe('matching a seller\'s product to the monitored catalogue', () => {
  it('finds the product by its name in any of the three languages', () => {
    expect(match('Tandir non')).toBe('tandir-non');
    expect(match('тандир нон')).toBe('tandir-non');
    expect(match('Самса с мясом')).toBe('somsa-goshtli');
    expect(match("Somsa go'shtli")).toBe('somsa-goshtli');
  });

  it('ignores sizes and units the seller left out or added', () => {
    expect(match('shakar')).toBe('shakar-1-kg');
    expect(match('Kartoshka 5 kg')).toBe('kartoshka-1-kg');
    expect(match('Shakar 50 kg')).toBe('shakar-50-kg');
    expect(match('Sement M400')).toBe('sement-m400-50-kg');
  });

  it('does not take one shared word, or another grade of the product, for a match', () => {
    // A meat grinder is not meat, a stove is not gas, tomato paste is not tomatoes.
    for (const name of ["Go'sht", 'Gaz', 'Sut kukuni', 'Pomidor pastasi', 'Limon choy', 'Tuxum kukuni']) expect([name, match(name)]).toEqual([name, null]);
    expect(match('AI-92 benzin')).toBe('benzin-ai-92-1-litr');
    expect(match('AI-98 benzin')).toBeNull();
    expect(match('Benzin AI-92 20 litr')).toBe('benzin-ai-92-1-litr');
  });

  it('gives nothing rather than a guess when several products fit equally or none fits', () => {
    expect(match('non')).toBeNull();
    expect(match('Sement')).toBeNull();
    expect(match("iPhone 15 g'ilofi")).toBeNull();
    expect(match('')).toBeNull();
  });
});
