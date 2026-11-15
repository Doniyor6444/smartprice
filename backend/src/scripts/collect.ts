import { NestFactory } from '@nestjs/core';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { AppModule } from '../app.module';
import { normalizeName } from '../common/translit';
import { CollectorService } from '../modules/collector/collector.service';
import { MarketService } from '../modules/market/market.service';
import { ProductNormalizer } from '../modules/product/product-normalizer';

/**
 * Pre-fills the database with real competitor offers so common products answer instantly.
 *   npm run collect                      # products from data/demo-products.json
 *   npm run collect -- "tort" "somsa"    # specific products
 * Re-running refreshes prices of offers already stored (matched by link) instead of duplicating them.
 */
async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const products: string[] = args.length ? args : JSON.parse(readFileSync(resolve(process.cwd(), 'data', 'demo-products.json'), 'utf8'));

  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['warn', 'error'] });
  const normalizer = app.get(ProductNormalizer);
  const collector = app.get(CollectorService);
  const market = app.get(MarketService);

  let total = 0;
  for (const name of products) {
    const normalized = await normalizer.normalize(name);
    const key = normalizeName(normalized.normalizedName);
    try {
      const offers = await collector.collect({ name, normalizedName: key, unit: null, searchQueries: normalized.searchQueries }, () => undefined, { signal: AbortSignal.timeout(90_000) });
      await market.storeListings(key, offers);
      total += offers.length;
      console.log(`${name.padEnd(24)} key="${key}"  stored ${offers.length} offers (${offers.filter((o) => o.isWholesale).length} wholesale)`);
    } catch (error) {
      console.log(`${name.padEnd(24)} FAILED: ${(error as Error).message}`);
    }
    await new Promise((r) => setTimeout(r, 1500)); // be polite to the sources
  }
  console.log(`Done: ${total} offers for ${products.length} products.`);
  await app.close();
}

void main();
