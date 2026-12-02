import { normalizeStir } from './stir';

describe('normalizeStir', () => {
  it('accepts nine digits however they are spaced', () => {
    expect(normalizeStir('305109680')).toBe('305109680');
    expect(normalizeStir('305 109 680')).toBe('305109680');
    expect(normalizeStir(' 305-109-680 ')).toBe('305109680');
  });

  it('keeps a leading zero', () => {
    expect(normalizeStir('012345678')).toBe('012345678');
  });

  it.each(['12345678', '1234567890', '30510968a', '', '   '])('refuses %p', (input) => {
    expect(() => normalizeStir(input)).toThrow(expect.objectContaining({ code: 'STIR_INVALID', status: 400 }));
  });
});
