import { calculate } from '../calculation/calculation';
import { computeStats } from '../market/stats';
import { recommend } from './recommendation';

const rates = { taxPercent: 0, commissionPercent: 0, defectPercent: 0 };
const calcFor = (unitCost: number) => calculate([{ category: 'material', type: 'variable', amount: unitCost, per: 'unit' }], 60, rates);
const marketOf = (prices: number[]) => ({ stats: computeStats(prices)!, prices });

describe('recommend', () => {
  const prices = [110_000, 130_000, 150_000, 170_000, 220_000];

  it('recommends just under the market median when that is profitable', () => {
    const result = recommend(calcFor(100_000), marketOf(prices));
    expect(result.price).toBe(146_000); // 150 000 × 0.97 = 145 500 → 146 000
    expect(result.costAboveMarket).toBe(false);
    expect(result.scenarios.map((s) => s.key)).toEqual(['SCENARIO_CHEAP', 'SCENARIO_RECOMMENDED', 'SCENARIO_MARKET', 'SCENARIO_PREMIUM']);
    expect(result.scenarios.map((s) => s.price)).toEqual([130_000, 146_000, 150_000, 185_000]);
  });

  it('reports profit and market share for every scenario', () => {
    const recommended = recommend(calcFor(100_000), marketOf(prices)).scenarios[1];
    expect(recommended.profitPerUnit).toBe(46_000);
    expect(recommended.profitPerMonth).toBe(46_000 * 60);
    expect(recommended.cheaperThanPercent).toBe(60);
  });

  it('never recommends below the cost floor, and says the cost is above the market', () => {
    const result = recommend(calcFor(200_000), marketOf(prices));
    expect(result.price).toBe(223_000); // 200 000 / 0.9 = 222 223 → 223 000
    expect(result.costAboveMarket).toBe(true);
    expect(result.scenarios.every((s) => s.key === 'SCENARIO_RECOMMENDED' || s.price !== result.price)).toBe(true);
    expect(result.scenarios.find((s) => s.key === 'SCENARIO_RECOMMENDED')!.isLoss).toBe(false);
  });

  it('falls back to cost-plus margins when there is no market data', () => {
    const result = recommend(calcFor(75_000), null);
    expect(result.price).toBe(100_000); // 75 000 / 0.75
    expect(result.costAboveMarket).toBe(false);
    expect(result.scenarios.map((s) => s.key)).toEqual(['SCENARIO_CHEAP', 'SCENARIO_RECOMMENDED', 'SCENARIO_PREMIUM']);
    expect(result.scenarios.every((s) => s.cheaperThanPercent === null)).toBe(true);
  });

  it('merges scenarios that land on the same price', () => {
    const result = recommend(calcFor(100_000), marketOf([150_000, 150_000, 150_000]));
    const allPrices = result.scenarios.map((s) => s.price);
    expect(new Set(allPrices).size).toBe(allPrices.length);
    expect(result.scenarios.map((s) => s.key)).toEqual(['SCENARIO_RECOMMENDED', 'SCENARIO_MARKET']);
  });
});
