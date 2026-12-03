import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { CatalogService } from '../modules/catalog/catalog.service';
import { ReferenceService } from '../modules/reference/reference.service';

/**
 * Runs the scheduled collection once, by hand. The worker does the same on its own schedule.
 *   npm run refresh                                # official prices and rates only
 *   npm run refresh -- catalog                     # the whole product catalogue (data/catalog.json)
 *   npm run refresh -- catalog tort sement         # only these catalogue products
 *   npm run refresh -- catalog --category=food     # only these categories (comma-separated)
 *   npm run refresh -- catalog --rejudge           # read stored offers again too (after the matching rules changed)
 *   npm run refresh -- catalog --web tort          # also search the open web for each product (paid per product)
 *   npm run refresh -- catalog --ai-max=2000       # let a model read at most this many offers (default CATALOG_AI_MAX_OFFERS)
 */
async function main(): Promise<void> {
  const [mode, ...args] = process.argv.slice(2);
  const flags = args.filter((arg) => arg.startsWith('--'));
  const names = args.filter((arg) => !arg.startsWith('--'));
  const categories = flags
    .filter((flag) => flag.startsWith('--category='))
    .flatMap((flag) => flag.slice('--category='.length).split(','))
    .filter(Boolean);
  const aiMax = flags.find((flag) => flag.startsWith('--ai-max='))?.slice('--ai-max='.length);
  const unknown = flags.filter((flag) => !['--rejudge', '--web'].includes(flag) && !flag.startsWith('--category=') && !flag.startsWith('--ai-max='));
  if (unknown.length) throw new Error(`Unknown option: ${unknown.join(', ')}`);

  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['warn', 'error'] });
  if (mode === 'catalog') {
    const summary = await app.get(CatalogService).refresh(undefined, {
      names,
      categories,
      rejudge: flags.includes('--rejudge'),
      web: flags.includes('--web'),
      ...(aiMax !== undefined && Number.isFinite(Number(aiMax)) ? { aiMaxOffers: Number(aiMax) } : {}),
      onProduct: (line) => console.log(line),
    });
    console.log(summary);
  } else console.log(await app.get(ReferenceService).refresh());
  await app.close();
}

void main();
