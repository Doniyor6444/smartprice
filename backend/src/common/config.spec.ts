import { loadConfig } from './config';

describe('auth settings', () => {
  it('has the documented defaults', () => {
    const config = loadConfig({ DATABASE_URL: 'x' });
    expect(config.ACCESS_TOKEN_TTL_SECONDS).toBe(900);
    expect(config.REFRESH_TOKEN_TTL_DAYS).toBe(30);
    expect(config.AUTH_DEV_LOGIN).toBe(false);
    expect(config.AUTH_IDENTITY).toBe('google');
    expect(config.LOGIN_ATTEMPTS_PER_IP_PER_HOUR).toBe(60);
  });

  it('refuses to start in production without a real signing secret', () => {
    expect(() => loadConfig({ DATABASE_URL: 'x', NODE_ENV: 'production' })).toThrow(/JWT_SECRET/);
    expect(() => loadConfig({ DATABASE_URL: 'x', NODE_ENV: 'production', JWT_SECRET: 'short' })).toThrow(/JWT_SECRET/);
  });

  it('refuses the scripted identity provider in production', () => {
    expect(() => loadConfig({ DATABASE_URL: 'x', NODE_ENV: 'production', JWT_SECRET: 'a'.repeat(32), AUTH_IDENTITY: 'fake' })).toThrow(/AUTH_IDENTITY/);
  });

  it('starts in production with a 32-character secret', () => {
    expect(() => loadConfig({ DATABASE_URL: 'x', NODE_ENV: 'production', JWT_SECRET: 'a'.repeat(32) })).not.toThrow();
  });
});
