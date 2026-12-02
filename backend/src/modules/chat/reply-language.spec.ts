import { addressesSeller } from './reply-language';

describe('telling a reply to the seller from the model thinking aloud', () => {
  it('rejects English narration about the seller, in every interface language', () => {
    const narration = "The user gave a flour cost directly: 250 g at 7500 so'm per kg is 1875 so'm per loaf. I'll record it as a material cost.";
    expect(addressesSeller(narration, 'uz')).toBe(false);
    expect(addressesSeller(narration, 'ru')).toBe(false);
    expect(addressesSeller(narration, 'uz-Cyrl')).toBe(false);
    expect(addressesSeller('I need to save this and then ask about packaging.', 'uz')).toBe(false);
  });

  it('accepts a reply in the seller\'s language, with numbers, units and brand names in it', () => {
    expect(addressesSeller("Yozib oldim: un — 1 875 so'm (250 g × 7 500). Endi qadoqlash uchun necha so'm ketadi?", 'uz')).toBe(true);
    expect(addressesSeller("Samsung Galaxy A55 uchun the best narx 3 500 000 so'm atrofida.", 'uz')).toBe(true);
    expect(addressesSeller('Записал: мука — 1 875 сум. Сколько уходит на упаковку?', 'ru')).toBe(true);
    expect(addressesSeller('Ёзиб олдим: ун — 1 875 сўм. iPhone 15 учун қадоқ неча сўм?', 'uz-Cyrl')).toBe(true);
  });

  it('rejects Latin text for a Cyrillic interface and Cyrillic text for the Latin one', () => {
    expect(addressesSeller("Yozib oldim, endi qadoqlash uchun necha so'm ketadi?", 'ru')).toBe(false);
    expect(addressesSeller('Записал, сколько уходит на упаковку?', 'uz')).toBe(false);
  });

  it('accepts text with no letters at all', () => {
    expect(addressesSeller('1 875', 'uz')).toBe(true);
  });
});
