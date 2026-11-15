import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import type { Job as JobRow, Listing, Product } from '@prisma/client';
import { APP_CONFIG, AppConfig } from '../../common/config';
import { AppError } from '../../common/errors';
import { newId } from '../../common/ids';
import { Locale, t } from '../../common/i18n';
import { PrismaService } from '../../common/prisma.service';
import { normalizeName } from '../../common/translit';
import { AiService } from '../ai/ai.service';
import { CollectorService } from '../collector/collector.service';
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
  isYou: boolean;
}

export interface MarketSnapshot {
  status: MarketStatus;
  stats: MarketStats | null;
  /** Competitor offers after de-duplication and outlier removal, cheapest first. */
  offers: Listing[];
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

  /** `unitCost`, when known, lets offers for a different kind of product be recognised by their price. */
  async snapshot(product: Product, unitCost?: number | null): Promise<MarketSnapshot> {
    const result = await this.prisma.marketResult.findUnique({ where: { productId: product.id } });
    if (!result) return { status: product.stage === 'analyzing_market' ? 'collecting' : 'not_started', stats: null, offers: [] };

    const listings = await this.prisma.listing.findMany({ where: { id: { in: result.listingIds }, isWholesale: false } });
    // Quartile filter first: applied after the band it would also trim genuine offers from a small, tight set.
    const offers = withinCostBand(removeOutliers(dedupeOffers(listings.map((l) => ({ ...l, price: Number(l.price) })))), unitCost)
      .sort((a, b) => a.price - b.price)
      .map((o) => listings.find((l) => l.id === o.id) as Listing);
    if (offers.length < MIN_OFFERS) return { status: 'insufficient', stats: null, offers: [] };
    return { status: 'ready', stats: computeStats(offers.map((o) => Number(o.price))), offers };
  }

  /** The market table as the client shows it, with the seller's own row placed by price. */
  view(snapshot: MarketSnapshot, yourPrice: number | null, locale: Locale) {
    const prices = snapshot.offers.map((o) => Number(o.price));
    const shops: ShopRow[] = snapshot.offers.map((offer, index) => ({
      rank: index + 1,
      name: displayShopName(offer.shopName, offer.sourceName),
      title: offer.title,
      price: Number(offer.price),
      unit: offer.unit,
      source: offer.sourceType,
      sourceName: offer.sourceName,
      url: offer.url,
      collectedAt: offer.collectedAt.toISOString(),
      isYou: false,
    }));
    if (snapshot.status === 'ready' && yourPrice !== null) {
      const rank = rankOf(yourPrice, prices);
      shops.splice(rank - 1, 0, { rank, name: t('YOU', locale), price: yourPrice, isYou: true });
      shops.forEach((row, index) => (row.rank = index + 1));
    }
    const dates = snapshot.offers.map((o) => o.collectedAt.getTime());
    return {
      status: snapshot.status,
      stats: snapshot.stats,
      shops,
      collectedFrom: dates.length ? new Date(Math.min(...dates)).toISOString() : null,
      collectedTo: dates.length ? new Date(Math.max(...dates)).toISOString() : null,
    };
  }

  /** Offers already in the database for this product (pre-collected or from an earlier search). */
  async findStored(product: Product): Promise<Listing[]> {
    const key = normalizeName(product.normalizedName ?? product.name);
    const since = new Date(Date.now() - MAX_AGE_DAYS * 86_400_000);
    return this.prisma.$queryRaw<Listing[]>`
      SELECT id, product_key AS "productKey", source_type AS "sourceType", source_name AS "sourceName",
             shop_name AS "shopName", title, price, unit, is_wholesale AS "isWholesale", verified, url, region,
             collected_at AS "collectedAt"
      FROM listings
      WHERE similarity(product_key, ${key}) >= ${KEY_SIMILARITY}
        AND is_wholesale = false
        AND collected_at >= ${since}
      ORDER BY similarity(product_key, ${key}) DESC, collected_at DESC
      LIMIT 200`;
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
          data: { normalizedName: normalized.normalizedName, searchQueries: normalized.searchQueries, category: product.category ?? (normalized.category || null) },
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
