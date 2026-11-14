/** Shared HTTP helpers for collector adapters. */
export type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

export const REQUEST_TIMEOUT_MS = 10_000;

export const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';

/** Resolved lazily so tests may replace `global.fetch`. */
export const defaultFetch: FetchFn = (input, init) => fetch(input, init);

/** 10 s timeout, combined with the caller's signal when there is one. */
export function requestSignal(signal?: AbortSignal): AbortSignal {
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

/** GET with a browser User-Agent; throws on network failure or a non-2xx status. */
export async function httpGet(
  fetchFn: FetchFn,
  url: string,
  accept: string,
  signal?: AbortSignal,
): Promise<Response> {
  const res = await fetchFn(url, {
    method: 'GET',
    headers: {
      'User-Agent': BROWSER_USER_AGENT,
      Accept: accept,
      'Accept-Language': 'uz,ru;q=0.8,en;q=0.5',
    },
    redirect: 'manual',
    signal: requestSignal(signal),
  });
  if (!res.ok) {
    throw new Error(`GET ${url} failed with HTTP ${res.status}`);
  }
  return res;
}

/** Collapses whitespace inside lines and blank-line runs; keeps line breaks. */
export function cleanText(text: string): string {
  return text
    .replace(/\r/g, '')
    .replace(/[ \t ]+/g, ' ')
    .split('\n')
    .map((line) => line.trim())
    .join('\n')
    .replace(/\n{2,}/g, '\n')
    .trim();
}
