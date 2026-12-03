import { Inject, Injectable, Logger } from '@nestjs/common';
import { APP_CONFIG, AppConfig } from '../../common/config';
import { newId } from '../../common/ids';
import { PrismaService } from '../../common/prisma.service';
import { normalizeName } from '../../common/translit';
import { fetchCbuRates, fetchNarxStat, fetchUzexQuotes, RateRow, referenceKey, ReferenceRow } from './sources';

export interface ReferenceHit {
  name: string;
  price: number;
  unit: string | null;
  /** Empty string for the whole country. */
  region: string;
  source: string;
  date: string;
}

/** The statistics committee's average retail price for a product it tracks. */
export interface OfficialPrice {
  name: string;
  price: number;
  unit: string | null;
  /** Empty string for the whole country. */
  region: string;
  date: string;
}

export interface RefreshSummary {
  rates: number | string;
  narxstat: number | string;
  uzex: number | string;
}

const SOURCE_LABELS: Record<string, string> = {
  narxstat: 'NarxStat: official weekly average retail price',
  uzex: 'UZEX commodity exchange: weekly wholesale quote (unit as traded, bulk goods usually per tonne)',
};
const RATE_CACHE_MS = 3_600_000;
const WRITE_CHUNK = 25;
const MAX_HITS = 10;
/** A query shorter than this matches too much by substring to be useful. */
const MIN_QUERY_LENGTH = 2;

/** Official benchmark data: the Central Bank rate, statistics-committee retail averages and exchange quotes. */
@Injectable()
export class ReferenceService {
  private readonly logger = new Logger(ReferenceService.name);
  private cachedRate?: { value: number; at: number };

