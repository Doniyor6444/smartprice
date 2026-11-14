import { hasCyrillic, latinToCyrillic, normalizeName } from './translit';

describe('latinToCyrillic', () => {
  it.each([
    ['tort', 'торт'],
    ['somsa', 'сомса'],
    ["o'zbek", 'ўзбек'],
    ["g'isht", 'ғишт'],
    ['choynak', 'чойнак'],
    ['shakar', 'шакар'],
    ['erkaklar futbolkasi', 'эркаклар футболкаси'],
    ['Tort 1 kg', 'торт 1 кг'],
  ])('%s → %s', (latin, cyrillic) => {
    expect(latinToCyrillic(latin)).toBe(cyrillic);
  });
});

describe('normalizeName', () => {
  it('lower-cases and strips punctuation', () => {
    expect(normalizeName('  Uy sharoitida TORT, 1 kg!  ')).toBe('uy sharoitida tort 1 kg');
    expect(normalizeName('Oʻzbek-palov')).toBe("o'zbek palov");
  });
});

describe('hasCyrillic', () => {
  it('detects Cyrillic text', () => {
    expect(hasCyrillic('торт')).toBe(true);
    expect(hasCyrillic('tort')).toBe(false);
  });
});
