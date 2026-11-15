import { sameModel, withoutUsed } from './market.service';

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
