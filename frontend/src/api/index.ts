/**
 * Picks the transport once at startup.
 *   VITE_API_MODE=live  → HTTP backend
 *   VITE_API_MODE=mock  → demo transport (fixtures)
 *   VITE_API_MODE=auto  → HTTP if GET /health answers, otherwise demo (default)
 */
import { createHttpBackend, probeBackend } from './httpBackend';
import { createTokenStore } from './tokens';
import type { Backend, Job } from './types';

export type ApiMode = 'live' | 'demo';

export const API_URL: string = import.meta.env.VITE_API_URL ?? 'http://localhost:4000/api/v1';
const MODE = (import.meta.env.VITE_API_MODE ?? 'auto') as 'auto' | 'live' | 'mock';

/** Google Identity Services client id; empty until the backend team issues it (then dev-login is offered). */
export const GOOGLE_CLIENT_ID: string = import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '';

/** Tokens of the user app; the admin panel keeps its own (api/admin.ts). */
export const userTokens = createTokenStore('smp.tokens', API_URL);

let backend: Backend | null = null;
let mode: ApiMode = 'live';

export async function initBackend(): Promise<ApiMode> {
  const live = MODE === 'live' || (MODE === 'auto' && (await probeBackend(API_URL)));
  if (live) {
    backend = createHttpBackend(API_URL, userTokens);
    mode = 'live';
  } else {
    // Loaded lazily so the demo data never ships in the critical path of a live build.
    const { createMockBackend } = await import('./mock/mockBackend');
    backend = createMockBackend(userTokens);
    mode = 'demo';
  }
  return mode;
}

export function api(): Backend {
  if (!backend) throw new Error('initBackend() has not finished');
  return backend;
}

export const apiMode = () => mode;

/** Polls a background job every 1.2 s until it is done or failed (FRONTEND_GUIDE §4). */
export async function watchJob(jobId: string, onProgress: (job: Job) => void, signal?: { readonly aborted: boolean }): Promise<Job> {
  for (;;) {
    if (signal?.aborted) throw new DOMException('aborted', 'AbortError');
    const job = await api().getJob(jobId);
    onProgress(job);
    if (job.status === 'done' || job.status === 'failed') return job;
    await new Promise((resolve) => setTimeout(resolve, 1200));
  }
}

export { ApiFailure, isAbort, isNetworkError } from './errors';
export type { AuthSignal, TokenStore } from './tokens';
export type * from './types';
