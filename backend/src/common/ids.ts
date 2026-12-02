import { randomBytes } from 'node:crypto';

export type IdPrefix = 'ses' | 'prd' | 'cst' | 'msg' | 'lst' | 'job' | 'ref' | 'usr' | 'org' | 'rtk';

/** Short, URL-safe, prefixed identifier, e.g. `prd_k3x9a0bq1z7m`. */
export function newId(prefix: IdPrefix): string {
  const body = BigInt('0x' + randomBytes(8).toString('hex'))
    .toString(36)
    .padStart(13, '0');
  return `${prefix}_${body}`;
}
