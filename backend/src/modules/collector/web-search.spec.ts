import { toListings } from './web-search';

describe('toListings', () => {
  const sources = [{ url: 'https://www.asaxiy.uz/product/1', title: '' }, { url: 'https://olx.uz/list/q-a55/', title: '' }];
  const offer = (extra: object) => ({ title: 'Samsung A55', shop: 'Asaxiy', price: 4_800_000, currency: 'UZS' as const, url: 'https://asaxiy.uz/product/1', ...extra });

  it('keeps offers from sites the search returned and drops invented links', () => {
    const listings = toListings([offer({}), offer({ url: 'https://made-up.uz/a55' }), offer({ url: 'not a link' }), offer({ url: 'javascript:alert(1)' })], sources, 12_800);
    expect(listings.map((l) => l.url)).toEqual(['https://asaxiy.uz/product/1']);
    expect(listings[0]).toMatchObject({ sourceType: 'site', sourceName: 'asaxiy.uz', shopName: 'Asaxiy', price: 4_800_000 });
  });

  it("converts dollars to so'm and puts the note into the text the judge reads", () => {
    const [listing] = toListings([offer({ price: 400, currency: 'USD', note: 'ishlatilgan, 8/256' })], sources, 12_800);
    expect(listing.price).toBe(5_120_000);
    expect(listing.text).toBe('Samsung A55. ishlatilgan, 8/256');
  });

  it('gives several offers from one results page distinct links', () => {
    const page = 'https://olx.uz/list/q-a55/';
    const listings = toListings([offer({ url: page, shop: '' }), offer({ url: page, price: 2_000_000 }), offer({ url: page, price: 2_100_000 })], sources, 12_800);
    expect(listings.map((l) => l.url)).toEqual([page, `${page}#offer-2`, `${page}#offer-3`]);
    expect(listings[0].shopName).toBe('olx.uz');
  });

  it('keeps only prices that stand in the search result itself when the results came with their text', () => {
    const read = [
      { url: 'https://asaxiy.uz/product/1', title: 'Samsung A55', snippet: "Samsung Galaxy A55 8/256 — 4 800 000 so'm, muddatli to'lov" },
      { url: 'https://olx.uz/list/q-a55/', title: 'A55 400$', snippet: 'Yangi, karobka' },
    ];
    const listings = toListings(
      [offer({}), offer({ price: 3_900_000 }), offer({ url: 'https://olx.uz/list/q-a55/', price: 400, currency: 'USD' }), offer({ url: 'https://olx.uz/list/q-a55/', price: 350, currency: 'USD' })],
      read,
      12_800,
    );
    // 3 900 000 and 350 are nowhere in the results: a small model made them up.
    expect(listings.map((l) => l.price)).toEqual([4_800_000, 5_120_000]);
  });

  it('takes the currency from the search text, not from a small model that calls so\'m dollars', () => {
    const read = [
      { url: 'https://uzum.uz/shakar', title: 'Сахар 1 кг', snippet: 'Сахар песок 1 кг. Цена 12 990 сум' },
      { url: 'https://olx.uz/a55', title: 'Samsung A55', snippet: 'Narxi: 400$ yoki 380 у.е. kelishamiz' },
      { url: 'https://flagma.uz/s', title: 'Сахар 56 р с доставкой', snippet: 'оптом' },
    ];
    const of = (url: string, price: number, currency: 'UZS' | 'USD') => ({ title: 'x', shop: '', price, currency, url });
    const listings = toListings([of('https://uzum.uz/shakar', 12_990, 'USD'), of('https://olx.uz/a55', 400, 'UZS'), of('https://olx.uz/a55', 380, 'USD'), of('https://flagma.uz/s', 56, 'USD')], read, 12_800);
    // 12 990 is so'm, 400$ and 380 у.е. are dollars, and 56 of some other currency is no price in so'm at all.
    expect(listings.map((l) => l.price)).toEqual([12_990, 5_120_000, 4_864_000]);
  });

  it('reads a price only where it stands as a whole number in the very result it came from', () => {
    const read = [
      { url: 'https://olx.uz/a', title: 'iPhone 2026', snippet: "Narxi 1 400 000 so'm, tel +998901234567" },
      { url: 'https://olx.uz/b', title: 'Telefon', snippet: 'Narxi 400$' },
      { url: 'https://uzum.uz/c', title: 'Choy', snippet: 'Narxi 45 000 yetkazib berish bepul' },
      { url: 'https://uzum.uz/d', title: 'Noutbuk', snippet: "12 500 000 so'm" },
      { url: 'https://asaxiy.uz/e', title: 'Planshet', snippet: '400 AQSH dollari yoki USD 380, 350 долл. США' },
    ];
    const of = (url: string, price: number, currency: 'UZS' | 'USD' = 'UZS') => ({ title: 'x', shop: '', price, currency, url });
    const prices = (offers: ReturnType<typeof of>[]) => toListings(offers, read, 12_800).map((l) => l.price);
    // "yetkazib" is not "y.e.": 45 000 is so'm.
    expect(prices([of('https://uzum.uz/c', 45_000, 'USD')])).toEqual([45_000]);
    // The price is looked for in its own result, not in a neighbour on the same site.
    expect(prices([of('https://olx.uz/b', 400, 'USD')])).toEqual([5_120_000]);
    // Dollars written out in words.
    expect(prices([of('https://asaxiy.uz/e', 400), of('https://asaxiy.uz/e', 380), of('https://asaxiy.uz/e', 350)])).toEqual([5_120_000, 4_864_000, 4_480_000]);
    // A piece of a bigger number, a year in a title and a phone number are not prices.
    expect(prices([of('https://uzum.uz/d', 500), of('https://uzum.uz/d', 12_500), of('https://olx.uz/a', 2026), of('https://olx.uz/a', 901_234_567), of('https://olx.uz/a', 400_000)])).toEqual([]);
    expect(prices([of('https://olx.uz/a', 1_400_000), of('https://uzum.uz/d', 12_500_000)])).toEqual([1_400_000, 12_500_000]);
  });

  it('drops offers without a usable price or title, and accepts any site when the search reported no sources', () => {
    expect(toListings([offer({ price: 0 }), offer({ title: '  ' })], sources, 12_800)).toEqual([]);
    expect(toListings([offer({ url: 'https://any.uz/x' })], [], 12_800)).toHaveLength(1);
  });
});
