import { tracksProduct } from './reference.service';

describe('tracksProduct', () => {
  it('matches a product the statistics committee tracks, give or take an ending', () => {
    expect(tracksProduct('guruch', 'Guruch')).toBe(true);
    expect(tracksProduct('non', "1-navli bug'doy unidan non")).toBe(true);
    expect(tracksProduct('un', "Birinchi navli bug'doy uni")).toBe(true);
    expect(tracksProduct('tuxum', 'Tuxum, 10 donasi')).toBe(true);
    expect(tracksProduct("mol go'shti", "Mol go'shti")).toBe(true);
    expect(tracksProduct('baliq', 'Turli baliqlar')).toBe(true);
    expect(tracksProduct('sut', "Yangi sog'ilgan sut")).toBe(true);
  });

  it('does not match a different or a more specific product', () => {
    expect(tracksProduct('tort', 'Shakar')).toBe(false);
    expect(tracksProduct('un', "Kungaboqar yog'i, 1 litr")).toBe(false);
    expect(tracksProduct('un', "1-navli bug'doy unidan non")).toBe(false);
    expect(tracksProduct('qizil olma', 'Olma')).toBe(false);
    expect(tracksProduct('olma sharbati', 'Olma')).toBe(false);
    expect(tracksProduct("tovuq go'shti", "Mol go'shti")).toBe(false);
    expect(tracksProduct('iphone 15', 'AI-95')).toBe(false);
    expect(tracksProduct('', 'Guruch')).toBe(false);
  });
});
