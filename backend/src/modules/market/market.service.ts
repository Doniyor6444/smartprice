import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import type { Job as JobRow, Listing, Product } from '@prisma/client';
import { APP_CONFIG, AppConfig } from '../../common/config';
import { AppError } from '../../common/errors';
import { newId } from '../../common/ids';
import { Locale, Localized, t } from '../../common/i18n';
import { PrismaService } from '../../common/prisma.service';
import { normalizeName } from '../../common/translit';
import { AiService } from '../ai/ai.service';
import { CollectorService } from '../collector/collector.service';
import { WebPriceSearch } from '../collector/web-search';
import type { JudgedListing } from '../collector/listing-judge';
import { JobService } from '../job/job.service';
import { ProductNormalizer } from '../product/product-normalizer';
import { ProductService } from '../product/product.service';
import { computeStats, dedupeOffers, MarketStats, MIN_OFFERS, rankOf, removeOutliers, withinCostBand } from './stats';

export type MarketStatus = 'ready' | 'collecting' | 'insufficient' | 'not_started';

export interface ShopRow {
  rank: number;
  name: string;
  title?: string;
  price: number;
  unit?: string | null;
  source?: string;
  sourceName?: string;
  url?: string;
  collectedAt?: string;
  /** Brand, new/used and variant, when the offer states them. */
  brand?: string | null;
  condition?: string | null;
  details?: string | null;
  isYou: boolean;
}

export type ExclusionReason = 'duplicate' | 'used' | 'outlier' | 'cost_band';

export interface ExcludedOffer {
  listing: Listing;
  reason: ExclusionReason;
}

export interface MarketSnapshot {
  status: MarketStatus;
  stats: MarketStats | null;
  /** Competitor offers after de-duplication and outlier removal, cheapest first. */
  offers: Listing[];
  /** Offers that were found but are not part of the figures, with the reason, cheapest first. */
  excluded: ExcludedOffer[];
}

/** Stored offers this similar to the product's canonical name are trusted without a new search. */
const KEY_SIMILARITY = 0.6;
/** With this many stored offers the answer is instant; fewer triggers a live search. */
const ENOUGH_STORED = 5;
const MAX_AGE_DAYS = 30;

