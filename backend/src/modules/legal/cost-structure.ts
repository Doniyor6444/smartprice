import { CostInput, perUnitAmount, Rates } from '../calculation/calculation';

/**
 * Cost structure under the Regulation approved by Cabinet of Ministers decree No. 54 of 05.02.1999
 * ("composition of costs of production and sale ... and formation of financial results").
 * Section B of the Regulation: 1 = production cost (1.1 materials, 1.2 labour, 1.3 social insurance,
 * 1.4 depreciation, 1.5 other production costs), 2 = period expenses (2.1 selling, 2.2 administrative,
 * 2.3 other operating), 3 = financial expenses. The `point` is the paragraph a cost falls under.
 *
 * A seller names costs in their own words, so the group is a reading of the category and the name,
 * not an accountant's ruling: the report shows the point so a person can check it.
 */

export type CostGroup = 'production_material' | 'production_labor' | 'production_depreciation' | 'production_other' | 'period_selling' | 'period_admin' | 'period_other' | 'financial' | 'excluded';

/** Order in which groups are listed when amounts tie, and the order of the Regulation itself. */
export const COST_GROUPS: CostGroup[] = ['production_material', 'production_labor', 'production_depreciation', 'production_other', 'period_selling', 'period_admin', 'period_other', 'financial', 'excluded'];

export interface LegalCostInput extends CostInput {
  name: string;
}

export interface CostStructure {
  /** Groups with something in them, largest first. Fines and penalties are not here. */
  groups: Array<{ group: CostGroup; amountPerUnit: number; percent: number }>;
  /** Section 1 of the Regulation, per unit. */
  productionCost: number;
  /** Section 2, per unit. */
  periodExpenses: number;
  /** Section 3, per unit. */
  financialExpenses: number;
  /** Production cost + period expenses + financial expenses: what a price may be justified with. */
  fullCost: number;
  /** Fines and penalties per unit: real money, but not a cost a price can be built on. */
  excludedPerUnit: number;
  excluded: Array<{ name: string; point: string; amountPerUnit: number }>;
  items: Array<{ name: string; group: CostGroup; point: string; amountPerUnit: number }>;
}

const has = (name: string, ...roots: string[]) => roots.some((root) => name.includes(root));

/** The group and the paragraph of the Regulation one cost belongs to. */
export function groupOf(cost: Pick<LegalCostInput, 'name' | 'category'>): { group: CostGroup; point: string } {
  const name = cost.name.toLowerCase().replace(/[ʻʼ‘’`]/g, "'");

  // Fines and penalties (2.3.15.12-14) are not deductible and may not be put into a regulated price
  // (decree 722, Regulation clauses 9 and 47).
  if (has(name, 'jarima', 'penya', 'peniya', 'жарима', 'пеня', 'штраф', 'неустойк')) return { group: 'excluded', point: '2.3.15.13' };
  // Interest on loans and leasing is a financial expense (3.1, 3.2), whatever category it was filed under.
  // "Foiz" alone is not enough: "soliq 4 foiz" and "komissiya 10 foiz" are not interest.
  if (has(name, 'kredit', 'lizing', 'кредит', 'лизинг', 'қарз', 'qarz', 'ssuda', 'ссуд', 'заём', 'займ')) return { group: 'financial', point: '3.1' };

  const selling = has(name, "do'kon", 'dokon', 'magazin', 'savdo', 'sotuvchi', 'sotuv', 'дўкон', 'магазин', 'савдо', 'сотувчи', 'продав', 'торгов');
  const office = has(name, 'ofis', 'boshqaruv', 'direktor', 'buxgalter', 'rahbar', 'administra', 'офис', 'бошқарув', 'директор', 'бухгалтер', 'раҳбар', 'управлен', 'администра');

  switch (cost.category) {
    case 'material':
      return { group: 'production_material', point: '1.1.1' };
    case 'packaging':
      return { group: 'production_material', point: '1.1.2' };
    case 'utilities':
      return office ? { group: 'period_admin', point: '2.2.9' } : selling ? { group: 'period_selling', point: '2.1.2.6' } : { group: 'production_material', point: '1.1.7' };
    case 'labor':
      return office ? { group: 'period_admin', point: '2.2.1' } : selling ? { group: 'period_selling', point: '2.1.2.1' } : { group: 'production_labor', point: '1.2.1' };
    case 'equipment':
      return office ? { group: 'period_admin', point: '2.2.9' } : selling ? { group: 'period_selling', point: '2.1.2.4' } : { group: 'production_depreciation', point: '1.4.1' };
    case 'rent':
      return office ? { group: 'period_admin', point: '2.2.8' } : selling ? { group: 'period_selling', point: '2.1.2.3' } : { group: 'production_other', point: '1.5.1.4' };
    case 'logistics':
      // Bringing materials in is part of their value (1.1.12); carrying goods to the buyer is a selling expense (2.1.1).
      return has(name, 'xomashyo', 'xom ashyo', 'material', 'olib kel', 'хомашё', 'хом ашё', 'олиб кел', 'сырь', 'материал')
        ? { group: 'production_material', point: '1.1.12' }
        : { group: 'period_selling', point: '2.1.1' };
    case 'marketing':
      return { group: 'period_selling', point: '2.1.3' };
    case 'commission':
      return { group: 'period_selling', point: '2.1.4' };
    case 'tax':
      return { group: 'period_other', point: '2.3.14' };
    default:
      return office ? { group: 'period_admin', point: '2.2.4' } : selling ? { group: 'period_selling', point: '2.1.4' } : { group: 'production_other', point: '1.5' };
  }
}

const round1 = (value: number) => Math.round(value * 10) / 10;

export function costStructure(costs: LegalCostInput[], monthlyVolume: number | null, rates: Rates): CostStructure {
  const exact = new Map<CostGroup, number>();
  const items = costs.map((cost) => {
    const { group, point } = groupOf(cost);
    const amount = perUnitAmount(cost, monthlyVolume, rates);
    exact.set(group, (exact.get(group) ?? 0) + amount);
    return { name: cost.name, group, point, amountPerUnit: Math.round(amount) };
  });
  const sum = (...groups: CostGroup[]) => groups.reduce((total, group) => total + (exact.get(group) ?? 0), 0);
  const production = sum('production_material', 'production_labor', 'production_depreciation', 'production_other');
  const period = sum('period_selling', 'period_admin', 'period_other');
  const financial = sum('financial');
  const full = production + period + financial;

  return {
    groups: COST_GROUPS.filter((group) => group !== 'excluded' && (exact.get(group) ?? 0) > 0)
      .map((group) => ({ group, amountPerUnit: Math.round(exact.get(group)!), percent: full > 0 ? round1((exact.get(group)! / full) * 100) : 0 }))
      .sort((a, b) => b.amountPerUnit - a.amountPerUnit || COST_GROUPS.indexOf(a.group) - COST_GROUPS.indexOf(b.group)),
    productionCost: Math.round(production),
    periodExpenses: Math.round(period),
    financialExpenses: Math.round(financial),
    fullCost: Math.round(full),
    excludedPerUnit: Math.round(sum('excluded')),
    excluded: items.filter((item) => item.group === 'excluded' && item.amountPerUnit > 0).map(({ name, point, amountPerUnit }) => ({ name, point, amountPerUnit })),
    items,
  };
}
