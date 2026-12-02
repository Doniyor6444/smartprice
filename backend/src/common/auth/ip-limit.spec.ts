import { loadConfig } from '../config';
import type { RedisService } from '../redis.service';
import { IpLimiter } from './ip-limit';

function limiter(limit: number, failing = false) {
  const counts = new Map<string, number>();
  const redis = {
    key: (...parts: string[]) => parts.join(':'),
    client: {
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

describe('IpLimiter', () => {
  it('cuts one address off after the limit and leaves other addresses alone', async () => {
    const ip = limiter(3);
    for (let i = 0; i < 3; i++) await ip.hit('1.1.1.1', 'sign-in');
    await expect(ip.hit('1.1.1.1', 'sign-in')).rejects.toMatchObject({ code: 'RATE_LIMITED', status: 429 });
    await expect(ip.hit('2.2.2.2', 'sign-in')).resolves.toBeUndefined();
  });

  it('lets requests through when the counter store is down', async () => {
    await expect(limiter(1, true).hit('1.1.1.1', 'sign-in')).resolves.toBeUndefined();
  });
});
