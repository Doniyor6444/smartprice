export type SourceType = 'telegram' | 'site';

/** One offer as found at a source, before AI extraction and matching. */
export interface RawListing {
  sourceType: SourceType;
  /** Human-readable source, e.g. "OLX" or "@channel". */
  sourceName: string;
  /** Seller / shop / channel title shown to the user. */
  shopName: string;
  title: string;
  /** Full text of the offer (description or message body). May equal title. */
  text: string;
  /** Price in so'm when the source exposes it in structured form. */
  price?: number;
  /** Direct link to the offer. Must be unique per offer. */
  url: string;
  region?: string;
}

export interface SearchOptions {
  limit: number;
  signal?: AbortSignal;
}

export interface SourceAdapter {
  readonly name: string;
  readonly type: SourceType;
  search(query: string, options: SearchOptions): Promise<RawListing[]>;
}

export interface SourcesConfig {
  /** Public Telegram channels (username without @). */
  telegram: { channel: string; title: string; categories?: string[] }[];
  /** Site adapters by key, e.g. "olx". */
  sites: { adapter: string; enabled: boolean }[];
}
