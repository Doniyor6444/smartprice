import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { API_PREFIX, createApp } from '../src/bootstrap';
import { PrismaService } from '../src/common/prisma.service';
import { RedisService } from '../src/common/redis.service';
import { AdminBootstrapService } from '../src/modules/admin/admin-bootstrap.service';
import { AiService } from '../src/modules/ai/ai.service';
import type { FakeAiProvider } from '../src/modules/ai/fake.provider';

export interface SseEvent {
  event: string;
  data: any;
}

export interface TestClient {
  app: NestFastifyApplication;
  baseUrl: string;
  prisma: PrismaService;
  fake: FakeAiProvider;
  /** Access token of the default signed-in, onboarded seller; sent on every request unless overridden. */
  accessToken: string;
  get(path: string, headers?: Record<string, string>): Promise<{ status: number; body: any; raw: string }>;
  send(method: 'POST' | 'PATCH' | 'PUT' | 'DELETE', path: string, body?: unknown, headers?: Record<string, string>): Promise<{ status: number; body: any; raw: string }>;
  /** Events of one chat turn, without the `activity` progress notes (asserted separately). */
  chat(productId: string, message: string): Promise<SseEvent[]>;
  /** Signs a seller in, onboards them as an entrepreneur and returns their access token. */
  newUser(email?: string): Promise<string>;
  /** Signs in through the scripted identity provider, as the Google button would. */
  loginAs(email: string, extra?: Record<string, unknown>): Promise<{ accessToken: string; refreshToken: string; user: any }>;
  waitForJob(jobId: string): Promise<any>;
  close(): Promise<void>;
}

/** What the scripted identity provider accepts in place of a Google ID token. */
export function googleCredential(email: string, extra: Record<string, unknown> = {}): string {
  return JSON.stringify({ sub: `g-${email.toLowerCase()}`, email, name: email.split('@')[0], ...extra });
}

export function parseSse(payload: string): SseEvent[] {
  return payload
    .split('\n\n')
    .filter((block) => block.trim())
    .map((block) => ({
      event: /^event: (.*)$/m.exec(block)?.[1] ?? '',
      data: JSON.parse(/^data: (.*)$/m.exec(block)?.[1] ?? 'null'),
    }));
}

let userCount = 0;

export async function createClient(): Promise<TestClient> {
  const app = await createApp();
  // A real listening server: requests go through the same HTTP stack the frontend will use.
  await app.listen(0, '127.0.0.1');
  const baseUrl = `${await app.getUrl()}/${API_PREFIX}`;
  const prisma = app.get(PrismaService);
  const redis = app.get(RedisService);
  await prisma.$executeRawUnsafe('TRUNCATE users, sessions, listings RESTART IDENTITY CASCADE');
  await redis.client.flushdb();
  await app.get(AdminBootstrapService).ensureAdmin(); // the truncate above removed the administrator created at start
  const fake = app.get(AiService).fake;

  const call = async (method: string, path: string, body: unknown, headers: Record<string, string>) => {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const payload = await response.text();
    let parsed: any = null;
    try {
      parsed = payload ? JSON.parse(payload) : null;
    } catch {
      /* not JSON (SSE) */
    }
    return { status: response.status, body: parsed, raw: payload, headers: response.headers };
  };

  const client: TestClient = {
    app,
    baseUrl,
    prisma,
    fake,
    accessToken: '',
    get: (path, headers = {}) => call('GET', path, undefined, { authorization: `Bearer ${client.accessToken}`, ...headers }),
    send: (method, path, body, headers = {}) => call(method, path, body, { authorization: `Bearer ${client.accessToken}`, ...headers }),
    chat: async (productId, message) => parseSse((await client.send('POST', `/products/${productId}/chat`, { message })).raw).filter((e) => e.event !== 'activity'),
    loginAs: async (email, extra = {}) => (await call('POST', '/auth/google', { idToken: googleCredential(email, extra) }, {})).body,
    newUser: async (email = `seller${++userCount}@test.uz`) => {
      const { accessToken } = await client.loginAs(email);
      await call('POST', '/me/onboarding', { accountType: 'entrepreneur' }, { authorization: `Bearer ${accessToken}` });
      return accessToken;
    },
    waitForJob: async (jobId) => {
      for (let i = 0; i < 100; i++) {
        const { body } = await client.get(`/jobs/${jobId}`);
        if (body.status === 'done' || body.status === 'failed') return body;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      throw new Error(`job ${jobId} did not finish`);
    },
    close: () => app.close(),
  };
  client.accessToken = await client.newUser();
  return client;
}

export const COSTS = {
  material: { name: 'Xomashyo', category: 'material', type: 'variable', amount: 45_000, per: 'unit' },
  logistics: { name: 'Yetkazib berish', category: 'logistics', type: 'variable', amount: 600_000, per: 'batch', batchSize: 50 },
  rent: { name: 'Ijara', category: 'rent', type: 'fixed', amount: 1_230_000, per: 'month' },
  labor: { name: 'Mehnat', category: 'labor', type: 'variable', amount: 15_000, per: 'unit' },
} as const;
