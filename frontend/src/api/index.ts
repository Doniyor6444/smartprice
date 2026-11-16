/**
 * Picks the transport once at startup.
 *   VITE_API_MODE=live  → HTTP backend
 *   VITE_API_MODE=mock  → demo transport (fixtures)
 *   VITE_API_MODE=auto  → HTTP; demo only if GET /health does not answer (default)
 */
import { createHttpBackend, probeBackend } from './httpBackend';
import type { Backend, Job } from './types';

export type ApiMode = 'live' | 'demo';

export const API_URL: string = import.meta.env.VITE_API_URL ?? 'https://173-212-228-139.sslip.io/api/v1';
const MODE = (import.meta.env.VITE_API_MODE ?? 'auto') as 'auto' | 'live' | 'mock';

let backend: Backend | null = null;
let mode: ApiMode = 'live';

/**
 * Starts on the HTTP backend at once, so the first screen is drawn without waiting for the network.
 * In "auto" mode the returned promise resolves to 'demo' when /health does not answer: by then the
 * demo transport is in place and the caller re-renders with the new mode.
 */
export function initBackend(): { mode: ApiMode; fallback: Promise<ApiMode> } {
  if (MODE === 'mock') {
    return { mode: 'demo', fallback: useDemo() };
  }
  backend = createHttpBackend(API_URL);
  mode = 'live';
  const fallback = MODE === 'auto' ? probeBackend(API_URL).then((ok) => (ok ? 'live' : useDemo())) : Promise.resolve<ApiMode>('live');
  return { mode, fallback };
}

/** Loaded lazily so the demo data never ships in the critical path of a live build. */
async function useDemo(): Promise<ApiMode> {
  const { createMockBackend } = await import('./mock/mockBackend');
  backend = createMockBackend();
  mode = 'demo';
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
export type * from './types';
