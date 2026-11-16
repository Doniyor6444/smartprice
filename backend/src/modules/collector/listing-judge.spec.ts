import { judgeByRules, worthReading } from './listing-judge';
import type { RawListing } from './types';

const offer = (title: string, text = ''): RawListing => ({ sourceType: 'site', sourceName: 'OLX', shopName: 'Sotuvchi', title, text, url: `https://example.uz/${encodeURIComponent(title)}` });
const target = { name: 'non', normalizedName: 'non', unit: null, searchQueries: ['non', 'лепешка'] };

describe('worthReading', () => {
  it('keeps offers that name the product in the title or the first lines, in either script or language', () => {
    const kept = worthReading(target, [
      offer('Issiq non, tandirdan'),
      offer('Нон сотилади'),
      offer('Свежие лепешки с доставкой'),
      offer('Yangi mahsulot', 'Bugun tandir non pishirdik, narxi 4000'),
    ]);
    expect(kept).toHaveLength(4);
  });

  it('drops offers that never name the product near the top', () => {
    const farDown = `${'Biz haqimizda uzun matn. '.repeat(12)}non ham bor`;
    expect(worthReading(target, [offer('Gilam sotiladi', 'Yangi gilam, arzon'), offer('Do\'kon yangiliklari', farDown)])).toEqual([]);
  });

  it('lets everything through when the product name gives nothing to look for', () => {
    const offers = [offer('Gilam sotiladi')];
    expect(worthReading({ name: 'tv', normalizedName: 'tv', unit: null }, offers)).toEqual(offers);
  });
});

describe('judgeByRules', () => {
  it('reads the price and keeps only offers that name the product', () => {
    const judged = judgeByRules({ name: 'tort', normalizedName: 'tort', unit: null }, [offer('Tort buyurtma', 'Narxi 150 000 so\'m'), offer('Gilam', 'Narxi 900 000 so\'m')], 12_800);
    expect(judged.map((j) => [j.title, j.price, j.verified])).toEqual([['Tort buyurtma', 150_000, false]]);
  });
});
