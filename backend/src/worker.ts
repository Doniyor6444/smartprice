import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { JobService } from './modules/job/job.service';
import { SchedulerService } from './modules/scheduler/scheduler.service';

/** Background worker: runs market collection, file reading and the scheduled collection so the API process never waits on them. */
async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule);
  app.enableShutdownHooks();
  app.get(JobService).startWorker();
  await app.get(SchedulerService).start();
  new Logger('Worker').log('Worker ready');
}

void main();
