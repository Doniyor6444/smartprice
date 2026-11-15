import { Inject, Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import type { Job as JobRow } from '@prisma/client';
import { Queue, Worker } from 'bullmq';
import { APP_CONFIG, AppConfig } from '../../common/config';
import { AppError } from '../../common/errors';
import { newId } from '../../common/ids';
import { hasMessage, Locale, MessageKey, t } from '../../common/i18n';
import { PrismaService } from '../../common/prisma.service';

export type JobType = 'market' | 'upload';
export type JobStatus = 'queued' | 'running' | 'done' | 'failed';
export type JobHandler = (job: JobRow, payload: Record<string, unknown>) => Promise<void>;

export interface JobDto {
  id: string;
  type: JobType;
  status: JobStatus;
  progress: number;
  step: string;
  found: number;
  error?: string;
}

export function toJobDto(job: JobRow, locale: Locale): JobDto {
  const stepKey = job.step ?? 'STEP_QUEUED';
  return {
    id: job.id,
    type: job.type as JobType,
    status: job.status as JobStatus,
    progress: job.progress,
    step: hasMessage(stepKey) ? t(stepKey, locale) : stepKey,
    found: job.found,
    ...(job.error ? { error: job.error } : {}),
  };
}

const QUEUE_NAME = 'jobs';

export interface QueueConnection {
  host: string;
  port: number;
  db: number;
  password?: string;
  maxRetriesPerRequest: null;
}

/** BullMQ connection options from a redis:// URL. */
export function queueConnection(redisUrl: string): QueueConnection {
  const url = new URL(redisUrl);
  return {
    host: url.hostname,
    port: Number(url.port || 6379),
    db: Number(url.pathname.slice(1) || 0),
    ...(url.password ? { password: decodeURIComponent(url.password) } : {}),
    maxRetriesPerRequest: null,
  };
}

/**
 * Slow work (collecting offers, reading files) runs here, outside the request path, so the API
 * stays responsive. State lives in the `jobs` table; BullMQ only carries the work to a worker.
 */
@Injectable()
export class JobService implements OnModuleDestroy {
  private readonly logger = new Logger(JobService.name);
  private readonly handlers = new Map<JobType, JobHandler>();
  private readonly connection: QueueConnection;
  private readonly queue: Queue;
  private worker?: Worker;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {
    this.connection = queueConnection(config.REDIS_URL);
    this.queue = new Queue(QUEUE_NAME, { connection: this.connection, prefix: config.QUEUE_PREFIX });
    this.queue.on('error', (error) => this.logger.warn(`queue: ${error.message}`));
  }

  register(type: JobType, handler: JobHandler): void {
    this.handlers.set(type, handler);
  }

  /** Starts consuming jobs in this process. Called by the worker entry point (or the API in single-process mode). */
  startWorker(concurrency = 4): void {
    if (this.worker) return;
    this.worker = new Worker(
      QUEUE_NAME,
      async (queued) => {
        const { jobId, payload } = queued.data as { jobId: string; payload: Record<string, unknown> };
        await this.run(jobId, payload);
      },
      { connection: this.connection, prefix: this.config.QUEUE_PREFIX, concurrency },
    );
    this.worker.on('error', (error) => this.logger.warn(`worker: ${error.message}`));
    this.logger.log(`Job worker started (concurrency ${concurrency})`);
  }

  async enqueue(productId: string, type: JobType, payload: Record<string, unknown> = {}): Promise<JobRow> {
    const job = await this.prisma.job.create({ data: { id: newId('job'), productId, type, step: 'STEP_QUEUED' } });
    await this.queue.add(type, { jobId: job.id, payload }, { removeOnComplete: true, removeOnFail: true });
    return job;
  }

  /** Records a job that needed no background work, so clients see one uniform shape. */
  createFinished(productId: string, type: JobType, found: number): Promise<JobRow> {
    return this.prisma.job.create({
      data: { id: newId('job'), productId, type, status: 'done', progress: 100, step: 'STEP_DONE', found },
    });
  }

  findActive(productId: string, type: JobType): Promise<JobRow | null> {
    return this.prisma.job.findFirst({ where: { productId, type, status: { in: ['queued', 'running'] } }, orderBy: { createdAt: 'desc' } });
  }

  async getOwned(sessionId: string, jobId: string): Promise<JobRow> {
    const job = await this.prisma.job.findFirst({ where: { id: jobId, product: { sessionId } } });
    if (!job) throw AppError.notFound('JOB_NOT_FOUND');
    return job;
  }

  async progress(jobId: string, progress: number, step: MessageKey, found?: number): Promise<void> {
    await this.prisma.job.update({ where: { id: jobId }, data: { progress, step, ...(found !== undefined ? { found } : {}) } });
  }

  private async run(jobId: string, payload: Record<string, unknown>): Promise<void> {
    const job = await this.prisma.job.findUnique({ where: { id: jobId } });
    if (!job || job.status !== 'queued') return;
    const handler = this.handlers.get(job.type as JobType);
    try {
      if (!handler) throw new Error(`no handler for job type ${job.type}`);
      await this.prisma.job.update({ where: { id: jobId }, data: { status: 'running' } });
      await handler(job, payload);
      await this.prisma.job.update({ where: { id: jobId }, data: { status: 'done', progress: 100, step: 'STEP_DONE' } });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`job ${jobId} (${job.type}) failed: ${message}`);
      await this.prisma.job.update({ where: { id: jobId }, data: { status: 'failed', error: message.slice(0, 300) } });
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue.close();
  }
}
