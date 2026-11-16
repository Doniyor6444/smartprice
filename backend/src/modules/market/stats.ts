/** Pure market maths over competitor selling prices (whole so'm). */

import { comparablePrice } from '../../common/units';

export interface PricedOffer {
  id: string;
  shopName: string;
  price: number;
  url: string;
}

export interface MarketStats {
  min: number;
  median: number;
  average: number;
  max: number;
  count: number;
}

export type Position = 'below_min' | 'below_average' | 'average' | 'above_average' | 'above_max';

/** Fewer offers than this is not a market, it is an anecdote. */
export const MIN_OFFERS = 3;

/** Drops repeats of the same offer: identical link, or the same shop quoting the same price. */
export function dedupeOffers<T extends PricedOffer>(offers: T[]): T[] {
  const seen = new Set<string>();
  return offers.filter((offer) => {
    const keys = [`u:${offer.url}`, `s:${offer.shopName.trim().toLowerCase()}|${offer.price}`];
    if (keys.some((key) => seen.has(key))) return false;
    keys.forEach((key) => seen.add(key));
    return true;
  });
}

/**
 * Removes prices far outside the bulk of the market (Tukey fences, 1.5 × IQR): a 5 000 so'm accessory
 * or a 5 000 000 so'm wholesale lot among 150 000 so'm cakes would otherwise distort every figure.
 * Needs at least 5 offers to judge what "the bulk" is.
 */
export function removeOutliers<T extends { price: number }>(offers: T[]): T[] {
  if (offers.length < 5) return offers;
  const prices = offers.map((o) => o.price).sort((a, b) => a - b);
  const q1 = quantile(prices, 0.25);
  const q3 = quantile(prices, 0.75);
  const spread = q3 - q1;
  const low = q1 - 1.5 * spread;
  const high = q3 + 1.5 * spread;
  return offers.filter((o) => o.price >= low && o.price <= high);
}

/** A price this many times away from the anchor is taken to be quoted for a different amount of the product. */
export const UNIT_BAND_FACTOR = 4;

/**
 * Restates every offer for the unit the product is sold in, so that a 50 kg sack and a price per kilogram can
 * stand in one table. Offers in a unit that measures something else (a price per kg for a product sold by the
 * piece) are dropped. Offers that state no unit are taken at face value, unless the anchor shows that their
 * price belongs to another amount: the anchor is the official price when there is one, otherwise the middle
 * of the offers whose unit is known.
 */
export function inProductUnit<T extends { price: number; unit: string | null }>(
  offers: T[],
  productUnit: string | null | undefined,
  officialPrice?: number | null,
): { kept: (T & { listedPrice?: number })[]; dropped: T[] } {
  const kept: (T & { listedPrice?: number })[] = [];
  const dropped: T[] = [];
  const uncertain: (T & { listedPrice?: number })[] = [];
  const converted = new Map<object, T>();
  const known: number[] = [];

  for (const offer of offers) {
    const compared = comparablePrice(offer.price, offer.unit, productUnit);
    if (compared.kind === 'mismatch') dropped.push(offer);
    else if (compared.kind === 'same') {
      kept.push(offer);
      known.push(compared.price);
    } else if (compared.kind === 'converted') {
      const restated = { ...offer, price: compared.price, listedPrice: offer.price };
      converted.set(restated, offer);
      uncertain.push(restated);
      known.push(compared.price);
    } else uncertain.push(offer);
  }

  const anchor = officialPrice && officialPrice > 0 ? officialPrice : known.length >= MIN_OFFERS ? quantile([...known].sort((a, b) => a - b), 0.5) : null;
  // The originals, for the "left out" list: there an offer is shown with the price it was listed at.
  const original = new Map(offers.map((offer) => [offer, offer]));
  for (const offer of uncertain) {
    const fits = anchor === null || (offer.price >= anchor / UNIT_BAND_FACTOR && offer.price <= anchor * UNIT_BAND_FACTOR);
    if (fits) kept.push(offer);
    else dropped.push(original.get(offer) ?? (converted.get(offer) as T));
  }
  return { kept, dropped };
}

/** An offer priced this many times above or below the seller's own unit cost is taken to be a different kind of product. */
export const COST_BAND_FACTOR = 10;

/**
 * Drops offers that cannot be the same product because their price is an order of magnitude away from what
 * the product costs to make: a search for "somsa" also returns somsa ovens and bakery rentals, and when such
 * offers are the majority the quartile filter cannot tell them from the real ones.
 */
export function withinCostBand<T extends { price: number }>(offers: T[], unitCost: number | null | undefined): T[] {
  if (!unitCost || unitCost <= 0) return offers;
  return offers.filter((o) => o.price <= unitCost * COST_BAND_FACTOR && o.price >= unitCost / COST_BAND_FACTOR);
}

export function computeStats(prices: number[]): MarketStats | null {
  if (prices.length === 0) return null;
  const sorted = [...prices].sort((a, b) => a - b);
  return {
    min: sorted[0],
    median: Math.round(quantile(sorted, 0.5)),
    average: Math.round(sorted.reduce((sum, p) => sum + p, 0) / sorted.length),
    max: sorted[sorted.length - 1],
    count: sorted.length,
  };
}

/** Linear-interpolated quantile of an ascending array. */
export function quantile(sorted: number[], q: number): number {
  const index = (sorted.length - 1) * q;
  const lower = Math.floor(index);
  const upper = Math.ceil(index);
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (index - lower);
}

/** Where a price sits relative to the market; "average" means within 5% of the median. */
export function positionOf(price: number, stats: MarketStats): Position {
  if (price < stats.min) return 'below_min';
  if (price > stats.max) return 'above_max';
  if (price < stats.median * 0.95) return 'below_average';
  if (price > stats.median * 1.05) return 'above_average';
  return 'average';
}

/** Share of competitors (0–100) who charge more than `price`. */
export function cheaperThanPercent(price: number, prices: number[]): number {
  if (prices.length === 0) return 0;
  return Math.round((prices.filter((p) => p > price).length / prices.length) * 100);
}

/** 1-based place of `price` in the ascending price list (ties rank after existing offers). */
export function rankOf(price: number, prices: number[]): number {
  return prices.filter((p) => p <= price).length + 1;
}
