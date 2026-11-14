import { Calculation, checkPrice, PriceCheck, priceForMargin, roundToNicePrice } from '../calculation/calculation';
import { cheaperThanPercent, MarketStats } from '../market/stats';

export type ScenarioKey = 'SCENARIO_CHEAP' | 'SCENARIO_RECOMMENDED' | 'SCENARIO_MARKET' | 'SCENARIO_PREMIUM';

export interface Scenario extends PriceCheck {
  key: ScenarioKey;
  cheaperThanPercent: number | null;
}

export interface Recommendation {
  price: number;
  /** True when even the lowest sensible price is above what the market typically pays. */
  costAboveMarket: boolean;
  scenarios: Scenario[];
}

/** The seller keeps at least this share of the price as profit, whatever the market does. */
export const MIN_MARGIN_PERCENT = 10;
/** Margin aimed for when there is no market data to anchor on. */
export const TARGET_MARGIN_PERCENT = 25;
const PREMIUM_MARGIN_PERCENT = 40;
const CHEAP_MARGIN_PERCENT = 15;
/** Sit just under the typical market price: visible in a price-sorted list, without a price war. */
const UNDERCUT = 0.97;
const TIE_PRIORITY: ScenarioKey[] = ['SCENARIO_RECOMMENDED', 'SCENARIO_MARKET', 'SCENARIO_CHEAP', 'SCENARIO_PREMIUM'];

/**
 * Picks a selling price. The cost-based floor always wins over the market: a price that loses
 * money is never recommended, the report says so instead.
 */
export function recommend(calc: Calculation, market: { stats: MarketStats; prices: number[] } | null): Recommendation {
  const floor = roundToNicePrice(priceForMargin(calc, MIN_MARGIN_PERCENT), 'up');
  const share = (price: number) => (market ? cheaperThanPercent(price, market.prices) : null);
  const scenario = (key: ScenarioKey, price: number): Scenario => ({ key, ...checkPrice(calc, price), cheaperThanPercent: share(price) });

  let recommended: number;
  let candidates: [ScenarioKey, number][];

  if (market) {
    const { min, median, max } = market.stats;
    recommended = Math.max(floor, roundToNicePrice(median * UNDERCUT));
    candidates = [
      ['SCENARIO_CHEAP', Math.max(floor, roundToNicePrice((min + median) / 2))],
      ['SCENARIO_RECOMMENDED', recommended],
      ['SCENARIO_MARKET', roundToNicePrice(median)],
      ['SCENARIO_PREMIUM', roundToNicePrice((median + max) / 2)],
    ];
  } else {
    recommended = roundToNicePrice(priceForMargin(calc, TARGET_MARGIN_PERCENT), 'up');
    candidates = [
      ['SCENARIO_CHEAP', roundToNicePrice(priceForMargin(calc, CHEAP_MARGIN_PERCENT), 'up')],
      ['SCENARIO_RECOMMENDED', recommended],
      ['SCENARIO_PREMIUM', roundToNicePrice(priceForMargin(calc, PREMIUM_MARGIN_PERCENT), 'up')],
    ];
  }

  // Scenarios that collapse onto the same price add nothing; on a tie the more meaningful label survives.
  const ordered = [...candidates].sort((a, b) => a[1] - b[1] || TIE_PRIORITY.indexOf(a[0]) - TIE_PRIORITY.indexOf(b[0]));
  const unique = ordered.filter(([, price], index) => index === 0 || price !== ordered[index - 1][1]);

  return {
    price: recommended,
    costAboveMarket: market !== null && floor > market.stats.median,
    scenarios: unique.map(([key, price]) => scenario(key, price)),
  };
}
