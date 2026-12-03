import { sameBrand, sameModel, withoutUsed } from './market.service';

describe('sameModel', () => {
  it('treats names that differ in a model number as different products', () => {
    expect(sameModel('samsung galaxy a55', 'samsung galaxy a35')).toBe(false);
    expect(sameModel('iphone 15', 'iphone 15 pro')).toBe(true);
    expect(sameModel('iphone 15', 'iphone')).toBe(false);
    expect(sameModel('coca-cola 1.5 l', 'coca-cola 1.5 l')).toBe(true);
  });

  it('does not restrict names without numbers', () => {
    expect(sameModel('tort', 'uy torti')).toBe(true);
  });
});

describe('withoutUsed', () => {
  const offers = (conditions: (string | null)[]) => conditions.map((condition, id) => ({ id, condition }));

  it('compares first-hand offers on their own when there are enough of them', () => {
    expect(withoutUsed(offers(['new', null, 'used', 'new', 'used'])).map((o) => o.id)).toEqual([0, 1, 3]);
  });

  it('keeps everything when first-hand offers alone would not make a market', () => {
    expect(withoutUsed(offers(['new', 'used', 'used', 'used']))).toHaveLength(4);
    expect(withoutUsed(offers(['used', 'used', 'used']))).toHaveLength(3);
  });
});

describe('sameBrand', () => {
  const offer = (brand: string | null, title = 'Muzlatgich', productKey = 'muzlatgich') => ({ brand, title, productKey });

  it('keeps every offer for a product without a brand', () => {
    expect(sameBrand(null, offer('LG'))).toBe(true);
  });

  it('keeps only the named brand, whatever the letter case or script of the label', () => {
    expect(sameBrand('Artel', offer('ARTEL'))).toBe(true);
    expect(sameBrand('Artel', offer('LG'))).toBe(false);
    expect(sameBrand('Artel', offer(null, 'Artel muzlatgich 2 kamerali'))).toBe(true);
  });

  it('keeps an offer that names no brand only when it was collected for exactly this product', () => {
    expect(sameBrand('Artel', offer(null, 'Muzlatgich', 'muzlatgich artel'), 'muzlatgich artel')).toBe(true);
    expect(sameBrand('Artel', offer(null, 'Muzlatgich', 'muzlatgich'), 'muzlatgich artel')).toBe(false);
  });
});
