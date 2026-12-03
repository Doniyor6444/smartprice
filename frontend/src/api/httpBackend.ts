/**
 * HTTP client for the SmartPrice AI backend (FRONTEND_API.md).
 * Sign-in is Google only (plus the dev-login route on test servers); tokens live in `userTokens`.
 */
import { createHttpClient, query } from './httpClient';
import type { TokenStore } from './tokens';
import type * as T from './types';

export function createHttpBackend(baseUrl: string, tokens: TokenStore): T.Backend {
  const http = createHttpClient(baseUrl, tokens);
  const { request } = http;

  const signedIn = (result: T.AuthResult) => {
    tokens.save(result);
    return result;
  };

  return {
    // ---------- auth ----------
    signInWithGoogle: async (idToken) => signedIn(await http.open('POST', '/auth/google', { idToken })),
    devLogin: async (email, key) => signedIn(await http.open('POST', '/auth/dev-login', { email, key })),
    getMe: () => request('GET', '/auth/me'),
    onboard: (input) => request('POST', '/me/onboarding', input),
    updateOrganization: (patch) => request('PATCH', '/me/organization', patch),
    async logout() {
      const refreshToken = tokens.get()?.refreshToken;
      tokens.clear();
      if (refreshToken) await http.open('POST', '/auth/logout', { refreshToken }).catch(() => undefined);
    },

    // ---------- products ----------
    listProducts: () => request('GET', '/products'),
    getCostTemplates: () => request('GET', '/cost-templates'),
    getQuestions: (id) => request('GET', `/products/${id}/questions`),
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

    // ---------- monitoring ----------
    getMonitoringCategories: () => request('GET', '/monitoring/categories'),
    getMonitoringProducts: (q) => request('GET', `/monitoring/products${query({ ...q })}`),
    getMonitoringProduct: (id, months) => request('GET', `/monitoring/products/${encodeURIComponent(id)}${query({ months })}`),
    getComparison: (id, months) => request('GET', `/products/${id}/comparison${query({ months })}`),
    checkComparison: (id, price) => request('POST', `/products/${id}/comparison/check`, { price }),
    setBenchmark: (id, monitoredProductId) => request('PUT', `/products/${id}/benchmark`, { monitoredProductId }),
    resetBenchmark: (id) => request('DELETE', `/products/${id}/benchmark`),

    async upload(id, file) {
      const form = new FormData();
      form.append('file', file);
      // No Content-Type: the browser sets the multipart boundary itself.
      const response = await http.send(`/products/${id}/upload`, { method: 'POST', json: false, body: form });
      return response.json();
    },

    async sendChat(productId, body, onEvent, signal) {
      // fetch, not EventSource: EventSource cannot send the Authorization header.
      const response = await http.send(`/products/${productId}/chat`, { method: 'POST', body: JSON.stringify(body), signal });
      await readSse(response, (event, data) => onEvent({ event, data } as T.ChatEvent));
    },

    // ---------- opening conversation ----------
    getIntro: () => request('GET', '/me/intro'),
    restartIntro: () => request('POST', '/me/intro/restart', {}),
    async sendIntro(message, onEvent, signal) {
      const response = await http.send('/me/intro/chat', { method: 'POST', body: JSON.stringify({ message }), signal });
      await readSse(response, (event, data) => onEvent({ event, data } as T.IntroEvent));
    },
  };
}

/** Reads a server-sent-event stream block by block. */
async function readSse(response: Response, onEvent: (event: string, data: unknown) => void): Promise<void> {
  if (!response.body) return;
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
      if (event && data) onEvent(event, JSON.parse(data));
    }
  }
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
