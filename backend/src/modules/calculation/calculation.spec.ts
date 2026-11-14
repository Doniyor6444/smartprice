import { AppError } from '../../common/errors';
import { calculate, checkPrice, CostInput, priceForMargin, Rates, roundToNicePrice } from './calculation';

const noRates: Rates = { taxPercent: 0, commissionPercent: 0, defectPercent: 0 };
const variable = (category: CostInput['category'], amount: number): CostInput => ({ category, type: 'variable', amount, per: 'unit' });
const fixed = (category: CostInput['category'], amount: number): CostInput => ({ category, type: 'fixed', amount, per: 'month' });

describe('calculate', () => {
  it('returns zero cost and a warning when there are no costs', () => {
    const calc = calculate([], 60, noRates);
    expect(calc.unitCost).toBe(0);
    expect(calc.breakdown).toEqual([]);
    expect(calc.warnings).toEqual(['NO_COSTS']);
  });

  it('adds per-unit variable costs', () => {
    const calc = calculate([variable('material', 45_000), variable('packaging', 6_000), variable('logistics', 12_000), variable('labor', 15_000)], 60, noRates);
    expect(calc.unitCost).toBe(78_000);
    expect(calc.variablePerUnit).toBe(78_000);
    expect(calc.fixedPerUnit).toBe(0);
    expect(calc.warnings).toEqual([]);
  });

  it('spreads monthly fixed costs over the monthly volume', () => {
    // 45 000 + (1 000 000 + 230 000) / 60 = 45 000 + 20 500
    const calc = calculate([variable('material', 45_000), fixed('rent', 1_000_000), fixed('utilities', 230_000)], 60, noRates);
    expect(calc.fixedPerMonth).toBe(1_230_000);
    expect(calc.fixedPerUnit).toBe(20_500);
    expect(calc.unitCost).toBe(65_500);
  });

  it('spreads a batch cost over the batch size', () => {
    // 300 000 per 50 units = 6 000 per unit
    const calc = calculate([{ category: 'logistics', type: 'variable', amount: 300_000, per: 'batch', batchSize: 50 }], 100, noRates);
    expect(calc.unitCost).toBe(6_000);
  });

  it('charges spoiled units to the units that sell', () => {
    // 90 000 / (1 - 0.10) = 100 000
    const calc = calculate([variable('material', 90_000)], 10, { ...noRates, defectPercent: 10 });
    expect(calc.variablePerUnit).toBe(100_000);
    expect(calc.unitCost).toBe(100_000);
  });

  it('does not apply the defect rate to fixed costs', () => {
    // 50 000 / 0.5 + 100 000 / 10 = 110 000
    const calc = calculate([variable('material', 50_000), fixed('rent', 100_000)], 10, { ...noRates, defectPercent: 50 });
    expect(calc.unitCost).toBe(110_000);
  });

  it('handles an extreme but valid defect rate', () => {
    const calc = calculate([variable('material', 1_000)], 10, { ...noRates, defectPercent: 99 });
    expect(calc.unitCost).toBe(100_000);
  });

  it('warns instead of dividing by zero when volume is missing', () => {
    for (const volume of [null, 0]) {
      const calc = calculate([variable('material', 10_000), fixed('rent', 500_000)], volume, noRates);
      expect(calc.unitCost).toBe(10_000);
      expect(calc.fixedPerUnit).toBe(0);
      expect(calc.warnings).toContain('NO_MONTHLY_VOLUME');
    }
  });

  it('flags missing labour and logistics', () => {
    const calc = calculate([variable('material', 10_000)], 10, noRates);
    expect(calc.warnings).toEqual(['NO_LABOR_COST', 'NO_LOGISTICS_COST']);
  });

  it('builds a breakdown whose shares add up to 100%', () => {
    const calc = calculate([variable('material', 45_000), variable('material', 5_000), variable('logistics', 12_500), fixed('rent', 750_000)], 60, noRates);
    expect(calc.breakdown[0]).toEqual({ category: 'material', amountPerUnit: 50_000, percent: 66.7 });
    expect(calc.breakdown.map((b) => b.category)).toEqual(['material', 'logistics', 'rent']);
    const total = calc.breakdown.reduce((sum, b) => sum + b.percent, 0);
    expect(total).toBeCloseTo(100, 0);
  });

  it('stays exact with very large amounts', () => {
    const calc = calculate([fixed('rent', 900_000_000_000)], 3, noRates);
    expect(calc.unitCost).toBe(300_000_000_000);
  });

  it.each([
    [{ taxPercent: 60, commissionPercent: 40, defectPercent: 0 }],
    [{ taxPercent: 0, commissionPercent: 0, defectPercent: 100 }],
    [{ taxPercent: -1, commissionPercent: 0, defectPercent: 0 }],
    [{ taxPercent: Number.NaN, commissionPercent: 0, defectPercent: 0 }],
  ])('rejects impossible rates %j', (rates) => {
    expect(() => calculate([], 1, rates)).toThrow(AppError);
  });
});

