import { Inject, Injectable, Logger } from '@nestjs/common';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { APP_CONFIG, AppConfig } from '../../common/config';
import { buildAdapters } from './adapters';
import { JudgedListing, JudgeTarget, ListingJudge } from './listing-judge';
import type { RawListing, SourceAdapter, SourcesConfig } from './types';

export interface CollectTarget extends JudgeTarget {
  searchQueries: string[];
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
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly judge: ListingJudge,
  ) {
    const file = resolve(process.cwd(), config.DATA_DIR, 'sources.json');
    this.adapters = buildAdapters(JSON.parse(readFileSync(file, 'utf8')) as SourcesConfig);
    this.logger.log(`Market sources: ${this.adapters.map((a) => a.name).join(', ') || 'none'}`);
  }

  /** Test seam: replace the live sources. */
  useAdapters(adapters: SourceAdapter[]): void {
    this.adapters = adapters;
  }

  async collect(target: CollectTarget, onProgress: (p: CollectProgress) => void | Promise<void>, signal?: AbortSignal): Promise<JudgedListing[]> {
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
    const found = (await Promise.all(searches)).flat();

    const byUrl = new Map<string, RawListing>();
    for (const listing of found) if (listing.url && !byUrl.has(listing.url)) byUrl.set(listing.url, listing);
    const raw = [...byUrl.values()].slice(0, MAX_RAW_LISTINGS);
    await onProgress({ stage: 'searching', found: raw.length });
    if (raw.length === 0) return [];

    const judged = await this.judge.judge(target, raw, this.config.USD_RATE, signal);
    await onProgress({ stage: 'judging', found: judged.length });
    return judged;
  }
}
