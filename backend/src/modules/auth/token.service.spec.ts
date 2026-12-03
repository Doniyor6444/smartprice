import { SignJWT } from 'jose';
import { loadConfig } from '../../common/config';
import type { PrismaService } from '../../common/prisma.service';
import { TokenService } from './token.service';

interface Row {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  rotatedAt: Date | null;
  revokedAt: Date | null;
}

/** The few refresh-token queries the service makes, over an array. */
function memoryStore() {
  const rows: Row[] = [];
  const prisma = {
    refreshToken: {
      create: async ({ data }: { data: Row }) => {
        rows.push({ ...data, rotatedAt: null, revokedAt: null });
        return data;
      },
      findUnique: async ({ where }: { where: { tokenHash: string } }) => rows.find((r) => r.tokenHash === where.tokenHash) ?? null,
      update: async ({ where, data }: { where: { id: string }; data: Partial<Row> }) => Object.assign(rows.find((r) => r.id === where.id)!, data),
      updateMany: async ({ where, data }: { where: { userId: string; revokedAt: null }; data: Partial<Row> }) => {
        const hit = rows.filter((r) => r.userId === where.userId && r.revokedAt === null);
        hit.forEach((r) => Object.assign(r, data));
        return { count: hit.length };
      },
    },
  };
  return { rows, prisma: prisma as unknown as PrismaService };
}

const config = loadConfig({ DATABASE_URL: 'x' });
const USER = { id: 'usr_1', role: 'user' as const };
const lookup = async (id: string) => ({ id, role: 'user' as const });
const code = (promise: Promise<unknown>) => promise.then(() => 'no error', (e: { code: string }) => e.code);

describe('TokenService', () => {
  let store: ReturnType<typeof memoryStore>;
  let tokens: TokenService;

  beforeEach(() => {
    jest.useFakeTimers({ now: new Date('2026-12-03T10:00:00Z') });
    store = memoryStore();
    tokens = new TokenService(config, store.prisma);
  });
  afterEach(() => jest.useRealTimers());

  it('issues an access token that carries the user and role for 900 seconds', async () => {
    const pair = await tokens.issue(USER);
    expect(pair.expiresIn).toBe(900);
    expect(await tokens.verifyAccess(pair.accessToken)).toEqual({ sub: 'usr_1', role: 'user' });
    jest.advanceTimersByTime(901_000);
    expect(await code(tokens.verifyAccess(pair.accessToken))).toBe('TOKEN_EXPIRED');
  });

  it('rejects tokens it did not sign', async () => {
    const foreign = await new SignJWT({ role: 'admin' }).setProtectedHeader({ alg: 'HS256' }).setSubject('usr_1').setExpirationTime('1h').sign(new TextEncoder().encode('another-secret-another-secret-123'));
    const unsigned = `${Buffer.from('{"alg":"none"}').toString('base64url')}.${Buffer.from('{"sub":"usr_1","role":"admin"}').toString('base64url')}.`;
    expect(await code(tokens.verifyAccess(foreign))).toBe('TOKEN_INVALID');
    expect(await code(tokens.verifyAccess(unsigned))).toBe('TOKEN_INVALID');
    expect(await code(tokens.verifyAccess('abc'))).toBe('TOKEN_INVALID');
  });

  it('never stores the refresh token itself', async () => {
    const pair = await tokens.issue(USER);
    expect(JSON.stringify(store.rows)).not.toContain(pair.refreshToken);
  });

  it('exchanges a refresh token for a new pair', async () => {
    const first = await tokens.issue(USER);
    const { userId, pair } = await tokens.rotate(first.refreshToken, lookup);
    expect(userId).toBe('usr_1');
    expect(pair.refreshToken).not.toBe(first.refreshToken);
  });

  it('lets a just-rotated token be used again within 30 seconds', async () => {
    const first = await tokens.issue(USER);
    await tokens.rotate(first.refreshToken, lookup);
    jest.advanceTimersByTime(10_000);
    expect(await code(tokens.rotate(first.refreshToken, lookup))).toBe('no error');
  });

  it('treats a rotated token used after 30 seconds as stolen and signs the user out everywhere', async () => {
    const first = await tokens.issue(USER);
    const { pair: second } = await tokens.rotate(first.refreshToken, lookup);
    jest.advanceTimersByTime(31_000);
    expect(await code(tokens.rotate(first.refreshToken, lookup))).toBe('TOKEN_INVALID');
    expect(await code(tokens.rotate(second.refreshToken, lookup))).toBe('TOKEN_INVALID');
  });

  it('refuses a refresh token after 30 days', async () => {
    const pair = await tokens.issue(USER);
    jest.advanceTimersByTime(30 * 86_400_000 + 1000);
    expect(await code(tokens.rotate(pair.refreshToken, lookup))).toBe('TOKEN_INVALID');
  });

  it('refuses unknown and revoked refresh tokens', async () => {
    const pair = await tokens.issue(USER);
    await tokens.revoke(pair.refreshToken);
    await tokens.revoke('never-issued'); // no error
    expect(await code(tokens.rotate(pair.refreshToken, lookup))).toBe('TOKEN_INVALID');
    expect(await code(tokens.rotate('never-issued', lookup))).toBe('TOKEN_INVALID');
  });

  it('revokes every refresh token of one user', async () => {
    const a = await tokens.issue(USER);
    const other = await tokens.issue({ id: 'usr_2', role: 'user' });
    await tokens.revokeAllFor('usr_1');
    expect(await code(tokens.rotate(a.refreshToken, lookup))).toBe('TOKEN_INVALID');
    expect(await code(tokens.rotate(other.refreshToken, lookup))).toBe('no error');
  });
});
