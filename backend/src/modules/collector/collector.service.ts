import { Inject, Injectable, Logger } from '@nestjs/common';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { APP_CONFIG, AppConfig } from '../../common/config';
import { buildAdapters } from './adapters';
import { ReferenceService } from '../reference/reference.service';
import { JudgedListing, JudgeTarget, ListingJudge } from './listing-judge';
import type { RawListing, SourceAdapter, SourcesConfig } from './types';
import { WebPriceSearch } from './web-search';

export interface CollectTarget extends JudgeTarget {
  searchQueries: string[];
}

export { worthReading } from './listing-judge';

export interface CollectOptions {
  signal?: AbortSignal;
  /** False for bulk collection: offers are matched and priced by rules, without model calls. */
  useAi?: boolean;
  /** False skips the live web search (bulk collection, where a paid search per product adds up). Defaults to `useAi`. */
  web?: boolean;
  /** Model to read the offers with, instead of the default for live requests. */
  model?: string;
  /** How much of each offer's text the model is given. */
  textLimit?: number;
}

export interface CollectProgress {
  stage: 'searching' | 'judging';
  found: number;
}

const MAX_QUERIES = 3;
const PER_SEARCH_LIMIT = 30;
const MAX_RAW_LISTINGS = 150;

/** Searches every configured source in parallel and returns comparable, priced competitor offers. */
@Injectable()
export class CollectorService {
  private readonly logger = new Logger(CollectorService.name);
  private adapters: SourceAdapter[];

  constructor(
    @Inject(APP_CONFIG) config: AppConfig,
    private readonly judge: ListingJudge,
    private readonly reference: ReferenceService,
    private readonly web: WebPriceSearch,
  ) {
    const file = resolve(process.cwd(), config.DATA_DIR, 'sources.json');
    this.adapters = buildAdapters(JSON.parse(readFileSync(file, 'utf8')) as SourcesConfig);
    this.logger.log(`Market sources: ${this.adapters.map((a) => a.name).join(', ') || 'none'}`);
  }

  /** Test seam: replace the live sources. */
  useAdapters(adapters: SourceAdapter[]): void {
    this.adapters = adapters;
  }

  async collect(target: CollectTarget, onProgress: (p: CollectProgress) => void | Promise<void>, options: CollectOptions = {}): Promise<JudgedListing[]> {
    const raw = await this.search(target, options.signal, options.web ?? options.useAi ?? true);
    await onProgress({ stage: 'searching', found: raw.length });
    const judged = await this.judgeOffers(target, raw, options);
    await onProgress({ stage: 'judging', found: judged.length });
    return judged;
  }

  /** Decides which raw offers are the target product and reads their prices. */
  async judgeOffers(target: JudgeTarget, raw: RawListing[], options: CollectOptions = {}): Promise<JudgedListing[]> {
    if (raw.length === 0) return [];
    return this.judge.judge(target, raw, await this.reference.usdRate(), { signal: options.signal, useAi: options.useAi ?? true, model: options.model, textLimit: options.textLimit });
  }

  /**
   * Every offer the sources return for the product's search phrases, one per link, not yet matched or priced.
   * With `web` the product is also looked up on the open web, under the name the user gave it.
   */
  async search(target: CollectTarget, signal?: AbortSignal, web = false): Promise<RawListing[]> {
    const queries = [...new Set(target.searchQueries.length ? target.searchQueries : [target.normalizedName])].slice(0, MAX_QUERIES);

    const searches = this.adapters.flatMap((adapter) =>
      queries.map(async (query) => {
        try {
          return await adapter.search(query, { limit: PER_SEARCH_LIMIT, signal });
        } catch (error) {
          // One source being down must not sink the others.
          this.logger.warn(`${adapter.name} failed for "${query}": ${(error as Error).message}`);
          return [] as RawListing[];
        }
      }),
    );
    // First in line: when the sources return more than the cap, the web offers must not be the ones cut off.
    if (web) searches.unshift(this.web.search(target.name, signal));
    const found = (await Promise.all(searches)).flat();

    const byUrl = new Map<string, RawListing>();
    for (const listing of found) if (listing.url && !byUrl.has(listing.url)) byUrl.set(listing.url, listing);
    return [...byUrl.values()].slice(0, MAX_RAW_LISTINGS);
  }
}
