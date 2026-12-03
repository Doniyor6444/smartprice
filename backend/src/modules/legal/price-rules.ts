import type { Rates } from '../calculation/calculation';
import type { CostStructure } from './cost-structure';

/**
 * Price rules of the Regulation approved by Cabinet of Ministers decree No. 722 of 29.12.2023
 * ("formation and application of prices (tariffs) for goods subject to state price regulation").
 * They bind entities with a dominant position and natural monopolies, so `applies` is false for an
 * ordinary seller.
 *
 * The Regulation sets no profitability ceiling and describes a monopolistically high price only by
 * signs (clause 28), so nothing here declares a violation: a signal is something for a person to check.
 */

/** A price this far above the published average is worth a note. Our threshold, not the decree's. */
export const ABOVE_AVERAGE = 0.05;
/** Clause 59: the fine for an unjustified price is 5% of the revenue from the goods sold. */
export const FINE_SHARE = 0.05;

export type LegalSignalCode = 'LEGAL_DECLARATION_REQUIRED' | 'LEGAL_EXCLUDED_COSTS' | 'LEGAL_ABOVE_TARIFF' | 'LEGAL_ABOVE_AVERAGE' | 'LEGAL_BELOW_COST';

export interface LegalSignal {
  code: LegalSignalCode;
  severity: 'info' | 'warning';
  /** "decree: clause" pairs the signal rests on. */
  clauses: string[];
  /** How far above the official price, where that is what the signal is about. */
  percent?: number;
  amountPerUnit?: number;
  /** Clause 48: revenue at the price charged minus the same sales at the official price. */
  unjustifiedIncomePerMonth?: number | null;
  /** Clause 59: 5% of the revenue. */
  possibleFinePerMonth?: number | null;
}

export interface LegalAssessment {
  /** Whether decree 722 binds this seller (a confirmed monopolist). */
  applies: boolean;
  /** Full cost under decree 54 without fines and penalties. */
  justifiedCost: number;
  netProfitPerUnit: number;
  /** Clause 3: net profit as a percentage of the costs attributable to the product. Null when no costs are known. */
  profitabilityPercent: number | null;
  signals: LegalSignal[];
}

export interface PriceCase {
  structure: CostStructure;
  rates: Rates;
  monthlyVolume: number | null;
  price: number;
  official: { price: number; basis: 'tariff' | 'statistics' } | null;
  monopolist: boolean;
}

const round1 = (value: number) => Math.round(value * 10) / 10;

export function assessPrice(input: PriceCase): LegalAssessment {
  const { structure, rates, monthlyVolume, price, official } = input;
  const justifiedCost = structure.fullCost;
  // Clause 24: net profit = revenue - justified costs - taxes. Tax and commission taken as a share of
  // the price are the seller's rates; costs filed as fines are not justified and do not reduce it.
  const netProfitPerUnit = Math.round(price * (1 - (rates.taxPercent + rates.commissionPercent) / 100) - justifiedCost);
  const assessment: LegalAssessment = {
    applies: input.monopolist,
    justifiedCost,
    netProfitPerUnit,
    profitabilityPercent: justifiedCost > 0 ? round1((netProfitPerUnit / justifiedCost) * 100) : null,
    signals: [],
  };
  if (!input.monopolist) return assessment;

  const signals = assessment.signals;
  // Clauses 7 and 18: the price is declared before the goods are sold, and a change is notified 15 days ahead.
  signals.push({ code: 'LEGAL_DECLARATION_REQUIRED', severity: 'info', clauses: ['722: 7', '722: 18'] });
  if (structure.excludedPerUnit > 0) signals.push({ code: 'LEGAL_EXCLUDED_COSTS', severity: 'warning', clauses: ['722: 9', '722: 47'], amountPerUnit: structure.excludedPerUnit });
  if (official && price > official.price) {
    const percent = round1((price / official.price - 1) * 100);
    if (official.basis === 'tariff') {
      signals.push({
        code: 'LEGAL_ABOVE_TARIFF',
        severity: 'warning',
        clauses: ['722: 48', '722: 59'],
        percent,
        unjustifiedIncomePerMonth: monthlyVolume ? (price - official.price) * monthlyVolume : null,
        possibleFinePerMonth: monthlyVolume ? Math.round(price * monthlyVolume * FINE_SHARE) : null,
      });
    } else if (price / official.price > 1 + ABOVE_AVERAGE) {
      signals.push({ code: 'LEGAL_ABOVE_AVERAGE', severity: 'info', clauses: ['722: 28'], percent });
    }
  }
  // Clause 29: a price below cost that brings a loss is a sign of a monopolistically low price.
  if (justifiedCost > 0 && netProfitPerUnit < 0) signals.push({ code: 'LEGAL_BELOW_COST', severity: 'warning', clauses: ['722: 29'] });
  return assessment;
}
