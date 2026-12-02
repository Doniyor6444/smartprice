const path = require('node:path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env'), quiet: true });

if (!process.env.TEST_DATABASE_URL) throw new Error('TEST_DATABASE_URL is not set in .env');
Object.assign(process.env, {
  NODE_ENV: 'test',
  DATABASE_URL: process.env.TEST_DATABASE_URL,
  REDIS_URL: 'redis://127.0.0.1:6379/4',
  QUEUE_PREFIX: `smptest${process.env.JEST_WORKER_ID ?? ''}`,
  AI_PROVIDER: 'fake',
  RUN_WORKER_IN_API: 'true',
  SCHEDULER_ENABLED: 'false',
  MONITORING_SEED_MOCK: 'false',
  RATE_LIMIT_PER_MINUTE: '100000',
  LOGIN_ATTEMPTS_PER_IP_PER_HOUR: '100000',
  AUTH_IDENTITY: 'fake',
  AUTH_DEV_LOGIN: 'false',
  AUTH_DEV_LOGIN_KEY: 'test-dev-login-key',
  ADMIN_EMAIL: 'admin@test.uz',
  ADMIN_PASSWORD: 'test-admin-password',
  UPLOAD_DIR: 'uploads-test',
});
process.chdir(path.resolve(__dirname, '..'));
