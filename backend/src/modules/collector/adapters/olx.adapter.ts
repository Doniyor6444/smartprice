import * as cheerio from 'cheerio';
import { RawListing, SearchOptions, SourceAdapter } from '../types';
import { cleanText, defaultFetch, FetchFn, httpGet } from './http';

const API_URL = 'https://www.olx.uz/api/v1/offers/';
/** The API rejects limit > 50; the site's own frontend asks for 40. */
const PAGE_SIZE = 40;
const MAX_PAGES = 3;
const MAX_TEXT_LENGTH = 2000;

/**
 * olx.uz classifieds through the public JSON endpoint its own frontend uses
 * (GET /api/v1/offers/?query=...). robots.txt (checked 2026-11-15) allows it:
 * only a few /api/v1/ sub-paths (users/me, page-views, suggested, targeting,
 * offers/metadata) are disallowed.
 */
export class OlxAdapter implements SourceAdapter {
  readonly name = 'OLX';
  readonly type = 'site' as const;

  constructor(private readonly fetchFn: FetchFn = defaultFetch) {}

  async search(query: string, options: SearchOptions): Promise<RawListing[]> {
    const limit = Math.max(0, Math.floor(options.limit));
    const q = query.trim();
    if (!q || limit === 0) return [];

    const listings: RawListing[] = [];
    const seen = new Set<string>();
    const pageSize = Math.min(limit, PAGE_SIZE);

    for (let page = 0; page < MAX_PAGES && listings.length < limit; page++) {
      const url = `${API_URL}?${new URLSearchParams({
        query: q,
        limit: String(pageSize),
        offset: String(page * pageSize),
      }).toString()}`;

      let body: unknown;
      try {
        const res = await httpGet(this.fetchFn, url, 'application/json', options.signal);
        body = await res.json();
      } catch (err) {
        // Later pages are best effort; the first page failing is a failed search.
        if (page === 0) throw err;
        break;
      }

      const rows = isRecord(body) && Array.isArray(body.data) ? body.data : null;
      if (!rows) {
        if (page === 0) throw new Error('OLX: unexpected response shape (no data array)');
        break;
      }

      for (const row of rows) {
        if (listings.length >= limit) break;
        try {
          const listing = this.toListing(row);
          if (listing && !seen.has(listing.url)) {
            seen.add(listing.url);
            listings.push(listing);
          }
        } catch {
          // bad row — skip it
        }
      }

      const hasNext = isRecord(body) && isRecord(body.links) && isRecord(body.links.next);
      if (rows.length === 0 || !hasNext) break;
    }

    return listings;
  }

  private toListing(row: unknown): RawListing | null {
    if (!isRecord(row)) return null;
    const title = typeof row.title === 'string' ? cleanText(row.title) : '';
    const url = typeof row.url === 'string' ? row.url : '';
    if (!title || !/^https?:\/\//.test(url)) return null;

    const description = typeof row.description === 'string' ? htmlToText(row.description) : '';
    const text = cleanText(description ? `${title}\n${description}` : title).slice(0, MAX_TEXT_LENGTH);

    const user = isRecord(row.user) ? row.user : {};
    const shopName = firstString(user.company_name, user.name) ?? this.name;

    const location = isRecord(row.location) ? row.location : {};
    const city = isRecord(location.city) ? location.city : {};
    const region = isRecord(location.region) ? location.region : {};

    const listing: RawListing = {
      sourceType: this.type,
      sourceName: this.name,
      shopName,
      title,
      text,
      url,
    };
    const price = extractPrice(row.params);
    if (price !== undefined) listing.price = price;
    const regionName = firstString(city.name, region.name);
    if (regionName) listing.region = regionName;
    return listing;
  }
}

/** Price in so'm from the offer's "price" param; dollar ("UYE") offers carry a converted value. */
function extractPrice(params: unknown): number | undefined {
  if (!Array.isArray(params)) return undefined;
  const param = params.find((p) => isRecord(p) && p.key === 'price');
  if (!isRecord(param) || !isRecord(param.value)) return undefined;
  const v = param.value;
  let price: unknown;
  if (v.currency === 'UZS') price = v.value;
  else if (v.converted_currency === 'UZS') price = v.converted_value;
  return typeof price === 'number' && Number.isFinite(price) && price > 0 ? Math.round(price) : undefined;
}

function htmlToText(html: string): string {
  return cheerio.load(html.replace(/<br\s*\/?>/gi, '\n'), null, false).text();
}

function firstString(...values: unknown[]): string | undefined {
  for (const v of values) {
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
