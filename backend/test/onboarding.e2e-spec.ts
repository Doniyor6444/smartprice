import { TestClient, createClient } from './helpers';

/** First row of data/dominant-entities.json. */
const REGISTRY_STIR = '200000001';

describe('onboarding', () => {
  let client: TestClient;
  const bearer = (token: string) => ({ authorization: `Bearer ${token}` });
  const onboard = async (email: string, body: unknown) => {
    const session = await client.loginAs(email);
    return { session, response: await client.send('POST', '/me/onboarding', body, bearer(session.accessToken)) };
  };

  beforeAll(async () => {
    client = await createClient();
  });
  afterAll(async () => {
    await client.close();
  });

  it('registers an entrepreneur, once', async () => {
    const { session, response } = await onboard('tadbirkor@example.uz', { accountType: 'entrepreneur' });
    expect(response.status).toBe(200);
    expect(response.body.user).toMatchObject({ accountType: 'entrepreneur', onboardingRequired: false, organization: null });

    const again = await client.send('POST', '/me/onboarding', { accountType: 'entrepreneur' }, bearer(session.accessToken));
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('ALREADY_ONBOARDED');
  });

  it('marks a legal entity found in the registry as waiting for an administrator', async () => {
    const { session, response } = await onboard('monopol@example.uz', {
      accountType: 'legal_entity',
      organization: { name: 'Hududiy elektr tarmoqlari', stir: '200 000 001', region: 'Toshkent' },
    });
    expect(response.status).toBe(200);
    expect(response.body.user.organization).toMatchObject({ stir: REGISTRY_STIR, monopolyStatus: 'pending', isMonopolist: false, region: 'Toshkent' });
    expect(response.body.user.organization.registryMatch.name.length).toBeGreaterThan(0);

    const me = await client.get('/auth/me', bearer(session.accessToken));
    expect(me.body.user.organization.monopolyStatus).toBe('pending');
  });

  it('treats a legal entity outside the registry as an ordinary company', async () => {
    const { response } = await onboard('firma@example.uz', { accountType: 'legal_entity', organization: { name: 'Oddiy MChJ', stir: '399999999' } });
    expect(response.status).toBe(200);
    expect(response.body.user.organization).toMatchObject({ monopolyStatus: 'none', isMonopolist: false, registryMatch: null });
  });

  it('refuses a taken STIR, a missing organization and a malformed STIR', async () => {
    const taken = await onboard('ikkinchi@example.uz', { accountType: 'legal_entity', organization: { name: 'Boshqa', stir: '399999999' } });
    expect([taken.response.status, taken.response.body.error.code]).toEqual([409, 'STIR_TAKEN']);
    // The refused attempt must leave the user free to try again.
    const missing = await client.send('POST', '/me/onboarding', { accountType: 'legal_entity' }, bearer(taken.session.accessToken));
    expect([missing.status, missing.body.error.code]).toEqual([400, 'ORGANIZATION_REQUIRED']);
    const malformed = await client.send('POST', '/me/onboarding', { accountType: 'legal_entity', organization: { name: 'Boshqa', stir: '12' } }, bearer(taken.session.accessToken));
    expect([malformed.status, malformed.body.error.code]).toEqual([400, 'STIR_INVALID']);
    const unknownType = await client.send('POST', '/me/onboarding', { accountType: 'regulator' }, bearer(taken.session.accessToken));
    expect([unknownType.status, unknownType.body.error.code]).toEqual([400, 'VALIDATION_ERROR']);
  });

  it('lets a legal entity change its details but not its STIR', async () => {
    const { session } = await onboard('ozgarish@example.uz', { accountType: 'legal_entity', organization: { name: 'Eski nom', stir: '388888888' } });
    const changed = await client.send('PATCH', '/me/organization', { name: 'Yangi nom', activity: 'Savdo', stir: '377777777' }, bearer(session.accessToken));
    expect(changed.status).toBe(200);
    expect(changed.body).toMatchObject({ name: 'Yangi nom', activity: 'Savdo', stir: '388888888' });
  });

  it('has no organization to change for an entrepreneur, and requires sign-in', async () => {
    const { session } = await onboard('yakka@example.uz', { accountType: 'entrepreneur' });
    const response = await client.send('PATCH', '/me/organization', { name: 'X' }, bearer(session.accessToken));
    expect([response.status, response.body.error.code]).toEqual([404, 'ORGANIZATION_NOT_FOUND']);
    expect((await client.send('POST', '/me/onboarding', { accountType: 'entrepreneur' }, { authorization: '' })).status).toBe(401);
  });
});
