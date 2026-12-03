/** A price that rose this much in one month is shown to the regulator. */
export const SHARP_RISE = 0.15;
/** A price this far above the official one (a tariff or the published average) is shown to the regulator. */
export const ABOVE_OFFICIAL = 0.05;

export interface PriceAlert {
  /** YYYY-MM */
  month: string;
  kind: 'sharp_rise' | 'above_official';
  /** How much: the rise over the last month that had a price, or the excess over the official price. */
  percent: number;
}

const percent = (ratio: number) => Math.round((ratio - 1) * 1000) / 10;

/**
 * What stands out in one seller's prices for one product. These are signals for a person to look at,
 * not findings of a violation: the legal limits come with the pricing rules (stage 4).
 */
export function detectAlerts(months: string[], prices: Array<number | null>, official: Array<number | null>): PriceAlert[] {
  const alerts: PriceAlert[] = [];
  // The last price seen so far: a month without a figure must not hide a jump across it.
  let before: number | null = null;
  months.forEach((month, i) => {
    const price = prices[i];
    if (price === null || price === undefined) return;
    if (before && price / before >= 1 + SHARP_RISE) alerts.push({ month, kind: 'sharp_rise', percent: percent(price / before) });
    const limit = official[i];
    if (limit && price / limit > 1 + ABOVE_OFFICIAL) alerts.push({ month, kind: 'above_official', percent: percent(price / limit) });
    before = price;
  });
  return alerts;
}
