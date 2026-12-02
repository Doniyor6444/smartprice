import { hashPassword, verifyPassword } from './password';

describe('passwords', () => {
  it('stores a different hash each time', async () => {
    expect(await hashPassword('secret-pass')).not.toBe(await hashPassword('secret-pass'));
  });

  it('accepts the right password and refuses a wrong one', async () => {
    const stored = await hashPassword('secret-pass');
    expect(stored).not.toContain('secret-pass');
    expect(await verifyPassword('secret-pass', stored)).toBe(true);
    expect(await verifyPassword('secret-pasS', stored)).toBe(false);
  });

  it('refuses a malformed stored value instead of throwing', async () => {
    expect(await verifyPassword('x', 'garbage')).toBe(false);
    expect(await verifyPassword('x', 'scrypt$zz$zz')).toBe(false);
  });
});