describe('checkPrice', () => {
  const calc = calculate([variable('material', 78_000), variable('labor', 1), variable('logistics', 1), fixed('rent', 1_230_000)], 60, { taxPercent: 4, commissionPercent: 0, defectPercent: 0 });
  // unit cost = 78 002 + 20 500 = 98 502

  it('computes profit, margin and monthly profit after tax', () => {
    // net = 145 000 × 0.96 = 139 200; profit = 139 200 − 98 502 = 40 698
    const check = checkPrice(calc, 145_000);
    expect(check.profitPerUnit).toBe(40_698);
    expect(check.marginPercent).toBe(28.1);
    expect(check.profitPerMonth).toBe(40_698 * 60);
    expect(check.isLoss).toBe(false);
  });

  it('computes the break-even volume', () => {
    // contribution = 139 200 − 78 002 = 61 198; 1 230 000 / 61 198 = 20.1 → 21
    expect(checkPrice(calc, 145_000).breakEvenVolume).toBe(21);
  });

  it('marks a loss and has no break-even when a sale does not cover variable cost', () => {
    const check = checkPrice(calc, 70_000);
    expect(check.isLoss).toBe(true);
    expect(check.profitPerUnit).toBeLessThan(0);
    expect(check.breakEvenVolume).toBeNull();
  });

  it('reports no monthly profit when volume is unknown', () => {
    const noVolume = calculate([variable('material', 10_000)], null, noRates);
    const check = checkPrice(noVolume, 15_000);
    expect(check.profitPerMonth).toBeNull();
    expect(check.breakEvenVolume).toBe(0);
  });

  it('handles a zero price without dividing by zero', () => {
    expect(checkPrice(calc, 0).marginPercent).toBe(0);
  });
});

describe('priceForMargin', () => {
  const calc = calculate([variable('material', 100_000)], 10, { taxPercent: 4, commissionPercent: 6, defectPercent: 0 });

  it('finds the price that leaves the requested margin', () => {
    // 100 000 / (0.90 − 0.25) = 153 846.15 → 153 847
    const price = priceForMargin(calc, 25);
    expect(price).toBe(153_847);
    expect(checkPrice(calc, price).marginPercent).toBe(25);
  });

  it('rejects a margin that cannot be reached with these rates', () => {
    expect(() => priceForMargin(calc, 90)).toThrow(AppError);
  });
});

describe('roundToNicePrice', () => {
  it.each([
    [9_940, 'nearest', 9_900],
    [98_240, 'nearest', 98_000],
    [98_260, 'nearest', 98_500],
    [145_300, 'nearest', 145_000],
    [1_232_000, 'nearest', 1_230_000],
    [98_001, 'up', 98_500],
    [145_001, 'up', 146_000],
  ] as const)('%d (%s) → %d', (value, mode, expected) => {
    expect(roundToNicePrice(value, mode)).toBe(expected);
  });
});
