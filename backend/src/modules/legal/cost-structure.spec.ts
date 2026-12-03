import { calculate } from '../calculation/calculation';
import { costStructure, groupOf, LegalCostInput } from './cost-structure';

const cost = (name: string, category: LegalCostInput['category'], amount: number, extra: Partial<LegalCostInput> = {}): LegalCostInput => ({ name, category, type: 'variable', amount, per: 'unit', ...extra });
const NO_RATES = { taxPercent: 0, commissionPercent: 0, defectPercent: 0 };

describe('cost structure under decree 54 of 05.02.1999', () => {
  it('puts each kind of cost in the group the regulation names', () => {
    expect(groupOf(cost('Un', 'material', 1))).toEqual({ group: 'production_material', point: '1.1.1' });
    expect(groupOf(cost('Quti', 'packaging', 1))).toEqual({ group: 'production_material', point: '1.1.2' });
    expect(groupOf(cost('Gaz va elektr', 'utilities', 1))).toEqual({ group: 'production_material', point: '1.1.7' });
    expect(groupOf(cost('Novvoy ish haqi', 'labor', 1))).toEqual({ group: 'production_labor', point: '1.2.1' });
    expect(groupOf(cost('Tandir amortizatsiyasi', 'equipment', 1))).toEqual({ group: 'production_depreciation', point: '1.4.1' });
    expect(groupOf(cost('Sex ijarasi', 'rent', 1))).toEqual({ group: 'production_other', point: '1.5.1.4' });
    expect(groupOf(cost('Xaridorga yetkazish', 'logistics', 1))).toEqual({ group: 'period_selling', point: '2.1.1' });
    expect(groupOf(cost('Reklama', 'marketing', 1))).toEqual({ group: 'period_selling', point: '2.1.3' });
    expect(groupOf(cost('Uzum komissiyasi', 'commission', 1))).toEqual({ group: 'period_selling', point: '2.1.4' });
    expect(groupOf(cost('Aylanma soliq', 'tax', 1))).toEqual({ group: 'period_other', point: '2.3.14' });
    expect(groupOf(cost('Boshqa', 'other', 1))).toEqual({ group: 'production_other', point: '1.5' });
  });

  it('reads the name where the category alone would mislead, in all three scripts', () => {
    expect(groupOf(cost("Do'kon ijarasi", 'rent', 1)).group).toBe('period_selling');
    expect(groupOf(cost('Аренда магазина', 'rent', 1)).group).toBe('period_selling');
    expect(groupOf(cost('Sotuvchi maoshi', 'labor', 1)).group).toBe('period_selling');
    expect(groupOf(cost('Зарплата бухгалтера', 'labor', 1))).toEqual({ group: 'period_admin', point: '2.2.1' });
    expect(groupOf(cost('Ofis ijarasi', 'rent', 1))).toEqual({ group: 'period_admin', point: '2.2.8' });
    expect(groupOf(cost('Kredit foizi', 'other', 1))).toEqual({ group: 'financial', point: '3.1' });
    expect(groupOf(cost('Проценты по кредиту', 'other', 1)).group).toBe('financial');
    expect(groupOf(cost('Soliq jarimasi', 'tax', 1))).toEqual({ group: 'excluded', point: '2.3.15.13' });
    expect(groupOf(cost('Штраф', 'other', 1)).group).toBe('excluded');
    expect(groupOf(cost('Пеня', 'other', 1)).group).toBe('excluded');
    expect(groupOf(cost('Хомашёни олиб келиш', 'logistics', 1))).toEqual({ group: 'production_material', point: '1.1.12' });
  });

  it('adds the groups up per unit and keeps fines out of the full cost', () => {
    const costs = [
      cost('Un', 'material', 2400),
      cost('Ish haqi', 'labor', 600),
      cost('Sex ijarasi', 'rent', 3_000_000, { type: 'fixed', per: 'month' }),
      cost('Yetkazib berish', 'logistics', 200),
      cost('Kredit foizi', 'other', 600_000, { type: 'fixed', per: 'month' }),
      cost('Jarima', 'other', 300_000, { type: 'fixed', per: 'month' }),
    ];
    const s = costStructure(costs, 3000, NO_RATES);
    expect(s).toMatchObject({ productionCost: 4000, periodExpenses: 200, financialExpenses: 200, fullCost: 4400, excludedPerUnit: 100 });
    expect(s.groups.map((g) => [g.group, g.amountPerUnit])).toEqual([
      ['production_material', 2400],
      ['production_other', 1000],
      ['production_labor', 600],
      ['period_selling', 200],
      ['financial', 200],
    ]);
    expect(s.groups[0].percent).toBe(54.5);
    expect(s.excluded).toEqual([{ name: 'Jarima', point: '2.3.15.13', amountPerUnit: 100 }]);
    // Everything together is what the plain calculation calls the unit cost.
    expect(s.fullCost + s.excludedPerUnit).toBe(calculate(costs, 3000, NO_RATES).unitCost);
  });

  it('spreads spoiled units and batches the way the calculation does, and copes with no volume', () => {
    const costs = [cost('Mato', 'material', 90_000, { per: 'batch', batchSize: 10 }), cost('Ijara', 'rent', 1_000_000, { type: 'fixed', per: 'month' })];
    const rates = { taxPercent: 0, commissionPercent: 0, defectPercent: 10 };
    expect(costStructure(costs, 100, rates)).toMatchObject({ productionCost: 20_000, fullCost: 20_000 });
    expect(costStructure(costs, null, rates)).toMatchObject({ productionCost: 10_000, fullCost: 10_000 });
    expect(costStructure([], 100, rates)).toMatchObject({ productionCost: 0, fullCost: 0, groups: [], excluded: [] });
  });
});