  constructor(
    private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** Pulls every source. One source failing is reported in the summary and does not stop the others. */
  async refresh(signal?: AbortSignal): Promise<RefreshSummary> {
    const attempt = async (name: string, run: () => Promise<number>): Promise<number | string> => {
      try {
        return await run();
      } catch (error) {
        const message = (error as Error).message;
        this.logger.warn(`${name} refresh failed: ${message}`);
        return `failed: ${message}`;
      }
    };
    const summary: RefreshSummary = {
      rates: await attempt('CBU', async () => this.storeRates(await fetchCbuRates(undefined, signal))),
      narxstat: await attempt('NarxStat', async () => this.storePrices(await fetchNarxStat(undefined, signal))),
      uzex: await attempt('UZEX', async () => this.storePrices(await fetchUzexQuotes(undefined, signal))),
    };
    this.logger.log(`Reference data refreshed: ${JSON.stringify(summary)}`);
    return summary;
  }

  async storeRates(rows: RateRow[]): Promise<number> {
    for (const row of rows) {
      const key = { currency: row.currency, date: new Date(row.date) };
      await this.prisma.exchangeRate.upsert({ where: { currency_date: key }, create: { ...key, rate: row.rate }, update: { rate: row.rate } });
    }
    this.cachedRate = undefined;
    return rows.length;
  }

  /** A price published again for the same item, region and date replaces the stored one. */
  async storePrices(rows: ReferenceRow[]): Promise<number> {
    for (let i = 0; i < rows.length; i += WRITE_CHUNK) {
      await Promise.all(
        rows.slice(i, i + WRITE_CHUNK).map((row) => {
          const observedOn = new Date(row.observedOn);
          const data = { name: row.name.slice(0, 200), nameKey: referenceKey(row.name), category: row.category, unit: row.unit, price: BigInt(row.price), collectedAt: new Date() };
          return this.prisma.referencePrice.upsert({
            where: { source_itemCode_region_observedOn: { source: row.source, itemCode: row.itemCode, region: row.region, observedOn } },
            create: { id: newId('ref'), source: row.source, itemCode: row.itemCode, region: row.region, observedOn, ...data },
            update: data,
          });
        }),
      );
    }
    return rows.length;
  }

  /** So'm per US dollar: the latest stored Central Bank rate, or the configured fallback before the first refresh. */
  async usdRate(): Promise<number> {
    if (this.cachedRate && Date.now() - this.cachedRate.at < RATE_CACHE_MS) return this.cachedRate.value;
    let value = this.config.USD_RATE;
    try {
      const latest = await this.prisma.exchangeRate.findFirst({ where: { currency: 'USD' }, orderBy: { date: 'desc' } });
      if (latest) value = latest.rate;
    } catch (error) {
      this.logger.warn(`could not read the stored USD rate: ${(error as Error).message}`);
    }
    this.cachedRate = { value, at: Date.now() };
    return value;
  }

  async isEmpty(): Promise<boolean> {
    return (await this.prisma.referencePrice.count()) === 0;
  }

  /**
   * The official average retail price for the product, when the statistics committee tracks exactly this
   * product: the region's figure if the seller's region is known and published, otherwise the national one.
   * Matching is strict (whole words), because a wrong official price is worse than none.
   */
  async official(productName: string, region?: string | null): Promise<OfficialPrice | null> {
    const rows = await this.prisma.$queryRaw<{ name: string; price: bigint; unit: string | null; region: string; observedOn: Date }[]>`
      SELECT DISTINCT ON (item_code, region) name, price, unit, region, observed_on AS "observedOn"
      FROM reference_prices
      WHERE source = 'narxstat'
      ORDER BY item_code, region, observed_on DESC`;
    const matching = rows.filter((row) => tracksProduct(productName, row.name));
    if (matching.length === 0) return null;
    // Several tracked items can fit a short name ("un": first grade and top grade): the plainest name is the common one.
    const name = [...new Set(matching.map((row) => row.name))].sort((a, b) => a.length - b.length)[0];
    const regionWord = normalizeName(region ?? '').split(' ')[0] ?? '';
    const ofItem = matching.filter((row) => row.name === name);
    const row = (regionWord.length >= 3 && ofItem.find((r) => normalizeName(r.region).startsWith(regionWord))) || ofItem.find((r) => r.region === '') || null;
    if (!row) return null;
    return { name: row.name, price: Number(row.price), unit: row.unit, region: row.region, date: row.observedOn.toISOString().slice(0, 10) };
  }

  /**
   * Latest benchmark prices whose name matches the query: the national figure and, when a region
   * is given, that region's figure. Best matches first.
   */
  async lookup(query: string, region?: string | null): Promise<ReferenceHit[]> {
    const key = referenceKey(query);
    if (key.length < MIN_QUERY_LENGTH) return [];
    const regionWord = normalizeName(region ?? '').split(' ')[0] ?? '';
    const regionPattern = regionWord.length >= 3 ? `${regionWord}%` : null;
    const rows = await this.prisma.$queryRaw<{ name: string; price: bigint; unit: string | null; region: string; source: string; observedOn: Date }[]>`
      SELECT name, price, unit, region, source, observed_on AS "observedOn"
      FROM (
        SELECT DISTINCT ON (source, item_code, region) *,
               (name_key LIKE '%' || ${key} || '%') AS contains,
               word_similarity(${key}, name_key) AS score
        FROM reference_prices
        WHERE (name_key LIKE '%' || ${key} || '%' OR word_similarity(${key}, name_key) >= 0.55)
          AND (region = '' OR (${regionPattern}::text IS NOT NULL AND lower(region) LIKE ${regionPattern}::text))
        ORDER BY source, item_code, region, observed_on DESC
      ) latest
      ORDER BY contains DESC, score DESC, source, name, region
      LIMIT ${MAX_HITS}`;
    return rows.map((row) => ({
      name: row.name,
      price: Number(row.price),
      unit: row.unit,
      region: row.region,
      source: SOURCE_LABELS[row.source] ?? row.source,
      date: row.observedOn.toISOString().slice(0, 10),
    }));
  }
}

/** Endings a tracked item's word may carry beyond the product's own word ("un" / "uni", "baliq" / "baliqlar"). */
const MAX_SUFFIX = 3;

/**
 * Whether an officially tracked item is the product itself: every word of the product name has to be a word
 * of the item name (give or take an ending). "tort" matches nothing; "guruch" matches "Guruch"; "qizil olma"
 * does not match "Olma", since the committee's figure is for apples in general.
 */
export function tracksProduct(productName: string, itemName: string): boolean {
  const words = (text: string) => normalizeName(text).split(' ').filter((word) => word.length >= 2 && !/^\d+$/.test(word));
  const product = words(productName);
  const item = words(itemName);
  if (product.length === 0) return false;
  return product.every((word) => item.some((other) => other === word || (other.startsWith(word) && other.length - word.length <= MAX_SUFFIX)));
}
