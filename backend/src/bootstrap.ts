import multipart from '@fastify/multipart';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { APP_CONFIG, AppConfig } from './common/config';
import { AllExceptionsFilter } from './common/errors';
import { JobService } from './modules/job/job.service';
import { SchedulerService } from './modules/scheduler/scheduler.service';
import { MAX_FILE_BYTES } from './modules/upload/upload.service';

export const API_PREFIX = 'api/v1';

/** Builds the HTTP application; shared by the server entry point and the end-to-end tests. */
export async function createApp(): Promise<NestFastifyApplication> {
  const app = await NestFactory.create<NestFastifyApplication>(AppModule, new FastifyAdapter({ bodyLimit: 1024 * 1024, trustProxy: process.env.TRUST_PROXY === 'true' }), {
    bodyParser: false, // replaced below by a JSON parser that tolerates empty bodies
    logger: process.env.NODE_ENV === 'test' ? ['error'] : ['log', 'warn', 'error'],
  });
  const config = app.get<AppConfig>(APP_CONFIG);

  // Clients often send `Content-Type: application/json` on POSTs that have no body (e.g. POST /products/:id/market/analyze).
  // Fastify rejects that by default; treat an empty JSON body as an empty object instead.
  const fastify = app.getHttpAdapter().getInstance();
  fastify.addContentTypeParser('application/json', { parseAs: 'string' }, (_request, body, done) => {
    try {
      done(null, body ? JSON.parse(body as string) : {});
    } catch {
      done(Object.assign(new Error('Invalid JSON'), { statusCode: 400 }));
    }
  });

  await app.register(multipart, { limits: { fileSize: MAX_FILE_BYTES, files: 1 } });
  app.enableCors({
    origin: config.CORS_ORIGIN === '*' ? true : config.CORS_ORIGIN.split(',').map((o) => o.trim()),
    allowedHeaders: ['Content-Type', 'Authorization', 'Accept-Language'],
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  });
  app.setGlobalPrefix(API_PREFIX);
  app.useGlobalFilters(new AllExceptionsFilter());

  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder().setTitle('SmartPrice AI API').setDescription('See FRONTEND_API.md for the full contract and examples.').setVersion('1.0').build(),
  );
  // The UI's static-file plugin pulls in ESM-only packages Jest cannot load; tests only need the JSON document.
  SwaggerModule.setup('docs', app, document, { ui: process.env.NODE_ENV !== 'test' });

  if (config.RUN_WORKER_IN_API) {
    app.get(JobService).startWorker();
    await app.get(SchedulerService).start();
  }
  return app;
}
