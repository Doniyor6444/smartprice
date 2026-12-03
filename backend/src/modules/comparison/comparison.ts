import { Calculation, checkPrice, PriceCheck, priceForMargin, roundToNicePrice } from '../calculation/calculation';
import type { CostStructure } from '../legal/cost-structure';
import { assessPrice, LegalAssessment } from '../legal/price-rules';
import type { MarketStats } from '../market/stats';
import { recommend, ScenarioKey } from '../report/recommendation';

/** Pure arithmetic behind the comparison screen: a table of prices, a profit curve and one recommendation. */

export type PriceRowKey = ScenarioKey | 'BREAK_EVEN' | 'OFFICIAL';

export interface PriceRow extends PriceCheck {
  key: PriceRowKey;
  /** Against the market's median price; negative = cheaper. Null without a market. */
  vsMarketPercent: number | null;
  /** Against the official price (tariff or published average). */
  vsOfficialPercent: number | null;
  /** Decree 722, clause 3: net profit over justified costs. */
  profitabilityPercent: number | null;
}

export interface CurvePoint {
  price: number;
  profitPerUnit: number;
  marginPercent: number;
  profitPerMonth: number | null;
  isLoss: boolean;
}

export interface PriceComparison {
  /** The price at which a sale neither earns nor loses. */
  breakEvenPrice: number;
  /** market: just under the typical market price. cost: from costs, there being no market. tariff: held at the state tariff. */
  recommendation: PriceRow & { basis: 'market' | 'cost' | 'tariff' };
  rows: PriceRow[];
  curve: CurvePoint[];
  /** The rules of decree 722 applied to the recommended price. */
  legal: LegalAssessment;
  costAboveMarket: boolean;
  /** A monopolist whose costs exceed the tariff: the tariff is still the most it may charge. */
  costAboveTariff: boolean;
}

export interface ComparisonInput {
  calc: Calculation;
  structure: CostStructure;
  market: { stats: MarketStats; prices: number[] } | null;
  official: { price: number; basis: 'tariff' | 'statistics' } | null;
  monopolist: boolean;
}

const CURVE_POINTS = 13;
/** Which label a price keeps when two rows land on it. */
const PRIORITY: PriceRowKey[] = ['SCENARIO_RECOMMENDED', 'OFFICIAL', 'BREAK_EVEN', 'SCENARIO_MARKET', 'SCENARIO_CHEAP', 'SCENARIO_PREMIUM'];
const round1 = (value: number) => Math.round(value * 10) / 10;
const against = (price: number, reference: number | null | undefined) => (reference ? round1((price / reference - 1) * 100) : null);

export function buildComparison(input: ComparisonInput): PriceComparison | null {
  const { calc, structure, market, official, monopolist } = input;
  if (calc.unitCost === 0) return null;

  const legalAt = (price: number) => assessPrice({ structure, rates: calc.rates, monthlyVolume: calc.monthlyVolume, price, official, monopolist });
  const row = (key: PriceRowKey, price: number): PriceRow => ({
    key,
    ...checkPrice(calc, price),
    vsMarketPercent: against(price, market?.stats.median),
    vsOfficialPercent: against(price, official?.price),
    profitabilityPercent: legalAt(price).profitabilityPercent,
  });

  const breakEvenPrice = priceForMargin(calc, 0);
  const advice = recommend(calc, market);
  // Decree 722: the state sets the price of a regulated good, so for a monopolist the tariff is the price,
  // whatever the costs or the market would suggest. Nothing above it is offered.
  const tariff = monopolist && official?.basis === 'tariff' ? official.price : null;
  const recommendedPrice = tariff ?? advice.price;
  const basis = tariff !== null ? 'tariff' : market ? 'market' : 'cost';

  const candidates: Array<[PriceRowKey, number]> = [['BREAK_EVEN', breakEvenPrice], ...advice.scenarios.map((s): [PriceRowKey, number] => [s.key, s.key === 'SCENARIO_RECOMMENDED' ? recommendedPrice : s.price])];
  if (!candidates.some(([key]) => key === 'SCENARIO_RECOMMENDED')) candidates.push(['SCENARIO_RECOMMENDED', recommendedPrice]);
  if (official) candidates.push(['OFFICIAL', official.price]);
  const ordered = candidates
    // Above the tariff there is nothing a monopolist may charge, so those rows would only mislead.
    .filter(([key, price]) => tariff === null || price <= tariff || key === 'BREAK_EVEN')
    .sort((a, b) => a[1] - b[1] || PRIORITY.indexOf(a[0]) - PRIORITY.indexOf(b[0]));
  const rows = ordered.filter(([, price], i) => i === 0 || price !== ordered[i - 1][1]).map(([key, price]) => row(key, price));

  const low = Math.min(breakEvenPrice * 0.85, market?.stats.min ?? Infinity, official?.price ?? Infinity);
  const high = Math.max(breakEvenPrice * 1.6, (market?.stats.max ?? 0) * 1.05, (official?.price ?? 0) * 1.1, ...rows.map((r) => r.price));
  const points = Array.from({ length: CURVE_POINTS }, (_, i) => roundToNicePrice(low + ((high - low) * i) / (CURVE_POINTS - 1), i === CURVE_POINTS - 1 ? 'up' : 'nearest'));
  const curve = [...new Set(points)]
    .filter((price) => price > 0)
    .map((price): CurvePoint => {
      const { profitPerUnit, marginPercent, profitPerMonth, isLoss } = checkPrice(calc, price);
      return { price, profitPerUnit, marginPercent, profitPerMonth, isLoss };
    });

  return {
    breakEvenPrice,
    recommendation: { ...row('SCENARIO_RECOMMENDED', recommendedPrice), basis },
    rows,
    curve,
    legal: legalAt(recommendedPrice),
    costAboveMarket: advice.costAboveMarket,
    costAboveTariff: tariff !== null && breakEvenPrice > tariff,
  };
}
