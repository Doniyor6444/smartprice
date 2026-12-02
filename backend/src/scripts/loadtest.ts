/**
 * Load check against a running API:  npm run loadtest [-- http://localhost:4000 50 20]
 * Simulates concurrent users who each create a product with costs and then hammer the fast
 * endpoints. Fails (exit 1) on any error or when p95 exceeds the budget.
 */
import { devSignIn } from './dev-sign-in';

const [base = 'http://localhost:4000', usersArg = '50', roundsArg = '20'] = process.argv.slice(2);
const API = `${base}/api/v1`;
const USERS = Number(usersArg);
const ROUNDS = Number(roundsArg);
const P95_BUDGET_MS = 100;

const timings = new Map<string, number[]>();
let errors = 0;

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- responses are read loosely in this script
async function call(label: string, path: string, init: RequestInit = {}): Promise<any> {
  const started = performance.now();
  try {
    const response = await fetch(`${API}${path}`, init);
    const body = await response.json();
    if (!response.ok) throw new Error(`${response.status} ${JSON.stringify(body)}`);
    return body;
  } catch (error) {
    errors++;
    if (errors <= 5) console.error(`${label} failed: ${(error as Error).message}`);
    return null;
  } finally {
    const list = timings.get(label) ?? [];
    list.push(performance.now() - started);
    timings.set(label, list);
  }
}

async function user(index: number): Promise<void> {
  // Signing in is setup, not part of the measured load. The server needs AUTH_DEV_LOGIN=true and a raised LOGIN_ATTEMPTS_PER_IP_PER_HOUR.
  let accessToken: string;
  try {
    ({ accessToken } = await devSignIn(API, `loadtest${index}@example.uz`));
  } catch (error) {
    errors++;
    if (errors <= 5) console.error(`sign-in failed: ${(error as Error).message}`);
    return;
  }
  const headers = { 'content-type': 'application/json', authorization: `Bearer ${accessToken}` };
  const post = (label: string, path: string, body: unknown) => call(label, path, { method: 'POST', headers, body: JSON.stringify(body) });

  const product = await post('POST /products', '/products', { name: `Yuklama mahsuloti ${index}`, unit: 'dona', monthlyVolume: 100 });
  if (!product) return;
  await post('POST /costs', `/products/${product.id}/costs`, { name: 'Xomashyo', category: 'material', type: 'variable', amount: 40_000 + index, per: 'unit' });
  await post('POST /costs', `/products/${product.id}/costs`, { name: 'Yetkazish', category: 'logistics', type: 'variable', amount: 500_000, per: 'batch', batchSize: 100 });
  await post('POST /costs', `/products/${product.id}/costs`, { name: 'Ijara', category: 'rent', type: 'fixed', amount: 2_000_000, per: 'month' });

  for (let round = 0; round < ROUNDS; round++) {
    await call('GET /health', '/health');
    await call('GET /calculation', `/products/${product.id}/calculation`, { headers });
    await post('POST /price-check', `/products/${product.id}/price-check`, { price: 90_000 + round * 1_000 });
    await call('GET /costs', `/products/${product.id}/costs`, { headers });
  }
  await call('GET /report', `/products/${product.id}/report`, { headers });
}

function percentile(values: number[], q: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))];
}

async function main(): Promise<void> {
  const started = performance.now();
  await Promise.all(Array.from({ length: USERS }, (_, i) => user(i)));
  const seconds = (performance.now() - started) / 1000;

  let total = 0;
  let worstP95 = 0;
  console.log(`${'endpoint'.padEnd(22)} ${'count'.padStart(6)} ${'p50 ms'.padStart(8)} ${'p95 ms'.padStart(8)} ${'max ms'.padStart(8)}`);
  for (const [label, values] of timings) {
    total += values.length;
    const p95 = percentile(values, 0.95);
    if (['GET /health', 'GET /calculation', 'POST /price-check'].includes(label)) worstP95 = Math.max(worstP95, p95);
    console.log(`${label.padEnd(22)} ${String(values.length).padStart(6)} ${percentile(values, 0.5).toFixed(1).padStart(8)} ${p95.toFixed(1).padStart(8)} ${Math.max(...values).toFixed(1).padStart(8)}`);
  }
  console.log(`\n${USERS} concurrent users, ${total} requests in ${seconds.toFixed(1)} s (${Math.round(total / seconds)} req/s), ${errors} errors`);
  console.log(`worst p95 of the fast endpoints: ${worstP95.toFixed(1)} ms (budget ${P95_BUDGET_MS} ms)`);
  if (errors > 0 || worstP95 > P95_BUDGET_MS) process.exit(1);
}

void main();
