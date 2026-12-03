import 'dotenv/config';
import { z } from 'zod';

/** Placeholder secret for development and tests; production refuses to start with it. */
const DEV_JWT_SECRET = 'dev-only-secret-change-me-please-32chars';

const schema = z.object({
  NODE_ENV: z.string().default('development'),
  PORT: z.coerce.number().int().default(4000),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().default('redis://127.0.0.1:6379/3'),
  QUEUE_PREFIX: z.string().default('smp'),
  CORS_ORIGIN: z.string().default('*'),
  RATE_LIMIT_PER_MINUTE: z.coerce.number().int().default(240),
  /** Sign-in attempts (Google, admin password, dev-login) one IP address may make per hour. */
  LOGIN_ATTEMPTS_PER_IP_PER_HOUR: z.coerce.number().int().default(60),

  /** OAuth client id of the web application; Google ID tokens must be issued for it. */
  GOOGLE_CLIENT_ID: z.string().optional(),
  /** Signs access tokens (HS256). Must be set to a private value of at least 32 characters in production. */
  JWT_SECRET: z.string().default(DEV_JWT_SECRET),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).default(30),
  /** The first administrator, created at start when no user has this email. */
  ADMIN_EMAIL: z.string().email().optional(),
  ADMIN_PASSWORD: z.string().min(8).optional(),
  /** Demo fallback: lets `POST /auth/dev-login` sign a user in without Google. Never issues an admin token. */
  AUTH_DEV_LOGIN: z
    .string()
    .default('false')
    .transform((v) => v === 'true'),
  /** Shared key a dev-login request must carry. Without it dev-login refuses everyone. */
  AUTH_DEV_LOGIN_KEY: z.string().min(8).optional(),
  /** `google` verifies real Google ID tokens; `fake` is the scripted identity provider used by tests. */
  AUTH_IDENTITY: z.enum(['google', 'fake']).default('google'),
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

  /** `openrouter` is the only real route to language models; `fake` is the scripted provider used by tests. */
  AI_PROVIDER: z.enum(['openrouter', 'fake']).default('openrouter'),
  OPENROUTER_API_KEY: z.string().optional(),
  OPENROUTER_BASE_URL: z.string().url().default('https://openrouter.ai/api/v1'),
  /** OpenRouter model ids, comma-separated, tried in order when a model is busy, rate limited or missing. */
  OPENROUTER_MODEL_MAIN: z.string().optional(),
  OPENROUTER_MODEL_FAST: z.string().optional(),
  AI_TIMEOUT_MS: z.coerce.number().int().default(30_000),
  /**
   * Which AI services answer, in order, comma-separated: `ollama` (a local model) and/or `openrouter`.
   * A request goes to the first; when it fails or cannot do the task, the next one is asked.
   */
  AI_PROVIDERS: z
    .string()
    .default('openrouter')
    .transform((v) => v.split(',').map((name) => name.trim().toLowerCase()).filter(Boolean))
    .pipe(z.array(z.enum(['ollama', 'openrouter'])).min(1)),
  /**
   * How the cost conversation runs. `guided`: the application asks the questions of the product's
   * template one by one and a model only reads the answers (reliable with a small local model).
   * `free`: a large model leads the conversation with tools. `auto`: guided when Ollama answers first.
   */
  CHAT_MODE: z.enum(['auto', 'guided', 'free']).default('auto'),
  /**
   * Languages in which a model names the costs of each new product (guided mode). In the others the
   * hand-written templates are asked. Measured 2026-12-03: qwen3:8b names costs well in Russian and
   * poorly in Uzbek, hence the default.
   */
  AI_QUESTION_LOCALES: z
    .string()
    .default('ru')
    .transform((v) => v.split(',').map((name) => name.trim()).filter(Boolean))
    .pipe(z.array(z.enum(['uz', 'uz-Cyrl', 'ru']))),
  /**
   * Languages in which a model words the questions of the opening conversation itself. Empty by default:
   * measured 2026-12-03, qwen3:8b understands answers well in all three languages but its own questions
   * are broken in Uzbek and clumsy in Russian, so the application words them around the seller's words.
   * List the languages here once a stronger model answers first.
   */
  AI_INTRO_WORDING_LOCALES: z
    .string()
    .default('')
    .transform((v) => v.split(',').map((name) => name.trim()).filter(Boolean))
    .pipe(z.array(z.enum(['uz', 'uz-Cyrl', 'ru']))),
  /** Address of the Ollama server, e.g. http://100.94.184.4:11434 (a laptop reached over Tailscale). */
  OLLAMA_BASE_URL: z.string().url().optional(),
  OLLAMA_MODEL: z.string().default('qwen3:8b'),
  /** A local 8B model on a laptop needs longer than a hosted one. */
  OLLAMA_TIMEOUT_MS: z.coerce.number().int().default(60_000),
  /** How long Ollama keeps the model in memory after a request; reloading it costs tens of seconds. */
  OLLAMA_KEEP_ALIVE: z.string().default('30m'),
  /** Model that matches and prices offers during a live market analysis. Unset: the fast tier in its configured order. */
  JUDGE_MODEL: z.string().optional(),
  /** The same for bulk catalogue collection, where thousands of offers are read: measured about five times cheaper per offer. */
  CATALOG_JUDGE_MODEL: z.string().default('google/gemini-3.5-flash-lite'),
  /**
   * The most offers one catalogue run may have a model read. Measured: about 0.27 USD per thousand offers.
   * Once it is used up the run goes on by rules only, and the offers left unchecked are checked on later runs.
   */
  CATALOG_AI_MAX_OFFERS: z.coerce.number().int().min(0).default(500),
  /** Which model tier answers in the chat. `fast` replies sooner and costs several times less; `main` reasons more carefully. */
  CHAT_TIER: z.enum(['main', 'fast']).default('fast'),

  /** So'm per dollar used only until the first Central Bank rate has been stored. */
  USD_RATE: z.coerce.number().default(12_800),
  MARKET_CACHE_TTL_SECONDS: z.coerce.number().int().default(6 * 3600),
  MARKET_JOB_TIMEOUT_MS: z.coerce.number().int().default(75_000),
  /** Live web search for prices during a market analysis and in the chat (through the AI gateway, about a cent per search). */
  WEB_SEARCH_ENABLED: z
    .string()
    .default('true')
    .transform((v) => v === 'true'),
  /** Address of our own SearXNG instance. With it a local model can search the web: the application searches, the model reads the results. */
  WEB_SEARCH_URL: z.string().url().optional(),
  WEB_SEARCH_MAX_RESULTS: z.coerce.number().int().min(1).max(25).default(10),
  /** Model that reads the search results: measured several times faster than the first fast-tier model on this task. */
  WEB_SEARCH_MODEL: z.string().default('google/gemini-3.5-flash-lite'),

  /** Recurring collection in the worker: official prices and the product catalogue (data/catalog.json). */
  /**
   * Demo environments only: keep the monitoring tables filled with mock data that ends in the current month
   * (see MonitoringService.refreshMock). It REPLACES whatever is in those tables, so it stays off where real
   * prices are collected.
   */
  /**
   * When true the administrator's screens show only the products the platform's own sellers entered
   * (a demo that enters bread shows bread alone), instead of the whole reference market.
   */
  ADMIN_PLATFORM_ONLY: z
    .string()
    .default('false')
    .transform((v) => v === 'true'),
  MONITORING_SEED_MOCK: z
    .string()
    .default('false')
    .transform((v) => v === 'true'),
  SCHEDULER_ENABLED: z
    .string()
    .default('true')
    .transform((v) => v === 'true'),
  SCHEDULER_TZ: z.string().default('Asia/Tashkent'),
  REFERENCE_CRON: z.string().default('0 7 * * *'),
  CATALOG_CRON: z.string().default('0 2 * * *'),
  /** Pause between catalogue products, to stay polite to the sources. */
  CATALOG_DELAY_MS: z.coerce.number().int().min(0).default(2_000),
  /** True makes the nightly catalogue run check every offer with a model: more precise, but it spends AI credit every night. */
  CATALOG_USE_AI: z
    .string()
    .default('false')
    .transform((v) => v === 'true'),
});

export type AppConfig = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const cleaned = Object.fromEntries(Object.entries(env).filter(([, v]) => v !== ''));
  const parsed = schema.safeParse(cleaned);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid environment: ${issues}`);
  }
  if (parsed.data.NODE_ENV === 'production' && (parsed.data.JWT_SECRET === DEV_JWT_SECRET || parsed.data.JWT_SECRET.length < 32)) {
    throw new Error('Invalid environment: JWT_SECRET must be set to a private value of at least 32 characters in production');
  }
  if (parsed.data.NODE_ENV === 'production' && parsed.data.AUTH_IDENTITY === 'fake') {
    throw new Error('Invalid environment: AUTH_IDENTITY=fake accepts hand-written identities and must not be used in production');
  }
  return parsed.data;
}

export const APP_CONFIG = Symbol('APP_CONFIG');
