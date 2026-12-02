import { HttpStatus } from '@nestjs/common';
import { loadConfig } from '../config';
import { AppError } from '../errors';
import type { RedisService } from '../redis.service';
import { IpLimiter } from './ip-limit';

function limiter(limit: number, failing = false) {
  const counts = new Map<string, number>();
  const redis = {
    key: (...parts: string[]) => parts.join(':'),
    client: {
      get: async (key: string) => {
        if (failing) throw new Error('redis is down');
        return counts.has(key) ? String(counts.get(key)) : null;
      },
      incr: async (key: string) => {
        if (failing) throw new Error('redis is down');
        counts.set(key, (counts.get(key) ?? 0) + 1);
        return counts.get(key);
      },
      expire: async () => 1,
    },
  } as unknown as RedisService;
  return new IpLimiter(redis, loadConfig({ DATABASE_URL: 'x', LOGIN_ATTEMPTS_PER_IP_PER_HOUR: String(limit) }));
}

const wrongPassword = async () => {
  throw new AppError('CREDENTIALS_INVALID', HttpStatus.UNAUTHORIZED);
};

describe('IpLimiter', () => {
  it('cuts one address off after the limit of failed attempts and leaves other addresses alone', async () => {
    const ip = limiter(3);
    for (let i = 0; i < 3; i++) await expect(ip.attempt('1.1.1.1', 'sign-in', wrongPassword)).rejects.toMatchObject({ code: 'CREDENTIALS_INVALID' });
    // Even the right password is refused now, without being checked.
    const run = jest.fn(async () => 'in');
    await expect(ip.attempt('1.1.1.1', 'sign-in', run)).rejects.toMatchObject({ code: 'RATE_LIMITED', status: 429 });
    expect(run).not.toHaveBeenCalled();
    await expect(ip.attempt('2.2.2.2', 'sign-in', async () => 'in')).resolves.toBe('in');
  });

  it('does not count successful sign-ins, so a hall behind one address is not locked out', async () => {
    const ip = limiter(3);
    for (let i = 0; i < 50; i++) await expect(ip.attempt('1.1.1.1', 'sign-in', async () => 'in')).resolves.toBe('in');
  });

  it('does not count failures that are not refused credentials', async () => {
    const ip = limiter(1);
    const conflict = async () => {
      throw new AppError('USER_BLOCKED', HttpStatus.FORBIDDEN);
    };
    for (let i = 0; i < 5; i++) await expect(ip.attempt('1.1.1.1', 'sign-in', conflict)).rejects.toMatchObject({ code: 'USER_BLOCKED' });
  });

  it('lets requests through when the counter store is down', async () => {
    await expect(limiter(1, true).attempt('1.1.1.1', 'sign-in', async () => 'in')).resolves.toBe('in');
  });
});
