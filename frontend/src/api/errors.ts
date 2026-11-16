import type { ApiErrorBody } from './types';

export class ApiFailure extends Error {
  readonly status: number;
  readonly error: ApiErrorBody;
  constructor(status: number, error: ApiErrorBody) {
    super(error.message);
    this.status = status;
    this.error = error;
  }
  get code() {
    return this.error.code;
  }
}

/** True when fetch itself failed (offline, DNS, CORS, server down). */
export function isNetworkError(error: unknown): boolean {
  return error instanceof TypeError;
}

export function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}
