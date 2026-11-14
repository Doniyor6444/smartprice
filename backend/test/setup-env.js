const path = require('node:path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env'), quiet: true });

if (!process.env.TEST_DATABASE_URL) throw new Error('TEST_DATABASE_URL is not set in .env');
Object.assign(process.env, {
  NODE_ENV: 'test',
  DATABASE_URL: process.env.TEST_DATABASE_URL,
  REDIS_URL: 'redis://127.0.0.1:6379/4',
  QUEUE_PREFIX: `smptest${process.env.JEST_WORKER_ID ?? ''}`,
  AI_PROVIDER_MAIN: 'fake',
  AI_PROVIDER_FALLBACK: '',
  RUN_WORKER_IN_API: 'true',
  RATE_LIMIT_PER_MINUTE: '100000',
  SESSIONS_PER_IP_PER_HOUR: '100000',
  UPLOAD_DIR: 'uploads-test',
});
process.chdir(path.resolve(__dirname, '..'));
