import 'dotenv/config';
import { z } from 'zod';

const providerName = z.enum(['anthropic', 'gemini', 'fake']);

const schema = z.object({
  NODE_ENV: z.string().default('development'),
  PORT: z.coerce.number().int().default(4000),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().default('redis://127.0.0.1:6379/3'),
  QUEUE_PREFIX: z.string().default('smp'),
  CORS_ORIGIN: z.string().default('*'),
  RATE_LIMIT_PER_MINUTE: z.coerce.number().int().default(240),
  /** New anonymous sessions one IP address may open per hour; stops scripted session churn from draining AI credits. */
  SESSIONS_PER_IP_PER_HOUR: z.coerce.number().int().default(120),
  /** Set to true behind a reverse proxy (Caddy, nginx) so the client IP is read from X-Forwarded-For. */
  TRUST_PROXY: z
    .string()
    .default('false')
    .transform((v) => v === 'true'),
  /** Run queue processors inside the API process (single-process dev / tests). */
  RUN_WORKER_IN_API: z
    .string()
    .default('false')
    .transform((v) => v === 'true'),
  DATA_DIR: z.string().default('data'),
  UPLOAD_DIR: z.string().default('uploads'),

  AI_PROVIDER_MAIN: providerName.default('anthropic'),
  AI_PROVIDER_FALLBACK: providerName.optional(),
  ANTHROPIC_API_KEY: z.string().optional(),
  ANTHROPIC_MODEL_MAIN: z.string().default('claude-opus-5-5'),
  ANTHROPIC_MODEL_FAST: z.string().default('claude-haiku-5-5'),
  GEMINI_API_KEY: z.string().optional(),
  /** Comma-separated, tried in order when a model is busy or out of quota. */
  /** Comma-separated, tried in order when a model is busy or out of quota. */
  GEMINI_MODEL_MAIN: z.string().optional(),
  GEMINI_MODEL_FAST: z.string().optional(),
  AI_TIMEOUT_MS: z.coerce.number().int().default(30_000),

  USD_RATE: z.coerce.number().default(12_800),
  MARKET_CACHE_TTL_SECONDS: z.coerce.number().int().default(6 * 3600),
  MARKET_JOB_TIMEOUT_MS: z.coerce.number().int().default(45_000),
});

export type AppConfig = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const cleaned = Object.fromEntries(Object.entries(env).filter(([, v]) => v !== ''));
  const parsed = schema.safeParse(cleaned);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid environment: ${issues}`);
  }
  return parsed.data;
}

export const APP_CONFIG = Symbol('APP_CONFIG');
