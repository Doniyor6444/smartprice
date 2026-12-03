import { calculate } from '../calculation/calculation';
import { computeStats } from '../market/stats';
import { judge, levers } from './verdict';

const rates = { taxPercent: 0, commissionPercent: 0, defectPercent: 0 };
const calc = calculate(
  [
    { category: 'material', type: 'variable', amount: 60_000, per: 'unit' },
    { category: 'packaging', type: 'variable', amount: 10_000, per: 'unit' },
    { category: 'rent', type: 'fixed', amount: 3_000_000, per: 'month' },
  ],
  100,
  rates,
); // unit cost 100 000: 70 000 variable + 30 000 fixed
const marketAt = (median: number) => computeStats([median - 10_000, median, median + 10_000])!;
const input = (median: number | null) => ({ calc, market: median === null ? null : marketAt(median), recommendedPrice: 125_000, unit: 'dona' });

describe('judge', () => {
  it('calls the product profitable when the market price leaves a healthy margin', () => {
    const verdict = judge(input(150_000), 'uz');
    expect(verdict).toMatchObject({ status: 'profitable', basis: 'market', price: 150_000, profitPerUnit: 50_000, profitPerMonth: 5_000_000, offers: 3, title: 'Foydali' });
    expect(verdict.text).toContain("50 000 so'm");
  });

  it('calls it thin below a 15% margin and a loss below cost', () => {
    expect(judge(input(110_000), 'uz')).toMatchObject({ status: 'thin', title: 'Chegarada' });
    const loss = judge(input(90_000), 'uz');
    expect(loss).toMatchObject({ status: 'loss', profitPerUnit: -10_000, title: 'Zararli' });
    expect(loss.text).toContain("100 000 so'm");
  });

  it('judges the recommended price when there is no market data', () => {
    expect(judge(input(null), 'ru')).toMatchObject({ basis: 'recommended', price: 125_000, offers: null, status: 'profitable', title: 'Выгодно' });
  });
});

describe('levers', () => {
  it('shows what a cheaper biggest cost, more sales and the break-even volume are worth', () => {
    const result = levers(input(150_000), 'uz');
    expect(result.map((l) => l.kind)).toEqual(['cut_cost', 'more_volume', 'break_even']);
    // 10% off the 60 000 material: 6 000 per unit, 600 000 a month
    expect(result[0]).toMatchObject({ gainPerMonth: 600_000 });
    expect(result[0].text).toContain('60%');
    // 125 units: 70 000 + 3 000 000 / 125 = 94 000
    expect(result[1].text).toContain('94 000');
    expect(result[1].gainPerMonth).toBe((150_000 - 94_000) * 125 - 5_000_000);
    // contribution 80 000 per sale against 3 000 000 fixed
    expect(result[2].text).toContain('38 dona');
  });

  it('starts with the lowest price that is not a loss when the market pays less than the cost', () => {
    const result = levers(input(90_000), 'uz');
    expect(result[0].kind).toBe('min_price');
    expect(result[0].text).toContain('100 000');
  });
});
