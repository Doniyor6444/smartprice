import { costStructure, LegalCostInput } from './cost-structure';
import { assessPrice } from './price-rules';

const NO_RATES = { taxPercent: 0, commissionPercent: 0, defectPercent: 0 };
const costs: LegalCostInput[] = [
  { name: 'Sement klinkeri', category: 'material', type: 'variable', amount: 40_000, per: 'unit' },
  { name: 'Jarima', category: 'other', type: 'variable', amount: 2_000, per: 'unit' },
];
const structure = costStructure(costs, 1000, NO_RATES);
const base = { structure, rates: NO_RATES, monthlyVolume: 1000 };
const codes = (a: ReturnType<typeof assessPrice>) => a.signals.map((s) => s.code);

describe('price rules under decree 722 of 29.12.2023', () => {
  it('measures profitability as net profit over the justified costs (clause 3)', () => {
    const a = assessPrice({ ...base, price: 50_000, official: null, monopolist: true });
    expect(a).toMatchObject({ applies: true, justifiedCost: 40_000, netProfitPerUnit: 10_000, profitabilityPercent: 25 });
    const taxed = assessPrice({ ...base, rates: { taxPercent: 4, commissionPercent: 0, defectPercent: 0 }, price: 50_000, official: null, monopolist: true });
    expect(taxed).toMatchObject({ netProfitPerUnit: 8_000, profitabilityPercent: 20 });
  });

  it('tells a monopolist that fines cannot sit in the declared price and that the price must be declared', () => {
    const a = assessPrice({ ...base, price: 50_000, official: null, monopolist: true });
    expect(codes(a)).toEqual(['LEGAL_DECLARATION_REQUIRED', 'LEGAL_EXCLUDED_COSTS']);
    expect(a.signals[1]).toMatchObject({ severity: 'warning', clauses: ['722: 9', '722: 47'], amountPerUnit: 2_000 });
  });

  it('counts the unjustified income and the possible fine when the price is above a tariff (clauses 48 and 59)', () => {
    const a = assessPrice({ ...base, price: 46_000, official: { price: 44_000, basis: 'tariff' }, monopolist: true });
    expect(codes(a)).toContain('LEGAL_ABOVE_TARIFF');
    expect(a.signals.find((s) => s.code === 'LEGAL_ABOVE_TARIFF')).toMatchObject({ severity: 'warning', percent: 4.5, unjustifiedIncomePerMonth: 2_000_000, possibleFinePerMonth: 2_300_000 });
    const noVolume = assessPrice({ ...base, monthlyVolume: null, price: 46_000, official: { price: 44_000, basis: 'tariff' }, monopolist: true });
    expect(noVolume.signals.find((s) => s.code === 'LEGAL_ABOVE_TARIFF')).toMatchObject({ unjustifiedIncomePerMonth: null, possibleFinePerMonth: null });
    expect(codes(assessPrice({ ...base, price: 44_000, official: { price: 44_000, basis: 'tariff' }, monopolist: true }))).not.toContain('LEGAL_ABOVE_TARIFF');
  });

  it('only notes a price well above the published average, without sums', () => {
    const near = assessPrice({ ...base, price: 46_000, official: { price: 44_000, basis: 'statistics' }, monopolist: true });
    expect(codes(near)).not.toContain('LEGAL_ABOVE_AVERAGE');
    const far = assessPrice({ ...base, price: 50_000, official: { price: 44_000, basis: 'statistics' }, monopolist: true });
    expect(far.signals.find((s) => s.code === 'LEGAL_ABOVE_AVERAGE')).toMatchObject({ severity: 'info', percent: 13.6 });
  });

  it('flags a monopolist selling below cost as a sign of a monopolistically low price (clause 29)', () => {
    const a = assessPrice({ ...base, price: 38_000, official: null, monopolist: true });
    expect(codes(a)).toContain('LEGAL_BELOW_COST');
    expect(a.profitabilityPercent).toBe(-5);
  });

  it('does not apply the monopoly rules to an ordinary seller, but still shows the figures', () => {
    const a = assessPrice({ ...base, price: 38_000, official: { price: 30_000, basis: 'tariff' }, monopolist: false });
    expect(a).toMatchObject({ applies: false, signals: [], justifiedCost: 40_000, profitabilityPercent: -5 });
  });

  it('has no profitability when nothing is known about the costs', () => {
    const empty = costStructure([], 1000, NO_RATES);
    expect(assessPrice({ structure: empty, rates: NO_RATES, monthlyVolume: 1000, price: 1000, official: null, monopolist: true }).profitabilityPercent).toBeNull();
  });
});
