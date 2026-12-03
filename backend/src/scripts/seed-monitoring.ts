import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { MonitoringService } from '../modules/monitoring/monitoring.service';
import { MIN_MONTHS } from '../modules/monitoring/mock-market';

/**
 * Refills the monitoring tables with mock data (about 500 products, their sellers and monthly prices).
 * Everything already in those tables is replaced; nothing else in the database is touched.
 *   npm run seed:mock                              # twelve months ending with the current one
 *   npm run seed:mock -- --until=2026-12 --months=24
 */
async function main(): Promise<void> {
  const option = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];
  const until = option('until') ?? new Date().toISOString().slice(0, 7);
  const months = Number(option('months') ?? 12);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(until) || !Number.isInteger(months) || months < MIN_MONTHS || months > 60) throw new Error(`usage: seed:mock [--until=YYYY-MM] [--months=${MIN_MONTHS}..60]`);
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  try {
    const market = await app.get(MonitoringService).seed({ until, months });
    console.log(`Mock monitoring data: ${market.products.length} products, ${market.sellers.length} sellers, ${market.prices.length} prices, ${market.months[0]}..${market.months.at(-1)}, ${market.anomalies.length} planted alerts`);
  } finally {
    await app.close();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
