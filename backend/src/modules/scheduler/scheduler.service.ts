import { Inject, Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import { APP_CONFIG, AppConfig } from '../../common/config';
import { CatalogService } from '../catalog/catalog.service';
import { queueConnection } from '../job/job.service';
import { ReferenceService } from '../reference/reference.service';

const QUEUE_NAME = 'maintenance';
type Task = 'reference' | 'catalog';

/**
 * Recurring background collection: official benchmark prices every morning and the product
 * catalogue every night. The schedule lives in Redis, so with several worker processes each run
 * still happens once.
 */
@Injectable()
export class SchedulerService implements OnModuleDestroy {
  private readonly logger = new Logger(SchedulerService.name);
  private readonly stop = new AbortController();
  private queue?: Queue;
  private worker?: Worker;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly reference: ReferenceService,
    private readonly catalog: CatalogService,
  ) {}

  /** Registers the schedules and starts running them in this process. Called by the worker entry point. */
  async start(): Promise<void> {
    if (!this.config.SCHEDULER_ENABLED || this.queue) return;
    const connection = queueConnection(this.config.REDIS_URL);
    const options = { connection, prefix: this.config.QUEUE_PREFIX };
    this.queue = new Queue(QUEUE_NAME, options);
    this.queue.on('error', (error) => this.logger.warn(`queue: ${error.message}`));

    const keep = { removeOnComplete: 20, removeOnFail: 20 };
    const tz = this.config.SCHEDULER_TZ;
    await this.queue.upsertJobScheduler('reference', { pattern: this.config.REFERENCE_CRON, tz }, { name: 'reference', opts: keep });
    await this.queue.upsertJobScheduler('catalog', { pattern: this.config.CATALOG_CRON, tz }, { name: 'catalog', opts: keep });
    // A new installation should not wait until tomorrow morning for its first rates and benchmark prices.
    if (await this.reference.isEmpty()) await this.queue.add('reference', {}, { ...keep, jobId: 'first-reference' });

    this.worker = new Worker(QUEUE_NAME, (job) => this.run(job.name as Task), { ...options, concurrency: 1 });
    this.worker.on('error', (error) => this.logger.warn(`worker: ${error.message}`));
    this.worker.on('failed', (job, error) => this.logger.error(`${job?.name} run failed: ${error.message}`));
    this.logger.log(`Scheduler started: reference "${this.config.REFERENCE_CRON}", catalogue "${this.config.CATALOG_CRON}" (${tz})`);
  }

  private async run(task: Task): Promise<unknown> {
    if (task === 'reference') return this.reference.refresh(this.stop.signal);
    if (task === 'catalog') return this.catalog.refresh(this.stop.signal);
    throw new Error(`unknown scheduled task ${String(task)}`);
  }

  async onModuleDestroy(): Promise<void> {
    this.stop.abort(); // a catalogue run can take an hour; do not hold shutdown for it
    await this.worker?.close();
    await this.queue?.close();
  }
}
