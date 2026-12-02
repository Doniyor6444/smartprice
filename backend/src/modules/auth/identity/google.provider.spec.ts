import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from 'jose';
import { loadConfig } from '../../../common/config';
import { GoogleIdentityProvider } from './google.provider';

const CLIENT_ID = 'client-123.apps.googleusercontent.com';

describe('GoogleIdentityProvider', () => {
  let sign: (claims: Record<string, unknown>, options?: { audience?: string; issuer?: string; expiresIn?: string }) => Promise<string>;
  let provider: GoogleIdentityProvider;

  beforeAll(async () => {
    const { publicKey, privateKey } = await generateKeyPair('RS256');
    const keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256' }] });
    provider = new GoogleIdentityProvider(loadConfig({ DATABASE_URL: 'x', GOOGLE_CLIENT_ID: CLIENT_ID }), keys);
    sign = (claims, { audience = CLIENT_ID, issuer = 'https://accounts.google.com', expiresIn = '10m' } = {}) =>
      new SignJWT(claims).setProtectedHeader({ alg: 'RS256', kid: 'k1' }).setSubject('google-sub-1').setAudience(audience).setIssuer(issuer).setIssuedAt().setExpirationTime(expiresIn).sign(privateKey);
  });

  const refused = { code: 'GOOGLE_TOKEN_INVALID', status: 401 };
  const person = { email: 'Ali@Example.uz', email_verified: true, name: 'Ali Valiyev', picture: 'https://example.uz/a.png' };

  it('reads the identity from a token Google signed for this application', async () => {
    expect(await provider.verify(await sign(person))).toEqual({
      provider: 'google',
      subject: 'google-sub-1',
      email: 'Ali@Example.uz',
      name: 'Ali Valiyev',
      avatarUrl: 'https://example.uz/a.png',
    });
    expect(await provider.verify(await sign(person, { issuer: 'accounts.google.com' }))).toMatchObject({ subject: 'google-sub-1' });
  });

  it('refuses a token issued for another application', async () => {
    await expect(provider.verify(await sign(person, { audience: 'someone-else.apps.googleusercontent.com' }))).rejects.toMatchObject(refused);
  });

  it('refuses a token from another issuer', async () => {
    await expect(provider.verify(await sign(person, { issuer: 'https://evil.example' }))).rejects.toMatchObject(refused);
  });

  it('refuses an unverified or missing email', async () => {
    await expect(provider.verify(await sign({ ...person, email_verified: false }))).rejects.toMatchObject(refused);
    await expect(provider.verify(await sign({ email: person.email }))).rejects.toMatchObject(refused);
    await expect(provider.verify(await sign({ email_verified: true }))).rejects.toMatchObject(refused);
  });

  it('refuses an expired token and text that is not a token', async () => {
    await expect(provider.verify(await sign(person, { expiresIn: '-1m' }))).rejects.toMatchObject(refused);
    await expect(provider.verify('not-a-token')).rejects.toMatchObject(refused);
  });

  it('refuses a token signed with a key Google does not publish', async () => {
    const other = await generateKeyPair('RS256');
    const forged = await new SignJWT(person).setProtectedHeader({ alg: 'RS256', kid: 'k1' }).setSubject('google-sub-1').setAudience(CLIENT_ID).setIssuer('https://accounts.google.com').setExpirationTime('10m').sign(other.privateKey);
    await expect(provider.verify(forged)).rejects.toMatchObject(refused);
  });

  it('refuses everything when no client id is configured', async () => {
    const unconfigured = new GoogleIdentityProvider(loadConfig({ DATABASE_URL: 'x' }));
    await expect(unconfigured.verify(await sign(person))).rejects.toMatchObject(refused);
  });
});
