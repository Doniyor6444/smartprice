import { Inject, Injectable, Logger } from '@nestjs/common';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';
import { APP_CONFIG, AppConfig } from '../../common/config';
import { PrismaService } from '../../common/prisma.service';
import { RedisService } from '../../common/redis.service';
import { hasCyrillic, latinToCyrillic, normalizeName } from '../../common/translit';
import { AiService } from '../ai/ai.service';
import { CollectorService } from '../collector/collector.service';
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
  stopped: boolean;
}

const PRODUCT_TIMEOUT_MS = 60_000;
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
  async refresh(signal?: AbortSignal, only?: string[]): Promise<CatalogSummary> {
    const wanted = only?.length ? new Set(only.map(normalizeName)) : null;
    const products = wanted ? this.products.filter((p) => wanted.has(normalizeName(p.name))) : this.products;
    const useAi = this.config.CATALOG_USE_AI && this.ai.available;
    const summary: CatalogSummary = { products: 0, added: 0, refreshed: 0, failed: 0, verified: useAi, stopped: false };

    for (const product of products) {
      if (signal?.aborted) {
        summary.stopped = true;
        break;
      }
      try {
        const timeout = AbortSignal.timeout(PRODUCT_TIMEOUT_MS);
        const result = await this.refreshProduct(product, useAi, signal ? AbortSignal.any([signal, timeout]) : timeout);
        summary.added += result.added;
        summary.refreshed += result.refreshed;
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

  private async refreshProduct(product: CatalogProduct, useAi: boolean, signal: AbortSignal): Promise<{ added: number; refreshed: number }> {
    const key = normalizeName(product.name);
    const target = { name: product.name, normalizedName: key, unit: null, searchQueries: product.searchQueries };
    const raw = await this.collector.search(target, signal);
    if (raw.length === 0) return { added: 0, refreshed: 0 };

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
    const fresh = raw.filter((listing) => {
      const known = storedByUrl.get(listing.url);
      return known ? useAi && !known.verified : !rejected.has(listing.url);
    });
    const accepted = await this.collector.judgeOffers(target, fresh, { signal, useAi });
    await this.market.storeListings(key, accepted);

    const acceptedUrls = new Set(accepted.map((a) => a.url));
    const newlyRejected = fresh.filter((listing) => !acceptedUrls.has(listing.url)).map((listing) => listing.url);
    // Only a model's "no" is acted on: the rules are too crude to rule an offer out for a month.
    if (useAi && newlyRejected.length > 0) {
      // Offers that had passed the rules but the model now turns down are not this product: drop them.
      await this.prisma.listing.deleteMany({ where: { url: { in: newlyRejected }, verified: false } });
      await this.redis.client
        .multi()
        .sadd(rejectedKey, ...newlyRejected)
        .expire(rejectedKey, REJECTED_TTL_SECONDS)
        .exec()
        .catch(() => undefined);
    }
    return { added: accepted.filter((a) => !storedByUrl.has(a.url)).length, refreshed };
  }
}

/** Waits between products so the sources are not hammered; returns early when the run is cancelled. */
function pause(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((done) => {
    if (ms <= 0 || signal?.aborted) return done();
    const timer = setTimeout(done, ms);
    signal?.addEventListener('abort', () => (clearTimeout(timer), done()), { once: true });
  });
}
