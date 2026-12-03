/**
 * Access/refresh token pair kept in localStorage (FRONTEND_API §1 "Tokenlarni saqlash").
 * The user app and the admin panel use separate stores (smp.tokens / smp.admin.tokens), so one
 * browser can be signed in to both.
 *
 * Refresh is single-flight: when several requests get 401 TOKEN_EXPIRED at once, only one
 * POST /auth/refresh is sent. The refresh token rotates on every refresh — the new one is saved.
 */
import type { AuthResult, AuthTokens } from './types';
import { readJson, writeJson } from '@/utils/storage';

/** Why the app has to leave the protected area. */
export type AuthSignal = 'signed_out' | 'blocked' | 'onboarding';

export interface TokenStore {
  get(): AuthTokens | null;
  save(tokens: AuthTokens): void;
  clear(): void;
  /** Refreshes the pair; resolves false when the refresh token is no longer valid. */
  refresh(): Promise<boolean>;
  /** Called by the HTTP layer when the backend says the session is over (or blocked, or not onboarded). */
  emit(signal: AuthSignal): void;
  subscribe(listener: (signal: AuthSignal) => void): () => void;
}

export function createTokenStore(key: string, baseUrl: string): TokenStore {
  let tokens: AuthTokens | null = readJson<AuthTokens | null>(key, null);
  let refreshing: Promise<boolean> | null = null;
  const listeners = new Set<(signal: AuthSignal) => void>();

  const save = (next: AuthTokens) => {
    tokens = { accessToken: next.accessToken, refreshToken: next.refreshToken, expiresIn: next.expiresIn };
    writeJson(key, tokens);
  };
  const clear = () => {
    tokens = null;
    try {
      localStorage.removeItem(key);
    } catch {
      /* storage unavailable */
    }
  };

  return {
    get: () => tokens,
    save,
    clear,
    refresh() {
      const refreshToken = tokens?.refreshToken;
      if (!refreshToken) return Promise.resolve(false);
      refreshing ??= fetch(`${baseUrl}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      })
        .then(async (response) => {
          if (!response.ok) return false;
          save((await response.json()) as AuthResult);
          return true;
        })
        .catch(() => false)
        .finally(() => {
          refreshing = null;
        });
      return refreshing;
    },
    emit: (signal) => listeners.forEach((listener) => listener(signal)),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
