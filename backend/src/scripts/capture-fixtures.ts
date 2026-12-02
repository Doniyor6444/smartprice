import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { devSignIn } from './dev-sign-in';

/**
 * Records real responses of a running API into ../fixtures for the frontend (MSW mocks, UI work
 * without a backend):  npm run fixtures [-- http://localhost:4000]
 */
const base = process.argv[2] ?? 'http://localhost:4000';
const API = `${base}/api/v1`;
const OUT = resolve(process.cwd(), '..', 'fixtures');

function save(name: string, value: unknown): void {
  const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2) + '\n';
  writeFileSync(resolve(OUT, name), text);
  console.log(`saved ${name}`);
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  let headers: Record<string, string> = { 'content-type': 'application/json' };
  const request = async (method: string, path: string, body?: unknown) => {
    const response = await fetch(`${API}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await response.text();
    return { status: response.status, text, json: () => JSON.parse(text) as Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
  };

  const { accessToken, response } = await devSignIn(API, 'fixtures@example.uz');
  // Tokens are left out of the saved example: the repository is public.
  save('sign-in.json', { ...response, accessToken: '<access token>', refreshToken: '<refresh token>' });
  headers = { ...headers, authorization: `Bearer ${accessToken}` };
  save('me.json', (await request('GET', '/auth/me')).json());

  const product = (await request('POST', '/products', { name: 'Futbolka', businessType: 'trade' })).json();
  save('product-created.json', product);
  const id = product.id as string;

  const turns = ['dona', '200 ta', '45 ming', 'bilmayman', '600 ming'];
  const streams: string[] = [];
  for (const message of turns) streams.push(`### USER: ${message}\n${(await request('POST', `/products/${id}/chat`, { message })).text}`);
  save('chat-stream.txt', streams.join('\n'));

  save('cost-created.json', (await request('POST', `/products/${id}/costs`, { name: 'Do\'kon ijarasi', category: 'rent', type: 'fixed', amount: 2_000_000, per: 'month' })).json());
  save('costs.json', (await request('GET', `/products/${id}/costs`)).json());
  save('calculation.json', (await request('GET', `/products/${id}/calculation`)).json());
  save('messages.json', (await request('GET', `/products/${id}/messages`)).json());
  save('error-validation.json', (await request('POST', `/products/${id}/costs`, { name: '', amount: -1 })).json());
  save('error-not-found.json', (await request('GET', '/products/prd_missing')).json());

  const job = (await request('POST', `/products/${id}/market/analyze`)).json();
  save('market-analyze.json', job);
  for (let i = 0; i < 120; i++) {
    const state = (await request('GET', `/jobs/${job.jobId}`)).json();
    if (state.status === 'done' || state.status === 'failed') {
      save('job.json', state);
      break;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  save('market.json', (await request('GET', `/products/${id}/market`)).json());
  save('report.json', (await request('GET', `/products/${id}/report`)).json());
  save('price-check.json', (await request('POST', `/products/${id}/price-check`, { price: 95_000 })).json());
  save('product.json', (await request('GET', `/products/${id}`)).json());
}

void main();