@Injectable()
export class MarketService {
  private readonly logger = new Logger(MarketService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: JobService,
    private readonly products: ProductService,
    private readonly collector: CollectorService,
    private readonly normalizer: ProductNormalizer,
    private readonly ai: AiService,
    private readonly web: WebPriceSearch,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {
    this.jobs.register('market', (job) => this.runCollection(job));
  }

  /** Answers from stored offers when there are enough of them; otherwise queues a live search. */
  async analyze(product: Product): Promise<JobRow> {
    // Pressing the button is the user's decision; the only hard requirement is something to price.
    const confirmed = await this.prisma.cost.count({ where: { productId: product.id, status: 'confirmed' } });
    if (confirmed === 0) throw new AppError('MARKET_NOT_READY', HttpStatus.CONFLICT);

    const active = await this.jobs.findActive(product.id, 'market');
    if (active) return active;

    // With a model at hand only offers it has checked may skip the live search; without one, rule-matched offers are the best there is.
    const stored = (await this.findStored(product)).filter((l) => l.verified || !this.ai.available);
    if (stored.length >= ENOUGH_STORED) {
      await this.saveResult(product.id, stored.map((l) => l.id));
      return this.jobs.createFinished(product.id, 'market', stored.length);
    }

    await this.products.setStage(product.id, 'analyzing_market');
    return this.jobs.enqueue(product.id, 'market');
  }

  /**
   * Looks the product up on the web as soon as it is created and stores what a model confirms. By the time
   * the user starts the analysis the web offers are already among the stored ones, so shop prices are part
   * of an instant answer too, and the chat's online check finds the search done. Never throws.
   */
  async prefetch(productId: string): Promise<void> {
    try {
      if (!this.web.enabled) return;
      const product = await this.prisma.product.findUniqueOrThrow({ where: { id: productId } });
      const key = normalizeName(product.normalizedName ?? product.name);
      const found = await this.web.search(product.name);
      if (found.length === 0) return;
      const judged = await this.collector.judgeOffers({ name: product.name, normalizedName: key, unit: product.unit }, found, { signal: AbortSignal.timeout(this.config.MARKET_JOB_TIMEOUT_MS) });
      await this.storeListings(key, judged);
    } catch (error) {
      this.logger.warn(`web prefetch for ${productId} failed: ${(error as Error).message}`);
    }
  }

  /** `unitCost`, when known, lets offers for a different kind of product be recognised by their price. */
  async snapshot(product: Product, unitCost?: number | null): Promise<MarketSnapshot> {
    const result = await this.prisma.marketResult.findUnique({ where: { productId: product.id } });
    if (!result) return { status: product.stage === 'analyzing_market' ? 'collecting' : 'not_started', stats: null, offers: [], excluded: [] };

    const listings = await this.prisma.listing.findMany({ where: { id: { in: result.listingIds }, isWholesale: false } });
    const byId = new Map(listings.map((l) => [l.id, l]));
    const excluded: ExcludedOffer[] = [];
    /** Applies one filter and records what it removed and why. */
    const step = <T extends { id: string }>(before: T[], after: T[], reason: ExclusionReason): T[] => {
      const kept = new Set(after.map((o) => o.id));
      for (const offer of before) if (!kept.has(offer.id)) excluded.push({ listing: byId.get(offer.id) as Listing, reason });
      return after;
    };

    const priced = listings.map((l) => ({ ...l, price: Number(l.price) }));
    const unique = step(priced, dedupeOffers(priced), 'duplicate');
    const firstHand = step(unique, withoutUsed(unique), 'used');
    // Quartile filter before the cost band: applied after it, it would also trim genuine offers from a small, tight set.
    const typical = step(firstHand, removeOutliers(firstHand), 'outlier');
    const comparable = step(typical, withinCostBand(typical, unitCost), 'cost_band');

    const byPrice = (a: Listing, b: Listing) => Number(a.price) - Number(b.price);
    excluded.sort((a, b) => byPrice(a.listing, b.listing));
    const offers = comparable.map((o) => byId.get(o.id) as Listing).sort(byPrice);
    if (offers.length < MIN_OFFERS) return { status: 'insufficient', stats: null, offers: [], excluded };
    return { status: 'ready', stats: computeStats(offers.map((o) => Number(o.price))), offers, excluded };
  }

  /** The market table as the client shows it, with the seller's own row placed by price. */
  view(snapshot: MarketSnapshot, yourPrice: number | null, locale: Locale) {
    const prices = snapshot.offers.map((o) => Number(o.price));
    const row = (offer: Listing, index: number): ShopRow => ({
      rank: index + 1,
      name: displayShopName(offer.shopName, offer.sourceName),
      title: offer.title,
      price: Number(offer.price),
      unit: offer.unit,
      source: offer.sourceType,
      sourceName: offer.sourceName,
      url: offer.url.replace(/#offer-\d+$/, ''),
      collectedAt: offer.collectedAt.toISOString(),
      brand: offer.brand,
      condition: offer.condition,
      details: offer.details,
      isYou: false,
    });
    const shops: ShopRow[] = snapshot.offers.map(row);
    if (snapshot.status === 'ready' && yourPrice !== null) {
      const rank = rankOf(yourPrice, prices);
      shops.splice(rank - 1, 0, { rank, name: t('YOU', locale), price: yourPrice, isYou: true });
      shops.forEach((shop, index) => (shop.rank = index + 1));
    }
    const dates = snapshot.offers.map((o) => o.collectedAt.getTime());
    const reasons = countBy(snapshot.excluded.map((e) => e.reason));
    const sources = Object.entries(countBy(snapshot.offers.map((o) => o.sourceName)))
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);
    return {
      status: snapshot.status,
      stats: snapshot.stats,
      shops,
      /** What the figures stand on: how many offers were found, how many are counted, from where, and why the rest are not. */
      basis: {
        found: snapshot.offers.length + snapshot.excluded.length,
        counted: snapshot.offers.length,
        excluded: { duplicate: reasons.duplicate ?? 0, used: reasons.used ?? 0, outlier: reasons.outlier ?? 0, costBand: reasons.cost_band ?? 0 },
        sources,
        text: basisText(snapshot.offers.length, sources, reasons, locale),
      },
      /** The counted offers grouped by brand, biggest group first. */
      brands: groupStats(snapshot.offers, (o) => o.brand),
      /** Offers that were found but left out of the figures, each with the reason. */
      excluded: snapshot.excluded.map(({ listing, reason }, index) => ({ ...row(listing, index), reason, reasonText: REASON_TEXT[reason][locale] })),
      collectedFrom: dates.length ? new Date(Math.min(...dates)).toISOString() : null,
      collectedTo: dates.length ? new Date(Math.max(...dates)).toISOString() : null,
    };
  }

  /** Offers already in the database for this product (pre-collected or from an earlier search). */
  async findStored(product: Product): Promise<Listing[]> {
    const key = normalizeName(product.normalizedName ?? product.name);
    const since = new Date(Date.now() - MAX_AGE_DAYS * 86_400_000);
    const rows = await this.prisma.$queryRaw<Listing[]>`
      SELECT id, product_key AS "productKey", source_type AS "sourceType", source_name AS "sourceName",
             shop_name AS "shopName", title, price, unit, is_wholesale AS "isWholesale", verified, url, region,
             brand, condition, details, collected_at AS "collectedAt"
      FROM listings
      WHERE similarity(product_key, ${key}) >= ${KEY_SIMILARITY}
        AND is_wholesale = false
        AND collected_at >= ${since}
      ORDER BY similarity(product_key, ${key}) DESC, collected_at DESC
      LIMIT 300`;
    return rows.filter((row) => sameModel(key, row.productKey) && sameBrand(product.brand, row, key));
  }

  /**
   * Saves offers under the product's canonical name; a re-collected offer refreshes its price and date.
   * An offer matched by rules only never downgrades one a model already checked.
   */
  async storeListings(productKey: string, listings: JudgedListing[]): Promise<string[]> {
    const ids: string[] = [];
    for (const listing of listings) {
      const data = {
        productKey,
        sourceType: listing.sourceType,
        sourceName: listing.sourceName,
        shopName: listing.shopName.slice(0, 120),
        title: listing.title.slice(0, 200),
        price: BigInt(listing.price),
        unit: listing.unit,
        isWholesale: listing.isWholesale,
        region: listing.region ?? null,
        // Only a model fills these in; an offer re-read by rules keeps what a model said about it earlier.
        ...(listing.brand !== undefined ? { brand: listing.brand } : {}),
        ...(listing.condition !== undefined ? { condition: listing.condition } : {}),
        ...(listing.details !== undefined ? { details: listing.details } : {}),
        collectedAt: new Date(),
      };
      const row = await this.prisma.listing.upsert({
        where: { url: listing.url },
        create: { id: newId('lst'), url: listing.url, verified: listing.verified, ...data },
        update: listing.verified ? { ...data, verified: true } : data,
        select: { id: true },
      });
      ids.push(row.id);
    }
    return ids;
  }

  private async runCollection(job: JobRow): Promise<void> {
    let product = await this.prisma.product.findUniqueOrThrow({ where: { id: job.productId } });
    try {
      if (!product.normalizedName || product.searchQueries.length === 0) {
        const normalized = await this.normalizer.normalize(product.name);
        product = await this.prisma.product.update({
          where: { id: product.id },
          data: { normalizedName: normalized.normalizedName, brand: product.brand ?? normalized.brand, searchQueries: normalized.searchQueries, category: product.category ?? (normalized.category || null) },
        });
      }
      const key = normalizeName(product.normalizedName ?? product.name);
      await this.jobs.progress(job.id, 15, 'STEP_SEARCHING');

      const collected = await this.collector.collect(
        { name: product.name, normalizedName: key, unit: product.unit, searchQueries: product.searchQueries },
        (p) => this.jobs.progress(job.id, p.stage === 'searching' ? 45 : 85, p.stage === 'searching' ? 'STEP_EXTRACTING' : 'STEP_MATCHING', p.found),
        { signal: AbortSignal.timeout(this.config.MARKET_JOB_TIMEOUT_MS) },
      );
      await this.storeListings(key, collected);

      const all = preferVerified(await this.findStored(product));
      await this.saveResult(product.id, all.map((l) => l.id));
      await this.jobs.progress(job.id, 95, 'STEP_MATCHING', all.length);
    } catch (error) {
      // The report must still work without market data: record "nothing found" and move on.
      this.logger.warn(`market collection for ${product.id} failed: ${(error as Error).message}`);
      const existing = preferVerified(await this.findStored(product));
      await this.saveResult(product.id, existing.map((l) => l.id));
      throw error;
    }
  }

  private async saveResult(productId: string, listingIds: string[]): Promise<void> {
    const status = listingIds.length >= MIN_OFFERS ? 'ready' : 'insufficient';
    await this.prisma.marketResult.upsert({
      where: { productId },
      create: { productId, status, listingIds },
      update: { status, listingIds, createdAt: new Date() },
    });
    await this.products.setStage(productId, 'done');
  }
}

const REASON_TEXT: Record<ExclusionReason, Localized> = {
  duplicate: { uz: "Takror e'lon", 'uz-Cyrl': 'Такрор эълон', ru: 'Повтор объявления' },
  used: { uz: 'Ishlatilgan mahsulot', 'uz-Cyrl': 'Ишлатилган маҳсулот', ru: 'Б/у товар' },
  outlier: { uz: 'Narxi bozordan keskin farq qiladi', 'uz-Cyrl': 'Нархи бозордан кескин фарқ қилади', ru: 'Цена резко отличается от рынка' },
  cost_band: { uz: 'Narxi tannarxingizdan 10 barobar farq qiladi: boshqa turdagi mahsulot', 'uz-Cyrl': 'Нархи таннархингиздан 10 баробар фарқ қилади: бошқа турдаги маҳсулот', ru: 'Цена отличается от вашей себестоимости в 10 раз: другой товар' },
};

/**
 * Second-hand offers are a different market from new goods. When enough first-hand offers exist they are
 * compared on their own; with too few of them everything is kept, since a thin market is better than none.
 */
export function withoutUsed<T extends { condition: string | null }>(offers: T[]): T[] {
  const firstHand = offers.filter((o) => o.condition !== 'used');
  return firstHand.length >= MIN_OFFERS && firstHand.length < offers.length ? firstHand : offers;
}

function countBy(values: string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const value of values) counts[value] = (counts[value] ?? 0) + 1;
  return counts;
}

