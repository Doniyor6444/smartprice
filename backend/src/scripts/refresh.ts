import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { CatalogService } from '../modules/catalog/catalog.service';
import { ReferenceService } from '../modules/reference/reference.service';

/**
 * Runs the scheduled collection once, by hand. The worker does the same on its own schedule.
 *   npm run refresh                          # official prices and rates only
 *   npm run refresh -- catalog               # the whole product catalogue (data/catalog.json)
 *   npm run refresh -- catalog tort sement   # only these catalogue products
 */
async function main(): Promise<void> {
  const [mode, ...names] = process.argv.slice(2);
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['warn', 'error'] });
  if (mode === 'catalog') console.log(await app.get(CatalogService).refresh(undefined, names));
  else console.log(await app.get(ReferenceService).refresh());
  await app.close();
}

void main();
