/**
 * Shared fetch wrapper for the user app and the admin panel (FRONTEND_API §1).
 *   - every request carries Authorization: Bearer <accessToken> and Accept-Language;
 *   - 401 TOKEN_EXPIRED → one refresh, then the request is repeated once;
 *   - 401 otherwise / refresh failed → tokens are dropped and the app goes to the sign-in screen;
 *   - 403 USER_BLOCKED / ONBOARDING_REQUIRED → the matching signal is emitted.
 */
import { ApiFailure } from './errors';
import { getApiLocale } from './locale';
import type { TokenStore } from './tokens';

export interface HttpClient {
  request<R>(method: string, path: string, body?: unknown): Promise<R>;
  /** Raw authorised fetch (SSE streams, file uploads); the caller reads the body. */
  send(path: string, init: RequestInit & { json?: boolean }): Promise<Response>;
  /** Request without a token (sign-in endpoints). */
  open<R>(method: string, path: string, body?: unknown): Promise<R>;
}

export async function readError(response: Response): Promise<ApiFailure> {
  try {
    const payload = await response.json();
    return new ApiFailure(response.status, payload.error ?? { code: 'HTTP_' + response.status, message: response.statusText });
  } catch {
    return new ApiFailure(response.status, { code: 'HTTP_' + response.status, message: response.statusText });
  }
}

/** Builds a query string from defined values only. */
export function query(params: Record<string, string | number | undefined | null>): string {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value));
  });
  const text = search.toString();
  return text ? `?${text}` : '';
}

export function createHttpClient(baseUrl: string, store: TokenStore): HttpClient {
  const headers = (json: boolean): Record<string, string> => {
    const token = store.get()?.accessToken;
    return {
      'Accept-Language': getApiLocale(),
      ...(json ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  };

  async function send(path: string, init: RequestInit & { json?: boolean }, retried = false): Promise<Response> {
    const { json = true, ...rest } = init;
    const response = await fetch(`${baseUrl}${path}`, { ...rest, headers: { ...headers(json), ...(rest.headers as Record<string, string>) } });
    if (response.ok) return response;

    if (response.status === 401) {
      const failure = await readError(response.clone());
      if (failure.code === 'TOKEN_EXPIRED' && !retried && (await store.refresh())) return send(path, init, true);
      store.clear();
      store.emit('signed_out');
      throw failure;
    }
    if (response.status === 403) {
      const failure = await readError(response.clone());
      if (failure.code === 'USER_BLOCKED') {
        store.clear();
        store.emit('blocked');
      } else if (failure.code === 'ONBOARDING_REQUIRED') {
        store.emit('onboarding');
      }
      throw failure;
    }
    throw await readError(response);
  }

  return {
    send: (path, init) => send(path, init),
    async request<R>(method: string, path: string, body?: unknown): Promise<R> {
      const response = await send(path, { method, json: body !== undefined, body: body === undefined ? undefined : JSON.stringify(body) });
      if (response.status === 204) return undefined as R;
      return (await response.json()) as R;
    },
    async open<R>(method: string, path: string, body?: unknown): Promise<R> {
      const response = await fetch(`${baseUrl}${path}`, {
        method,
        headers: { 'Content-Type': 'application/json', 'Accept-Language': getApiLocale() },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (!response.ok) throw await readError(response);
      if (response.status === 204) return undefined as R;
      return (await response.json()) as R;
    },
  };
}
