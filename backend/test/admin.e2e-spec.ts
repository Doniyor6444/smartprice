import { APP_CONFIG, AppConfig } from '../src/common/config';
import { RedisService } from '../src/common/redis.service';
import { TestClient, createClient } from './helpers';

const ADMIN = { email: 'admin@test.uz', password: 'test-admin-password' };

describe('admin', () => {
  let client: TestClient;
  let admin: Record<string, string>;
  let adminId: string;
  const bearer = (token: string) => ({ authorization: `Bearer ${token}` });
  const legalEntity = async (email: string, stir: string) => {
    const session = await client.loginAs(email);
    const { body } = await client.send('POST', '/me/onboarding', { accountType: 'legal_entity', organization: { name: `Tashkilot ${stir}`, stir } }, bearer(session.accessToken));
    return { session, organizationId: body.user.organization.id as string };
  };

  beforeAll(async () => {
    client = await createClient();
    const login = await client.send('POST', '/admin/auth/login', ADMIN, { authorization: '' });
    admin = bearer(login.body.accessToken);
    adminId = login.body.user.id;
  });
  afterAll(async () => {
    await client.close();
  });

  it('signs the seeded administrator in with email and password', async () => {
    const { status, body } = await client.send('POST', '/admin/auth/login', { email: 'Admin@Test.uz', password: ADMIN.password }, { authorization: '' });
    expect(status).toBe(200);
    expect(body.user).toMatchObject({ email: ADMIN.email, role: 'admin', onboardingRequired: false });
    expect(typeof body.refreshToken).toBe('string');
  });

  it('gives the same answer for a wrong password, an unknown email and a seller', async () => {
    await client.newUser('sotuvchi@test.uz');
    for (const attempt of [
      { email: ADMIN.email, password: 'wrong-password' },
      { email: 'nobody@test.uz', password: ADMIN.password },
      { email: 'sotuvchi@test.uz', password: ADMIN.password },
    ]) {
      const { status, body } = await client.send('POST', '/admin/auth/login', attempt, { authorization: '' });
      expect([status, body.error.code]).toEqual([401, 'CREDENTIALS_INVALID']);
    }
  });

  it('keeps sellers out of the admin API and administrators out of the seller API', async () => {
    const seller = await client.get('/admin/users');
    expect([seller.status, seller.body.error.code]).toEqual([403, 'FORBIDDEN']);
    expect((await client.get('/admin/users', { authorization: '' })).status).toBe(401);
    for (const path of ['/admin/organizations', '/admin/dominant-entities']) expect((await client.get(path)).status).toBe(403);
    const asAdmin = await client.send('POST', '/products', { name: 'Tort' }, admin);
    expect([asAdmin.status, asAdmin.body.error.code]).toEqual([403, 'FORBIDDEN']);
    const onboarding = await client.send('POST', '/me/onboarding', { accountType: 'entrepreneur' }, admin);
    expect(onboarding.status).toBe(403);
  });

  it("refuses Google sign-in with the administrator's email", async () => {
    const { status, body } = await client.send('POST', '/auth/google', { idToken: JSON.stringify({ sub: 'g-admin', email: ADMIN.email }) }, { authorization: '' });
    expect([status, body.error.code]).toEqual([403, 'USE_ADMIN_PANEL']);
  });

  it('lists users with their product count, filters and pages', async () => {
    await client.send('POST', '/products', { name: 'Futbolka' });
    await legalEntity('yuridik@test.uz', '399999991');

    const all = await client.get('/admin/users?pageSize=100', admin);
    expect(all.status).toBe(200);
    expect(all.body.total).toBe(all.body.items.length);
    const seller = all.body.items.find((u: { email: string }) => u.email === 'seller1@test.uz') ?? all.body.items.find((u: { productCount: number }) => u.productCount === 1);
    expect(seller).toMatchObject({ productCount: 1, blocked: false, role: 'user' });
    expect(all.body.items.some((u: { role: string }) => u.role === 'admin')).toBe(true);

    const legal = await client.get('/admin/users?accountType=legal_entity', admin);
    expect(legal.body.items.map((u: { email: string }) => u.email)).toEqual(['yuridik@test.uz']);
    expect(legal.body.items[0].organization.stir).toBe('399999991');

    const paged = await client.get('/admin/users?pageSize=1&page=2', admin);
    expect(paged.body.items).toHaveLength(1);
    expect(paged.body).toMatchObject({ total: all.body.total, page: 2, pageSize: 1 });

    const search = await client.get('/admin/users?q=YURIDIK', admin);
    expect(search.body.items).toHaveLength(1);
    expect((await client.get('/admin/users?pageSize=1000', admin)).status).toBe(400);
  });

  it('confirms a pending monopolist, records who decided, and can undo it', async () => {
    const { session, organizationId } = await legalEntity('monopol@test.uz', '200000001');
    const pending = await client.get('/admin/organizations?monopolyStatus=pending', admin);
    expect(pending.body.items.map((o: { id: string }) => o.id)).toEqual([organizationId]);
    expect(pending.body.items[0].owner.email).toBe('monopol@test.uz');

    const confirmed = await client.send('POST', `/admin/organizations/${organizationId}/monopoly`, { decision: 'confirm', note: 'Reyestr bilan tekshirildi' }, admin);
    expect(confirmed.status).toBe(200);
    expect(confirmed.body).toMatchObject({ monopolyStatus: 'confirmed', isMonopolist: true, reviewedBy: adminId, reviewNote: 'Reyestr bilan tekshirildi' });
    expect(confirmed.body.reviewedAt).toBeTruthy();

    const me = await client.get('/auth/me', bearer(session.accessToken));
    expect(me.body.user.organization.isMonopolist).toBe(true);

    const again = await client.send('POST', `/admin/organizations/${organizationId}/monopoly`, { decision: 'confirm' }, admin);
    expect([again.status, again.body.error.code]).toEqual([409, 'MONOPOLY_STATUS_UNCHANGED']);

    const rejected = await client.send('POST', `/admin/organizations/${organizationId}/monopoly`, { decision: 'reject' }, admin);
    expect(rejected.body).toMatchObject({ monopolyStatus: 'rejected', isMonopolist: false, reviewNote: null });

    const missing = await client.send('POST', '/admin/organizations/org_missing/monopoly', { decision: 'confirm' }, admin);
    expect([missing.status, missing.body.error.code]).toEqual([404, 'ORGANIZATION_NOT_FOUND']);
    const bad = await client.send('POST', `/admin/organizations/${organizationId}/monopoly`, { decision: 'maybe' }, admin);
    expect(bad.status).toBe(400);
  });

  it('shows the registry of dominant entities', async () => {
    const { status, body } = await client.get('/admin/dominant-entities', admin);
    expect(status).toBe(200);
    expect(body.items).toHaveLength(25);
    expect(body.items[0]).toMatchObject({ stir: '200000001', source: 'mock' });
  });

  it('stops a blocked user at once and lets them back in when unblocked', async () => {
    const session = await client.loginAs('bloklanadi@test.uz');
    // A request before the block, so the block has a cached "not blocked" answer to overturn.
    expect((await client.get('/auth/me', bearer(session.accessToken))).status).toBe(200);
    const blocked = await client.send('PATCH', `/admin/users/${session.user.id}`, { blocked: true }, admin);
    expect(blocked.status).toBe(200);
    expect(blocked.body.blocked).toBe(true);

    const me = await client.get('/auth/me', bearer(session.accessToken));
    expect([me.status, me.body.error.code]).toEqual([403, 'USER_BLOCKED']);
    const refresh = await client.send('POST', '/auth/refresh', { refreshToken: session.refreshToken }, { authorization: '' });
    expect(refresh.status).toBe(401);
    const signIn = await client.send('POST', '/auth/google', { idToken: JSON.stringify({ sub: 'g-bloklanadi@test.uz', email: 'bloklanadi@test.uz' }) }, { authorization: '' });
    expect([signIn.status, signIn.body.error.code]).toEqual([403, 'USER_BLOCKED']);

    await client.send('PATCH', `/admin/users/${session.user.id}`, { blocked: false }, admin);
    expect((await client.loginAs('bloklanadi@test.uz')).user.id).toBe(session.user.id);
  });

  it('cuts off repeated wrong passwords from one address, even before checking the right one', async () => {
    const config = client.app.get<AppConfig>(APP_CONFIG);
    const usual = config.LOGIN_ATTEMPTS_PER_IP_PER_HOUR;
    config.LOGIN_ATTEMPTS_PER_IP_PER_HOUR = 3;
    await client.app.get(RedisService).client.flushdb(); // forget the failed attempts earlier tests made
    try {
      for (let i = 0; i < 3; i++) {
        const wrong = await client.send('POST', '/admin/auth/login', { email: ADMIN.email, password: `wrong-${i}` }, { authorization: '' });
        expect(wrong.status).toBe(401);
      }
      const locked = await client.send('POST', '/admin/auth/login', ADMIN, { authorization: '' });
      expect([locked.status, locked.body.error.code]).toEqual([429, 'RATE_LIMITED']);
    } finally {
      config.LOGIN_ATTEMPTS_PER_IP_PER_HOUR = usual;
    }
  });

  it('does not let an administrator block an administrator', async () => {
    const self = await client.send('PATCH', `/admin/users/${adminId}`, { blocked: true }, admin);
    expect([self.status, self.body.error.code]).toEqual([403, 'FORBIDDEN']);
    const missing = await client.send('PATCH', '/admin/users/usr_missing', { blocked: true }, admin);
    expect([missing.status, missing.body.error.code]).toEqual([404, 'USER_NOT_FOUND']);
  });
});
