import { Injectable, Logger } from '@nestjs/common';
import { z } from 'zod';
import { RedisService } from '../../common/redis.service';
import { hasCyrillic, latinToCyrillic, normalizeName } from '../../common/translit';
import { AiService } from '../ai/ai.service';

const schema = z.object({
  normalizedName: z
    .string()
    .describe(
      'Short canonical product name in Uzbek Latin, lower case. For a generic product: the kind only, without size or adjectives ("tort", "erkaklar futbolkasi"). When the user names a brand or a model, keep them, because another brand or model is a different product with a different price ("samsung galaxy a55", "nike air force 1", "coca-cola 1.5 l")',
    ),
  brand: z.string().nullable().describe('Brand or maker the user named ("Samsung", "Artel", "Nike"); null when the name is generic'),
  category: z.string().describe('Product category in the language of the input, one or two words. Example: "Qandolat"'),
  searchQueries: z
    .array(z.string())
    .describe(
      'For a generic product: 3 to 6 short search phrases a buyer would type on Uzbek marketplaces and Telegram channels, in Uzbek Latin, Uzbek Cyrillic and Russian. For a branded product: 2 to 4 phrases that all contain the brand and the model, as buyers write them',
    ),
});

export type NormalizedProduct = z.infer<typeof schema>;

const SYSTEM = `You normalize product names typed by small-business owners in Uzbekistan so that competitor offers can be searched for.
The name may be in Uzbek (Latin or Cyrillic) or Russian and may contain sizes, typos or filler words.
Return only what the schema asks for. Do not invent a different product.`;
/** The same name always normalizes the same way, so a model's answer is reused for a month. */
const CACHE_TTL_SECONDS = 30 * 24 * 3600;

/** Turns a free-text product name into a matching key, a category and search phrases. */
@Injectable()
export class ProductNormalizer {
  private readonly logger = new Logger(ProductNormalizer.name);

  constructor(
    private readonly ai: AiService,
    private readonly redis: RedisService,
  ) {}

  async normalize(name: string, timeoutMs = 5_000): Promise<NormalizedProduct & { byAi: boolean }> {
    if (this.ai.available) {
      const cacheKey = this.redis.key('normalized3', normalizeName(name));
      const cached = await this.redis.getJson<NormalizedProduct>(cacheKey);
      if (cached) return { ...cached, byAi: true };
      try {
        const result = await this.ai.extract({
          task: 'normalize_product',
          tier: 'fast',
          system: SYSTEM,
          prompt: `Product name: ${JSON.stringify(name)}`,
          schema,
          signal: AbortSignal.timeout(timeoutMs),
        });
        const queries = dedupe([...result.searchQueries, name].map((q) => q.trim()).filter(Boolean)).slice(0, 6);
        const brand = result.brand?.trim() || null;
        const normalized = { normalizedName: normalizeName(result.normalizedName) || normalizeName(name), brand, category: result.category, searchQueries: queries };
        await this.redis.setJson(cacheKey, normalized, CACHE_TTL_SECONDS);
        return { ...normalized, byAi: true };
      } catch (error) {
        this.logger.warn(`AI normalization failed, using heuristic: ${(error as Error).message}`);
      }
    }
    return { ...heuristicNormalize(name), byAi: false };
  }
}

/** Fallback without AI: drop sizes and filler, keep the head words, add a Cyrillic variant. */
export function heuristicNormalize(name: string): NormalizedProduct {
  const cleaned = normalizeName(name)
    .replace(/\b\d+([.,]\d+)?\s*(kg|g|gr|l|ml|sm|cm|m|dona|ta|шт|кг|г|л|мл|см|м|дона|та)?\b/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const normalizedName = cleaned || normalizeName(name);
  const queries = [normalizedName];
  if (!hasCyrillic(normalizedName)) queries.push(latinToCyrillic(normalizedName));
  return { normalizedName, brand: null, category: '', searchQueries: dedupe(queries) };
}

function dedupe(values: string[]): string[] {
  return [...new Set(values)];
}
