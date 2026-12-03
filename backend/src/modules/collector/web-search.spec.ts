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

  it('drops offers without a usable price or title, and accepts any site when the search reported no sources', () => {
    expect(toListings([offer({ price: 0 }), offer({ title: '  ' })], sources, 12_800)).toEqual([]);
    expect(toListings([offer({ url: 'https://any.uz/x' })], [], 12_800)).toHaveLength(1);
  });
});
