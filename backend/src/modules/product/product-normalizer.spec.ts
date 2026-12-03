import type { RedisService } from '../../common/redis.service';
import type { AiService } from '../ai/ai.service';
import { ProductNormalizer } from './product-normalizer';

function fakeRedis(): RedisService {
  const store = new Map<string, unknown>();
  return {
    key: (...parts: string[]) => parts.join(':'),
    getJson: (key: string) => Promise.resolve(store.get(key) ?? null),
    setJson: (key: string, value: unknown) => Promise.resolve(void store.set(key, value)),
  } as unknown as RedisService;
}

describe('ProductNormalizer', () => {
  const answer = { normalizedName: 'Tort', brand: null, category: 'Qandolat', searchQueries: ['tort', 'торт'] };

  it('asks the model once per name, whatever the letter case', async () => {
    const extract = jest.fn().mockResolvedValue(answer);
    const normalizer = new ProductNormalizer({ available: true, extract } as unknown as AiService, fakeRedis());

    const first = await normalizer.normalize('Uy sharoitida tort');
    const second = await normalizer.normalize('uy sharoitida TORT');

    expect(extract).toHaveBeenCalledTimes(1);
    expect(first).toMatchObject({ normalizedName: 'tort', byAi: true });
    expect(second).toEqual(first);
  });

  it('does not remember the rule-based answer given while the model is down', async () => {
    const extract = jest.fn().mockRejectedValueOnce(new Error('busy')).mockResolvedValue(answer);
    const normalizer = new ProductNormalizer({ available: true, extract } as unknown as AiService, fakeRedis());

    expect((await normalizer.normalize('tort 2 kg')).byAi).toBe(false);
    expect((await normalizer.normalize('tort 2 kg')).byAi).toBe(true);
  });
});
