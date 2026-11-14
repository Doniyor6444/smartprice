import { Logger } from '@nestjs/common';
import { createApp } from './bootstrap';
import { APP_CONFIG, AppConfig } from './common/config';

async function main(): Promise<void> {
  const app = await createApp();
  const { PORT } = app.get<AppConfig>(APP_CONFIG);
  app.enableShutdownHooks();
  await app.listen(PORT, '0.0.0.0');
  new Logger('Main').log(`API on http://localhost:${PORT}/api/v1, docs on http://localhost:${PORT}/docs`);
}

void main();
