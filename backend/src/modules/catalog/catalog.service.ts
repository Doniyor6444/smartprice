import { Inject, Injectable, Logger } from '@nestjs/common';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';
import { APP_CONFIG, AppConfig } from '../../common/config';
import { PrismaService } from '../../common/prisma.service';
import { RedisService } from '../../common/redis.service';
import { hasCyrillic, latinToCyrillic, normalizeName } from '../../common/translit';
import { AiService } from '../ai/ai.service';
import { CollectorService, worthReading } from '../collector/collector.service';
import { MarketService } from '../market/market.service';

const fileSchema = z.object({ categories: z.record(z.string(), z.array(z.string().min(1))) });

export interface CatalogProduct {
  category: string;
  /** Canonical name in Uzbek Latin; its normalised form is the key offers are stored under. */
  name: string;
  searchQueries: string[];
}

export interface CatalogSummary {
  products: number;
  /** Offers seen for the first time and stored. */
  added: number;
  /** Offers already stored whose date (and price, where the source publishes one) was refreshed. */
  refreshed: number;
  failed: number;
  /** True when a model checked the new offers; false when they were matched by rules only. */
  verified: boolean;
  /** Offers a model read in this run. */
  aiOffers: number;
  /** True when the run used up its model budget and finished the remaining products by rules. */
  aiBudgetSpent: boolean;
  stopped: boolean;
}

export interface CatalogOptions {
  /** Only these products (by name). */
  names?: string[];
  /** Only these categories of the catalogue file. */
  categories?: string[];
  /** Read every offer again, including the ones already stored: after the matching rules have changed. */
  rejudge?: boolean;
  /** Also look each product up on the open web (a paid search per product). */
  web?: boolean;
  /** Overrides CATALOG_AI_MAX_OFFERS for this run. */
  aiMaxOffers?: number;
  /** Called after each product, for a progress line on the console. */
  onProduct?: (line: string) => void;
}

interface ProductResult {
  added: number;
  refreshed: number;
  /** Offers the sources returned, and how many of them a model read. */
  found: number;
  aiOffers: number;
}

const PRODUCT_TIMEOUT_MS = 90_000;
/** In bulk the model is given the top of each offer only: that is where the product and its price are named. */
const BULK_TEXT_LIMIT = 350;
/** How long an offer judged not to be the product is remembered, so it is not judged again every night. */
const REJECTED_TTL_SECONDS = 30 * 86_400;

/** "futbolka|футболка" → the product with its Uzbek and Russian search phrases. */
export function parseCatalog(raw: unknown): CatalogProduct[] {
  const { categories } = fileSchema.parse(raw);
  const products: CatalogProduct[] = [];
  const seen = new Set<string>();
  for (const [category, entries] of Object.entries(categories)) {
    for (const entry of entries) {
      const [name, ...extra] = entry.split('|').map((part) => part.trim()).filter(Boolean);
      const key = normalizeName(name ?? '');
      if (!key || seen.has(key)) continue;
      seen.add(key);
      const queries = [name, ...extra];
      if (!queries.some(hasCyrillic)) queries.push(latinToCyrillic(name));
      products.push({ category, name, searchQueries: [...new Set(queries)] });
    }
  }
  return products;
}

/**
 * Keeps offers for a fixed list of common products fresh, so that most users get an answer from
 * the database instead of waiting for a live search. Runs on a schedule in the worker.
 */
