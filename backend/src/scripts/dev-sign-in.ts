/**
 * Signs a throwaway seller in for the scripts that drive a running server (fixtures, load test).
 * The server must run with AUTH_DEV_LOGIN=true and the same AUTH_DEV_LOGIN_KEY as this process.
 */
export async function devSignIn(api: string, email: string): Promise<{ accessToken: string; response: Record<string, unknown> }> {
  const key = process.env.AUTH_DEV_LOGIN_KEY;
  if (!key) throw new Error('AUTH_DEV_LOGIN_KEY is not set');
  const headers = { 'content-type': 'application/json' };
  const signIn = await fetch(`${api}/auth/dev-login`, { method: 'POST', headers, body: JSON.stringify({ email, key }) });
  if (signIn.status === 404) throw new Error('The server has no dev-login: start it with AUTH_DEV_LOGIN=true');
  if (!signIn.ok) throw new Error(`dev-login failed with HTTP ${signIn.status}`);
  const response = (await signIn.json()) as { accessToken: string; user: { onboardingRequired: boolean } };
  if (response.user.onboardingRequired) {
    await fetch(`${api}/me/onboarding`, {
      method: 'POST',
      headers: { ...headers, authorization: `Bearer ${response.accessToken}` },
      body: JSON.stringify({ accountType: 'entrepreneur' }),
    });
  }
  return { accessToken: response.accessToken, response };
}
