/**
 * HTTP client for the SmartPrice AI backend (FRONTEND_GUIDE.md §4).
 * The session is opened once and kept in localStorage; a 401 opens a new one and retries once.
 */
import { ApiFailure } from './errors';
import { getApiLocale } from './locale';
import type * as T from './types';

const SESSION_KEY = 'smp.session';

export function createHttpBackend(baseUrl: string): T.Backend {
  let pendingSession: Promise<T.Session> | null = null;

  async function readError(response: Response): Promise<ApiFailure> {
    try {
      const payload = await response.json();
      return new ApiFailure(response.status, payload.error ?? { code: 'HTTP_' + response.status, message: response.statusText });
    } catch {
      return new ApiFailure(response.status, { code: 'HTTP_' + response.status, message: response.statusText });
    }
  }

  function ensureSession(): Promise<T.Session> {
    const saved = localStorage.getItem(SESSION_KEY);
    if (saved) return Promise.resolve(JSON.parse(saved) as T.Session);
    // Concurrent callers share one request: the backend rate-limits session creation per IP.
    pendingSession ??= (async () => {
      try {
        const response = await fetch(`${baseUrl}/sessions`, { method: 'POST', headers: { 'Accept-Language': getApiLocale() } });
        if (!response.ok) throw await readError(response);
        const session = (await response.json()) as T.Session;
        localStorage.setItem(SESSION_KEY, JSON.stringify(session));
        return session;
      } finally {
        pendingSession = null;
      }
    })();
    return pendingSession;
  }

  async function headers(json = true): Promise<Record<string, string>> {
    const { sessionId } = await ensureSession();
    return {
      'X-Session-Id': sessionId,
      'Accept-Language': getApiLocale(),
      ...(json ? { 'Content-Type': 'application/json' } : {}),
    };
  }

  async function request<R>(method: string, path: string, body?: unknown, retried = false): Promise<R> {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: await headers(body !== undefined),
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (response.status === 401 && !retried) {
      localStorage.removeItem(SESSION_KEY);
      return request<R>(method, path, body, true);
    }
    if (response.status === 204) return undefined as R;
    if (!response.ok) throw await readError(response);
    return (await response.json()) as R;
  }

  return {
    ensureSession,
    resetSession: () => localStorage.removeItem(SESSION_KEY),
    createProduct: (name) => request('POST', '/products', { name }),
    getProduct: (id) => request('GET', `/products/${id}`),
    updateProduct: (id, patch) => request('PATCH', `/products/${id}`, patch),
    getMessages: (id) => request('GET', `/products/${id}/messages`),
    getCosts: (id) => request('GET', `/products/${id}/costs`),
    addCost: (id, cost) => request('POST', `/products/${id}/costs`, cost),
    confirmCosts: (id, items) => request('POST', `/products/${id}/costs/confirm`, { items }),
    skipCategory: (id, category) => request('POST', `/products/${id}/costs/skip`, { category }),
    updateCost: (costId, patch) => request('PATCH', `/costs/${costId}`, patch),
    deleteCost: (costId) => request('DELETE', `/costs/${costId}`),
    getCalculation: (id) => request('GET', `/products/${id}/calculation`),
    analyzeMarket: (id) => request('POST', `/products/${id}/market/analyze`),
    getJob: (jobId) => request('GET', `/jobs/${jobId}`),
    getMarket: (id) => request('GET', `/products/${id}/market`),
    getReport: (id) => request('GET', `/products/${id}/report`),
    priceCheck: (id, price) => request('POST', `/products/${id}/price-check`, { price }),

    async upload(id, file) {
      const form = new FormData();
      form.append('file', file);
      // No Content-Type: the browser sets the multipart boundary itself.
      const response = await fetch(`${baseUrl}/products/${id}/upload`, { method: 'POST', headers: await headers(false), body: form });
      if (!response.ok) throw await readError(response);
      return response.json();
    },

    async sendChat(productId, message, onEvent, signal) {
      const response = await fetch(`${baseUrl}/products/${productId}/chat`, {
        method: 'POST',
        headers: await headers(),
        body: JSON.stringify({ message }),
        signal,
      });
      if (!response.ok || !response.body) throw await readError(response);

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const blocks = buffer.split('\n\n');
        buffer = blocks.pop() ?? '';
        for (const block of blocks) {
          const event = /^event: (.*)$/m.exec(block)?.[1];
          const data = /^data: (.*)$/m.exec(block)?.[1];
          if (event && data) onEvent({ event, data: JSON.parse(data) } as T.ChatEvent);
        }
      }
    },
  };
}

/** Quick reachability probe used by the "auto" mode. */
export async function probeBackend(baseUrl: string, timeoutMs = 4000): Promise<boolean> {
  try {
    const response = await fetch(`${baseUrl}/health`, { signal: AbortSignal.timeout(timeoutMs) });
    if (!response.ok) return false;
    const body = await response.json();
    return body?.status === 'ok';
  } catch {
    return false;
  }
}
