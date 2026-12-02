import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

const KEY_LENGTH = 64;
const COST = 16384;
const STORED = /^scrypt\$([0-9a-f]{32})\$([0-9a-f]{128})$/;

function derive(plain: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(plain, salt, KEY_LENGTH, { N: COST }, (error, key) => (error ? reject(error) : resolve(key)));
  });
}

/** Returns `scrypt$<salt hex>$<hash hex>`. */
export async function hashPassword(plain: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(plain, salt);
  return ['scrypt', salt.toString('hex'), key.toString('hex')].join('$');
}

/** False for a wrong password and for a stored value that is not in the expected form. */
export async function verifyPassword(plain: string, stored: string): Promise<boolean> {
  const match = STORED.exec(stored);
  if (!match) return false;
  const expected = Buffer.from(match[2], 'hex');
  return timingSafeEqual(await derive(plain, Buffer.from(match[1], 'hex')), expected);
}
