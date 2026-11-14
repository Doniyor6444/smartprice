import { parsePrice, toSom } from './price-parser';

describe('parsePrice', () => {
  const cases: [string, number, 'UZS' | 'USD'][] = [
    ['120 ming', 120_000, 'UZS'],
    ['120 минг', 120_000, 'UZS'],
    ['120 тыс', 120_000, 'UZS'],
    ['цена 180 тысяч сум', 180_000, 'UZS'],
    ["120.000 so'm", 120_000, 'UZS'],
    ['120 000 сум', 120_000, 'UZS'],
    ['120,000 UZS', 120_000, 'UZS'],
    ['1.2 mln', 1_200_000, 'UZS'],
    ['1,5 млн сум', 1_500_000, 'UZS'],
    ['$10', 10, 'USD'],
    ['10 у.е.', 10, 'USD'],
    ['10$', 10, 'USD'],
    ['▪️ЦЕНА: 19,50$', 19.5, 'USD'],
    ['💵 Narxi — $799', 799, 'USD'],
    ['Narhi 225$', 225, 'USD'],
    ['$1,200', 1200, 'USD'],
    ['Narx: 510.000 so’m', 510_000, 'UZS'],
    ['1 kg — 195.000so\'m', 195_000, 'UZS'],
    ['Narxi: 190 000 soʻm.', 190_000, 'UZS'],
    ['0,5 л — 75 000 сўм', 75_000, 'UZS'],
    ['Narxi 7 ming', 7000, 'UZS'],
    ['Narxi 4 mingdan', 4000, 'UZS'],
    ['150ming', 150_000, 'UZS'],
    ['150k', 150_000, 'UZS'],
    ['РАЗМЕРИ 190.000 МИНГ ДАН', 190_000, 'UZS'],
    ['50 litr — bor-yo‘g‘i 1.180.000 ming soʻm', 1_180_000, 'UZS'],
    ['radiator atiga 1mln soʻm', 1_000_000, 'UZS'],
    ['Цена: 4 704 000 сум/упак.', 4_704_000, 'UZS'],
    ['Narxi: 150 000', 150_000, 'UZS'],
    ['1.250 mln', 1_250_000, 'UZS'],
    ['120000000 so\'m', 120_000_000, 'UZS'],
    ['2 500 000 сумов', 2_500_000, 'UZS'],
  ];

  it.each(cases)('%s -> %d %s', (text, price, currency) => {
    expect(parsePrice(text)).toEqual({ price, currency });
  });

  const nulls = [
    '',
    'narxi kelishiladi',
    'договорная',
    'Договорная, тел: 90 123 45 67',
    '+998 90 123 45 67',
    '+998901234567',
    'Tel: 998901234567',
    '901234567',
    'Murojaat uchun: (93) 166-31-31',
    'Yangi tort, juda mazali, buyurtma bering',
    '12.05.2024 kuni ochilamiz',
    'Ish vaqti 09:00 - 18:00',
    '2 somsa va 3 сумки',
    'Razmer 46-48-50-52, pachkada 10 ta',
    "0 so'm — boshlang'ich to'lov",
  ];

  it.each(nulls)('returns null for %j', (text) => {
    expect(parsePrice(text)).toBeNull();
  });

  it('prefers the number next to a currency word over other numbers', () => {
    expect(parsePrice("Samsung A54 8/256, 5000 mAh, narxi 3 200 000 so'm")).toEqual({
      price: 3_200_000,
      currency: 'UZS',
    });
    expect(parsePrice('Razmer 52-54-56-58 Narxi 120 ming pachka Dona 130')).toEqual({
      price: 120_000,
      currency: 'UZS',
    });
  });

  it('prefers an explicit currency over a bare multiplier', () => {
    expect(parsePrice("5 ming dona sotildi! Narxi 85 000 so'm")).toEqual({ price: 85_000, currency: 'UZS' });
  });

  it('ignores phone numbers and dates around the price', () => {
    expect(parsePrice("Tort 1 kg 120 000 so'm. Tel: +998 90 123 45 67, 12.05.2024 gacha")).toEqual({
      price: 120_000,
      currency: 'UZS',
    });
    expect(parsePrice('Tel 901234567. Цена 250 тыс')).toEqual({ price: 250_000, currency: 'UZS' });
  });

  it('takes the new price when an old one is struck through before it', () => {
    expect(parsePrice('➡ Hozir 9 000 7 500 so’mga xarid qiling')).toEqual({ price: 7500, currency: 'UZS' });
  });

  it('takes the first price when both so\'m and dollars are given', () => {
    expect(parsePrice('142.000 sum (15$ ORIGINAL)')).toEqual({ price: 142_000, currency: 'UZS' });
  });

  it('handles multi-line messages', () => {
    expect(parsePrice('Futbolka shortik\nYoshi 3-4 yosh\nPachkada 10 ta\nNarxi 17 ming')).toEqual({
      price: 17_000,
      currency: 'UZS',
    });
  });
});

describe('toSom', () => {
  it('keeps so\'m as is', () => {
    expect(toSom(120_000, 'UZS', 12_100)).toBe(120_000);
  });
  it('converts dollars with the given rate', () => {
    expect(toSom(10, 'USD', 12_100)).toBe(121_000);
    expect(toSom(19.5, 'USD', 12_100)).toBe(235_950);
  });
});
