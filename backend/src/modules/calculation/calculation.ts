import { HttpStatus } from '@nestjs/common';
import { AppError } from '../../common/errors';
import type { CostCategory, CostPer, CostType } from '../../common/domain';

/** Pure pricing maths. All money is whole so'm; nothing here touches the database or AI. */

export interface CostInput {
  category: CostCategory;
  type: CostType;
  amount: number;
  per: CostPer;
  batchSize?: number | null;
}

export interface Rates {
  taxPercent: number;
  commissionPercent: number;
  defectPercent: number;
}

export type WarningCode = 'NO_COSTS' | 'NO_LABOR_COST' | 'NO_LOGISTICS_COST' | 'NO_MONTHLY_VOLUME';

export interface BreakdownLine {
  category: CostCategory;
  amountPerUnit: number;
  percent: number;
}

export interface Calculation {
  unitCost: number;
  variablePerUnit: number;
  fixedPerUnit: number;
  fixedPerMonth: number;
  monthlyVolume: number | null;
  breakdown: BreakdownLine[];
  rates: Rates;
  warnings: WarningCode[];
}

export interface PriceCheck {
  price: number;
  marginPercent: number;
  profitPerUnit: number;
  profitPerMonth: number | null;
  breakEvenVolume: number | null;
  isLoss: boolean;
}

export function assertValidRates(rates: Rates, marginPercent = 0): void {
  const { taxPercent, commissionPercent, defectPercent } = rates;
  const all = [taxPercent, commissionPercent, defectPercent, marginPercent];
  const outOfRange = all.some((v) => !Number.isFinite(v) || v < 0) || defectPercent >= 100;
  if (outOfRange || taxPercent + commissionPercent + marginPercent >= 100) {
    throw new AppError('RATES_TOO_HIGH', HttpStatus.BAD_REQUEST);
  }
}

/** What one cost adds to a unit sold, unrounded. A monthly cost adds nothing until the monthly volume is known. */
export function perUnitAmount(cost: CostInput, monthlyVolume: number | null, rates: Rates): number {
  if (cost.type === 'fixed') return monthlyVolume && monthlyVolume > 0 ? cost.amount / monthlyVolume : 0;
  const raw = cost.per === 'batch' ? cost.amount / (cost.batchSize || 1) : cost.amount;
  return raw / (1 - rates.defectPercent / 100); // spoiled units are paid for by the ones that sell
}

export function calculate(costs: CostInput[], monthlyVolume: number | null, rates: Rates): Calculation {
  assertValidRates(rates);
  const volume = monthlyVolume && monthlyVolume > 0 ? monthlyVolume : null;
  const yieldShare = 1 - rates.defectPercent / 100; // share of produced units that can be sold

  const perUnitByCategory = new Map<CostCategory, number>();
  let variableRaw = 0;
  let fixedPerMonth = 0;

  for (const cost of costs) {
    if (cost.type === 'fixed') fixedPerMonth += cost.amount;
    else variableRaw += cost.per === 'batch' ? cost.amount / (cost.batchSize || 1) : cost.amount;
    const perUnit = perUnitAmount(cost, volume, rates);
    perUnitByCategory.set(cost.category, (perUnitByCategory.get(cost.category) ?? 0) + perUnit);
  }

  const variablePerUnit = variableRaw / yieldShare;
  const fixedPerUnit = volume ? fixedPerMonth / volume : 0;
  const exactUnitCost = variablePerUnit + fixedPerUnit;

  const breakdown = [...perUnitByCategory.entries()]
    .filter(([, amount]) => amount > 0)
    .map(([category, amount]) => ({
      category,
      amountPerUnit: Math.round(amount),
      percent: exactUnitCost > 0 ? round1((amount / exactUnitCost) * 100) : 0,
    }))
    .sort((a, b) => b.amountPerUnit - a.amountPerUnit);

  const warnings: WarningCode[] = [];
  const has = (category: CostCategory) => costs.some((c) => c.category === category && c.amount > 0);
  if (costs.length === 0) warnings.push('NO_COSTS');
  else {
    if (!has('labor')) warnings.push('NO_LABOR_COST');
    if (!has('logistics')) warnings.push('NO_LOGISTICS_COST');
  }
  if (fixedPerMonth > 0 && !volume) warnings.push('NO_MONTHLY_VOLUME');

  return {
    unitCost: Math.round(exactUnitCost),
    variablePerUnit: Math.round(variablePerUnit),
    fixedPerUnit: Math.round(fixedPerUnit),
    fixedPerMonth,
    monthlyVolume: volume,
    breakdown,
    rates,
    warnings,
  };
}

/** Share of the selling price that stays with the seller after tax and sales commission. */
function netShare(rates: Rates): number {
  return 1 - (rates.taxPercent + rates.commissionPercent) / 100;
}

export function checkPrice(calc: Calculation, price: number): PriceCheck {
  const net = price * netShare(calc.rates);
  const profitPerUnit = Math.round(net - calc.unitCost);
  const contribution = net - calc.variablePerUnit; // what one sale leaves to cover fixed costs
  let breakEvenVolume: number | null = null;
  if (calc.fixedPerMonth === 0) breakEvenVolume = contribution > 0 ? 0 : null;
  else if (contribution > 0) breakEvenVolume = Math.ceil(calc.fixedPerMonth / contribution);

  return {
    price,
    marginPercent: price > 0 ? round1((profitPerUnit / price) * 100) : 0,
    profitPerUnit,
    profitPerMonth: calc.monthlyVolume ? profitPerUnit * calc.monthlyVolume : null,
    breakEvenVolume,
    isLoss: profitPerUnit < 0,
  };
}

/** Lowest price that leaves `marginPercent` of the price as profit after tax and commission. */
export function priceForMargin(calc: Calculation, marginPercent: number): number {
  assertValidRates(calc.rates, marginPercent);
  return Math.ceil(calc.unitCost / (netShare(calc.rates) - marginPercent / 100));
}

/** Rounds a price to a step people actually use at that magnitude. */
export function roundToNicePrice(value: number, mode: 'nearest' | 'up' = 'nearest'): number {
  const step = value < 10_000 ? 100 : value < 100_000 ? 500 : value < 1_000_000 ? 1_000 : 5_000;
  const fn = mode === 'up' ? Math.ceil : Math.round;
  return fn(value / step) * step;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}