@Injectable()
export class CatalogService {
  private readonly logger = new Logger(CatalogService.name);
  readonly products: CatalogProduct[];

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly collector: CollectorService,
    private readonly market: MarketService,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly ai: AiService,
  ) {
    const file = resolve(process.cwd(), config.DATA_DIR, 'catalog.json');
    this.products = parseCatalog(JSON.parse(readFileSync(file, 'utf8')));
  }

  /**
   * Searches every source for each catalogue product, one product at a time with a pause in between.
   * Only offers not seen before are matched and priced, so a nightly run costs little even with a model.
   */
  async refresh(signal?: AbortSignal, options: CatalogOptions = {}): Promise<CatalogSummary> {
    const wanted = options.names?.length ? new Set(options.names.map(normalizeName)) : null;
    const categories = options.categories?.length ? new Set(options.categories) : null;
    // Category by category in turn, so that a run that spends its model budget has covered every category evenly.
    const products = interleaveByCategory(this.products.filter((p) => (!wanted || wanted.has(normalizeName(p.name))) && (!categories || categories.has(p.category))));
    const useAi = this.config.CATALOG_USE_AI && this.ai.available;
    const aiMaxOffers = options.aiMaxOffers ?? this.config.CATALOG_AI_MAX_OFFERS;
    const summary: CatalogSummary = { products: 0, added: 0, refreshed: 0, failed: 0, verified: useAi, aiOffers: 0, aiBudgetSpent: false, stopped: false };

    for (const product of products) {
      if (signal?.aborted) {
        summary.stopped = true;
        break;
      }
      try {
        const timeout = AbortSignal.timeout(PRODUCT_TIMEOUT_MS);
        const aiBudget = useAi ? Math.max(0, aiMaxOffers - summary.aiOffers) : 0;
        if (useAi && aiBudget === 0) summary.aiBudgetSpent = true;
        const result = await this.refreshProduct(product, aiBudget, signal ? AbortSignal.any([signal, timeout]) : timeout, options);
        summary.added += result.added;
        summary.refreshed += result.refreshed;
        summary.aiOffers += result.aiOffers;
        options.onProduct?.(`${product.category}/${product.name}: found ${result.found}, model read ${result.aiOffers}, added ${result.added}, refreshed ${result.refreshed}`);
      } catch (error) {
        summary.failed++;
        this.logger.warn(`catalogue product "${product.name}" failed: ${(error as Error).message}`);
      }
      summary.products++;
      await pause(this.config.CATALOG_DELAY_MS, signal);
    }
    this.logger.log(`Catalogue refreshed: ${JSON.stringify(summary)}`);
    return summary;
  }

  /** `aiBudget` is how many offers a model may still read in this run; 0 means this product is read by rules. */
  private async refreshProduct(product: CatalogProduct, aiBudget: number, signal: AbortSignal, options: CatalogOptions): Promise<ProductResult> {
    const key = normalizeName(product.name);
    const target = { name: product.name, normalizedName: key, unit: null, searchQueries: product.searchQueries };
    const useAi = aiBudget > 0;
    const rejudge = Boolean(options.rejudge) && useAi;
    const raw = await this.collector.search(target, signal, Boolean(options.web));
    if (raw.length === 0) return { added: 0, refreshed: 0, found: 0, aiOffers: 0 };

    const stored = await this.prisma.listing.findMany({ where: { url: { in: raw.map((r) => r.url) } }, select: { url: true, verified: true } });
    const storedByUrl = new Map(stored.map((row) => [row.url, row]));
    const rejectedKey = this.redis.key('catalog', 'rejected', key);
    const rejected = new Set(await this.redis.client.smembers(rejectedKey).catch(() => [] as string[]));

    // Already stored: keep the earlier verdict, refresh the date and any price the source publishes itself.
    let refreshed = 0;
    for (const listing of raw) {
      if (!storedByUrl.has(listing.url)) continue;
      await this.prisma.listing.update({
        where: { url: listing.url },
        data: { collectedAt: new Date(), ...(listing.price !== undefined ? { price: BigInt(listing.price) } : {}) },
      });
      refreshed++;
    }

    // A model re-checks offers that so far only passed the rules; everything else is judged once.
    const fresh = rejudge
      ? raw
      : raw.filter((listing) => {
          const known = storedByUrl.get(listing.url);
          return known ? useAi && !known.verified : !rejected.has(listing.url);
        });
    if (!useAi) {
      const accepted = await this.collector.judgeOffers(target, fresh, { signal, useAi: false });
      await this.market.storeListings(key, accepted);
      return { added: accepted.filter((a) => !storedByUrl.has(a.url)).length, refreshed, found: raw.length, aiOffers: 0 };
    }

    // The model reads only offers that name the product near the top, and no more than the run has left to spend.
    // What does not fit stays unjudged and comes up again on the next run.
    const readable = worthReading(target, fresh);
    const read = readable.slice(0, aiBudget);
    const accepted = await this.collector.judgeOffers(target, read, { signal, useAi: true, model: this.config.CATALOG_JUDGE_MODEL, textLimit: BULK_TEXT_LIMIT });
    await this.market.storeListings(key, accepted);

    const acceptedUrls = new Set(accepted.map((a) => a.url));
    const postponed = new Set(readable.slice(aiBudget).map((listing) => listing.url));
    const newlyRejected = fresh.filter((listing) => !acceptedUrls.has(listing.url) && !postponed.has(listing.url)).map((listing) => listing.url);
    if (newlyRejected.length > 0) {
      // Offers that had passed the rules but the model now turns down are not this product: drop them.
      // A full re-read also withdraws offers an earlier, laxer reading had accepted for this product.
      await this.prisma.listing.deleteMany({ where: { url: { in: newlyRejected }, ...(rejudge ? { productKey: key } : { verified: false }) } });
      await this.redis.client
        .multi()
        .sadd(rejectedKey, ...newlyRejected)
        .expire(rejectedKey, REJECTED_TTL_SECONDS)
        .exec()
        .catch(() => undefined);
    }
    return { added: accepted.filter((a) => !storedByUrl.has(a.url)).length, refreshed, found: raw.length, aiOffers: read.length };
  }
}

/** First product of every category, then the second of every category, and so on. */
export function interleaveByCategory(products: CatalogProduct[]): CatalogProduct[] {
  const groups = new Map<string, CatalogProduct[]>();
  for (const product of products) groups.set(product.category, [...(groups.get(product.category) ?? []), product]);
  const lists = [...groups.values()];
  const longest = Math.max(0, ...lists.map((list) => list.length));
  const ordered: CatalogProduct[] = [];
  for (let i = 0; i < longest; i++) for (const list of lists) if (list[i]) ordered.push(list[i]);
  return ordered;
}

/** Waits between products so the sources are not hammered; returns early when the run is cancelled. */
function pause(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((done) => {
    if (ms <= 0 || signal?.aborted) return done();
    const timer = setTimeout(done, ms);
    signal?.addEventListener('abort', () => (clearTimeout(timer), done()), { once: true });
  });
}
