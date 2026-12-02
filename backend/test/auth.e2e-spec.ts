import { SignJWT } from 'jose';
import { TestClient, createClient, googleCredential } from './helpers';

describe('sign-in', () => {
  let client: TestClient;
  const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

  beforeAll(async () => {
    client = await createClient();
  });
  afterAll(async () => {
    await client.close();
  });

  it('signs a new person in with Google and tells the client onboarding is still to do', async () => {
    const { status, body } = await client.send('POST', '/auth/google', { idToken: googleCredential('ali@example.uz') });
    expect(status).toBe(200);
    expect(body.user).toMatchObject({ email: 'ali@example.uz', role: 'user', accountType: null, onboardingRequired: true, organization: null });
    expect(body.expiresIn).toBe(900);
    expect(typeof body.accessToken).toBe('string');
    expect(typeof body.refreshToken).toBe('string');

    const me = await client.get('/auth/me', bearer(body.accessToken));
    expect(me.status).toBe(200);
    expect(me.body.user.id).toBe(body.user.id);
    expect(me.body.greeting.length).toBeGreaterThan(0);
    expect(me.body.examples.length).toBeGreaterThan(0);
  });

  it('keeps one account for one person', async () => {
    const first = await client.loginAs('vali@example.uz');
    const again = await client.loginAs('vali@example.uz');
    expect(again.user.id).toBe(first.user.id);
    // Google reports the same mailbox in another letter case under a different subject id.
    const upper = await client.loginAs('VALI@Example.uz', { sub: 'another-subject' });
    expect(upper.user.id).toBe(first.user.id);
    expect(await client.prisma.user.count({ where: { email: 'vali@example.uz' } })).toBe(1);
  });

  it('refuses a Google token that is not verified or not a token', async () => {
    const unverified = await client.send('POST', '/auth/google', { idToken: googleCredential('x@example.uz', { emailVerified: false }) });
    expect(unverified.status).toBe(401);
    expect(unverified.body.error.code).toBe('GOOGLE_TOKEN_INVALID');
    const junk = await client.send('POST', '/auth/google', { idToken: 'x' });
    expect(junk.status).toBe(401);
    expect(junk.body.error.code).toBe('GOOGLE_TOKEN_INVALID');
    const empty = await client.send('POST', '/auth/google', {});
    expect(empty.status).toBe(400);
    expect(empty.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('answers 401, never 500, to a missing or malformed Authorization header', async () => {
    const code = async (headers: Record<string, string>) => {
      const { status, body } = await client.get('/auth/me', headers);
      return [status, body.error.code];
    };
    expect(await code({ authorization: '' })).toEqual([401, 'AUTH_REQUIRED']);
    expect(await code({ authorization: 'Basic abc' })).toEqual([401, 'AUTH_REQUIRED']);
    expect(await code({ authorization: 'Bearer abc' })).toEqual([401, 'TOKEN_INVALID']);
    const foreign = await new SignJWT({ role: 'admin' }).setProtectedHeader({ alg: 'HS256' }).setSubject('usr_x').setExpirationTime('1h').sign(new TextEncoder().encode('another-secret-another-secret-123'));
    expect(await code(bearer(foreign))).toEqual([401, 'TOKEN_INVALID']);
  });

  it('refreshes tokens and signs out', async () => {
    const session = await client.loginAs('sara@example.uz');
    const refreshed = await client.send('POST', '/auth/refresh', { refreshToken: session.refreshToken });
    expect(refreshed.status).toBe(200);
    expect(refreshed.body.refreshToken).not.toBe(session.refreshToken);
    expect(refreshed.body.user.id).toBe(session.user.id);
    expect((await client.get('/auth/me', bearer(refreshed.body.accessToken))).status).toBe(200);

    const out = await client.send('POST', '/auth/logout', { refreshToken: refreshed.body.refreshToken });
    expect(out.status).toBe(204);
    const after = await client.send('POST', '/auth/refresh', { refreshToken: refreshed.body.refreshToken });
    expect(after.status).toBe(401);
    expect(after.body.error.code).toBe('TOKEN_INVALID');
  });

  it('has no dev-login unless it is switched on', async () => {
    const { status } = await client.send('POST', '/auth/dev-login', { email: 'a@example.uz', key: 'whatever-key' });
    expect(status).toBe(404);
  });
});
