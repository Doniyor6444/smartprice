import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { JobService } from './modules/job/job.service';

/** Background worker: runs market collection and file reading so the API process never waits on them. */
async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule);
  app.enableShutdownHooks();
  app.get(JobService).startWorker();
  new Logger('Worker').log('Worker ready');
}

void main();
