import type { WebSource } from './types';

/** A search result with the text the search engine shows under the link. */
export type SearchResult = Required<WebSource>;

/** Something that can search the web for a provider whose model cannot. */
export interface WebSearcher {
  search(query: string, maxResults: number, signal?: AbortSignal): Promise<SearchResult[]>;
}

const SEARCH_TIMEOUT_MS = 20_000;

/**
 * Web search through a SearXNG instance we run ourselves (docker-compose service `searxng`): a
 * metasearch engine that needs no API key and keeps the queries on our own server.
 */
export class SearxngSearcher implements WebSearcher {
  private readonly baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  async search(query: string, maxResults: number, signal?: AbortSignal): Promise<SearchResult[]> {
    const url = `${this.baseUrl}/search?${new URLSearchParams({ q: query, format: 'json', language: 'all', safesearch: '0' })}`;
    const timeout = AbortSignal.timeout(SEARCH_TIMEOUT_MS);
    const response = await fetch(url, { headers: { accept: 'application/json' }, signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
    if (!response.ok) throw new Error(`web search answered ${response.status}`);
    const body = (await response.json()) as { results?: Array<{ url?: unknown; title?: unknown; content?: unknown }> };
    const seen = new Set<string>();
    const results: SearchResult[] = [];
    for (const row of body.results ?? []) {
      if (typeof row.url !== 'string' || !/^https?:\/\//i.test(row.url) || seen.has(row.url)) continue;
      const title = typeof row.title === 'string' ? row.title.trim() : '';
      if (!title) continue;
      seen.add(row.url);
      results.push({ url: row.url, title: title.slice(0, 200), snippet: typeof row.content === 'string' ? row.content.trim().slice(0, 500) : '' });
      if (results.length >= maxResults) break;
    }
    return results;
  }
}