/** Price figures per group (brand), for groups named in at least one offer; biggest first, eight at most. */
function groupStats(offers: Listing[], keyOf: (offer: Listing) => string | null) {
  const groups = new Map<string, { name: string; prices: number[] }>();
  for (const offer of offers) {
    const name = keyOf(offer)?.trim();
    if (!name) continue;
    const group = groups.get(name.toLowerCase()) ?? { name, prices: [] };
    group.prices.push(Number(offer.price));
    groups.set(name.toLowerCase(), group);
  }
  return [...groups.values()]
    .map(({ name, prices }) => ({ name, ...(computeStats(prices) as MarketStats) }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);
}

/** One or two sentences a seller can read: where the average comes from and what was left out. */
function basisText(counted: number, sources: { name: string; count: number }[], reasons: Record<string, number>, locale: Locale): string {
  if (counted === 0) return '';
  const from = sources
    .slice(0, 5)
    .map((s) => `${s.name} ${s.count}`)
    .join(', ');
  const left = Object.values(reasons).reduce((sum, n) => sum + n, 0);
  const parts: Record<Locale, string[]> = {
    uz: [
      `O'rtacha narx ${counted} ta e'londan hisoblandi (${from}).`,
      left ? `${left} ta e'lon hisobga olinmadi: takror, ishlatilgan yoki narxi bozordan keskin farq qiladiganlar.` : '',
    ],
    'uz-Cyrl': [
      `Ўртача нарх ${counted} та эълондан ҳисобланди (${from}).`,
      left ? `${left} та эълон ҳисобга олинмади: такрор, ишлатилган ёки нархи бозордан кескин фарқ қиладиганлар.` : '',
    ],
    ru: [
      `Средняя цена посчитана по ${counted} объявлениям (${from}).`,
      left ? `${left} объявлений не учтены: повторы, б/у или с ценой, резко отличающейся от рынка.` : '',
    ],
  };
  return parts[locale].filter(Boolean).join(' ');
}

/**
 * Names that differ only in a model number look alike to the trigram search ("galaxy a55" and "galaxy a35"),
 * yet they are different products: every word with a digit in one name must appear in the other.
 */
export function sameModel(key: string, other: string): boolean {
  const models = (name: string) => name.split(' ').filter((word) => /\d/.test(word));
  const [a, b] = [models(key), models(other)];
  return a.every((word) => b.includes(word)) && b.every((word) => a.includes(word));
}

/**
 * When the seller named a brand, an offer that names another brand is a different product. Offers that
 * name no brand are kept only if they were collected for exactly this product.
 */
export function sameBrand(brand: string | null, offer: { brand: string | null; title: string; productKey: string }, key?: string): boolean {
  if (!brand) return true;
  const wanted = normalizeName(brand);
  if (offer.brand) return normalizeName(offer.brand).includes(wanted) || wanted.includes(normalizeName(offer.brand));
  return normalizeName(offer.title).includes(wanted) || (key !== undefined && offer.productKey === key);
}

/** Offers matched by rules only are a fallback: they are used when checked offers alone cannot make a market. */
function preferVerified(listings: Listing[]): Listing[] {
  const verified = listings.filter((l) => l.verified);
  return verified.length >= MIN_OFFERS ? verified : listings;
}

/** Sellers who registered under a phone number are shown by their source instead of the number. */
function displayShopName(shopName: string, sourceName: string): string {
  const name = shopName.trim();
  return /^\+?[\d\s()-]{7,}$/.test(name) || name.length === 0 ? `${sourceName} sotuvchisi` : name.slice(0, 120);
}
