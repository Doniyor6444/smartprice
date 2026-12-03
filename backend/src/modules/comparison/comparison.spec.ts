import { calculate } from '../calculation/calculation';
import { costStructure, LegalCostInput } from '../legal/cost-structure';
import { computeStats } from '../market/stats';
import { buildComparison } from './comparison';

const NO_RATES = { taxPercent: 0, commissionPercent: 0, defectPercent: 0 };
const costs: LegalCostInput[] = [{ name: 'Xomashyo', category: 'material', type: 'variable', amount: 8000, per: 'unit' }];
const calc = calculate(costs, 1000, NO_RATES);
const structure = costStructure(costs, 1000, NO_RATES);
const prices = [9000, 9500, 10_000, 11_000, 12_000];
const market = { stats: computeStats(prices)!, prices };
const base = { calc, structure, market, official: null, monopolist: false };
const row = (c: NonNullable<ReturnType<typeof buildComparison>>, key: string) => c.rows.find((r) => r.key === key);

describe('comparing a seller\'s price with the market and the official price', () => {
  it('lays out the prices worth looking at, cheapest first, each with its margin and its distance from the market', () => {
    const c = buildComparison(base)!;
    expect(c.breakEvenPrice).toBe(8000);
    expect(c.rows.map((r) => [r.key, r.price])).toEqual([
      ['BREAK_EVEN', 8000],
      ['SCENARIO_CHEAP', 9500],
      ['SCENARIO_RECOMMENDED', 9700],
      ['SCENARIO_MARKET', 10_000],
      ['SCENARIO_PREMIUM', 11_000],
    ]);
    expect(row(c, 'BREAK_EVEN')).toMatchObject({ profitPerUnit: 0, marginPercent: 0, isLoss: false, vsMarketPercent: -20 });
    expect(row(c, 'SCENARIO_RECOMMENDED')).toMatchObject({ profitPerUnit: 1700, marginPercent: 17.5, profitPerMonth: 1_700_000, vsMarketPercent: -3, vsOfficialPercent: null, profitabilityPercent: 21.3 });
    expect(c.recommendation).toMatchObject({ price: 9700, basis: 'market', marginPercent: 17.5, profitPerUnit: 1700 });
  });

  it('adds the official price as a row and measures every price against it', () => {
    const c = buildComparison({ ...base, official: { price: 10_500, basis: 'statistics' } })!;
    expect(row(c, 'OFFICIAL')).toMatchObject({ price: 10_500, profitPerUnit: 2500, vsOfficialPercent: 0 });
    expect(row(c, 'SCENARIO_RECOMMENDED')!.vsOfficialPercent).toBe(-7.6);
  });

  it('draws the profit curve from loss to profit across the break-even price', () => {
    const c = buildComparison(base)!;
    expect(c.curve.length).toBeGreaterThanOrEqual(10);
    expect(c.curve.map((p) => p.price)).toEqual([...c.curve.map((p) => p.price)].sort((a, b) => a - b));
    expect(c.curve[0]).toMatchObject({ isLoss: true });
    expect(c.curve.at(-1)!.isLoss).toBe(false);
    expect(c.curve.at(-1)!.price).toBeGreaterThanOrEqual(12_000);
    for (const point of c.curve) expect(point.profitPerUnit).toBe(point.price - 8000);
  });

  it('prices from costs alone when there is no market to compare with', () => {
    const c = buildComparison({ ...base, market: null })!;
    expect(c.recommendation).toMatchObject({ basis: 'cost', price: 11_000 });
    expect(c.rows.every((r) => r.vsMarketPercent === null)).toBe(true);
  });

  it('gives a monopolist the tariff as the price and offers nothing above it', () => {
    const capped = buildComparison({ ...base, monopolist: true, official: { price: 9000, basis: 'tariff' } })!;
    expect(capped.recommendation).toMatchObject({ price: 9000, basis: 'tariff', profitPerUnit: 1000 });
    expect(row(capped, 'SCENARIO_RECOMMENDED')!.price).toBe(9000);
    expect(capped.legal.signals.map((s) => s.code)).toEqual(['LEGAL_DECLARATION_REQUIRED']);
    expect(capped.costAboveTariff).toBe(false);
    expect(Math.max(...capped.rows.map((r) => r.price))).toBe(9000);
    // Even where costs alone would suggest less, the tariff is what is charged.
    expect(buildComparison({ ...base, market: null, monopolist: true, official: { price: 20_000, basis: 'tariff' } })!.recommendation).toMatchObject({ price: 20_000, basis: 'tariff' });

    const squeezed = buildComparison({ ...base, monopolist: true, official: { price: 7000, basis: 'tariff' } })!;
    expect(squeezed.recommendation).toMatchObject({ price: 7000, basis: 'tariff', isLoss: true });
    expect(squeezed.costAboveTariff).toBe(true);
    expect(squeezed.legal.signals.map((s) => s.code)).toContain('LEGAL_BELOW_COST');

    // The tariff binds the monopolist only: an ordinary seller keeps the market-based price.
    expect(buildComparison({ ...base, official: { price: 9000, basis: 'tariff' } })!.recommendation.price).toBe(9700);
  });

  it('has nothing to compare until some cost is known', () => {
    expect(buildComparison({ ...base, calc: calculate([], 1000, NO_RATES), structure: costStructure([], 1000, NO_RATES) })).toBeNull();
  });
});
