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

  it('gives nothing rather than a guess when several products fit equally or none fits', () => {
    expect(match('non')).toBeNull();
    expect(match('Sement')).toBeNull();
    expect(match("iPhone 15 g'ilofi")).toBeNull();
    expect(match('')).toBeNull();
  });
});
