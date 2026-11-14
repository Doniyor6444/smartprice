import { cheaperThanPercent, computeStats, dedupeOffers, positionOf, rankOf, removeOutliers, withinCostBand } from './stats';

const offer = (id: string, shopName: string, price: number, url = `https://x/${id}`) => ({ id, shopName, price, url });

describe('dedupeOffers', () => {
  it('drops the same link and the same shop quoting the same price', () => {
    const result = dedupeOffers([
      offer('1', 'Shirin', 120_000),
      offer('2', 'Shirin', 120_000), // repost
      offer('3', 'shirin ', 130_000), // same shop, different product size
      offer('4', 'Boshqa', 120_000),
      offer('5', 'Yana', 150_000, 'https://x/4'), // duplicate link
    ]);
    expect(result.map((o) => o.id)).toEqual(['1', '3', '4']);
  });
});

describe('removeOutliers', () => {
  it('keeps small samples untouched', () => {
    const offers = [1, 2, 3, 1_000_000].map((price) => ({ price }));
    expect(removeOutliers(offers)).toHaveLength(4);
  });

  it('drops prices far from the bulk of the market', () => {
    const offers = [5_000, 110_000, 120_000, 130_000, 140_000, 150_000, 160_000, 5_000_000].map((price) => ({ price }));
    expect(removeOutliers(offers).map((o) => o.price)).toEqual([110_000, 120_000, 130_000, 140_000, 150_000, 160_000]);
  });

  it('keeps everything when all prices are equal', () => {
    const offers = Array.from({ length: 6 }, () => ({ price: 100_000 }));
    expect(removeOutliers(offers)).toHaveLength(6);
  });
});

describe('computeStats', () => {
  it('returns null for an empty market', () => {
    expect(computeStats([])).toBeNull();
  });

  it('computes min, median, average and max', () => {
    expect(computeStats([150_000, 110_000, 220_000, 130_000])).toEqual({ min: 110_000, median: 140_000, average: 152_500, max: 220_000, count: 4 });
  });

  it('handles a single price', () => {
    expect(computeStats([99_000])).toEqual({ min: 99_000, median: 99_000, average: 99_000, max: 99_000, count: 1 });
  });
});

describe('position, rank and share', () => {
  const prices = [110_000, 130_000, 150_000, 170_000, 220_000];
  const stats = computeStats(prices)!;

  it.each([
    [100_000, 'below_min'],
    [120_000, 'below_average'],
    [150_000, 'average'],
    [155_000, 'average'],
    [180_000, 'above_average'],
    [230_000, 'above_max'],
  ] as const)('%d is %s', (price, expected) => {
    expect(positionOf(price, stats)).toBe(expected);
  });

  it('counts the share of competitors who charge more', () => {
    expect(cheaperThanPercent(100_000, prices)).toBe(100);
    expect(cheaperThanPercent(150_000, prices)).toBe(40);
    expect(cheaperThanPercent(999_000, prices)).toBe(0);
    expect(cheaperThanPercent(1, [])).toBe(0);
  });

  it('ranks a price among the offers', () => {
    expect(rankOf(100_000, prices)).toBe(1);
    expect(rankOf(145_000, prices)).toBe(3);
    expect(rankOf(999_000, prices)).toBe(6);
  });
});

describe('withinCostBand', () => {
  // Real result of searching "somsa": two offers of the food, the rest ovens and a bakery for rent.
  const somsa = [1_500, 12_000, 15_000, 150_000, 620_000, 1_000_000, 4_811_440].map((price) => ({ price }));

  it('keeps only offers within ten times the unit cost, either way', () => {
    expect(withinCostBand(somsa, 6_667).map((o) => o.price)).toEqual([1_500, 12_000, 15_000]);
    expect(withinCostBand([{ price: 500 }, { price: 6_000 }], 6_667).map((o) => o.price)).toEqual([6_000]);
  });

  it('keeps the boundaries', () => {
    expect(withinCostBand([{ price: 1_000 }, { price: 100_000 }], 10_000)).toHaveLength(2);
  });

  it('leaves the offers alone when the unit cost is not known yet', () => {
    expect(withinCostBand(somsa, null)).toHaveLength(somsa.length);
    expect(withinCostBand(somsa, 0)).toHaveLength(somsa.length);
  });
});
