import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, AppConfig } from '../config';
import { AppError } from '../errors';
import { RedisService } from '../redis.service';

/**
 * Caps failed sign-in attempts per IP address, so passwords and tokens cannot be guessed in bulk.
 * Successful sign-ins are not counted: a whole hall behind one address must be able to sign in.
 */
@Injectable()
export class IpLimiter {
  constructor(
    private readonly redis: RedisService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** Runs a sign-in. Refuses without running it once the address has used up its failed attempts for the hour. */
  async attempt<T>(ip: string, bucket: string, run: () => Promise<T>): Promise<T> {
    const key = this.redis.key('ip-limit', bucket, ip, String(Math.floor(Date.now() / 3_600_000)));
    if ((await this.failures(key)) >= this.config.LOGIN_ATTEMPTS_PER_IP_PER_HOUR) throw new AppError('RATE_LIMITED', HttpStatus.TOO_MANY_REQUESTS);
    try {
      return await run();
    } catch (error) {
      if (error instanceof AppError && error.status === HttpStatus.UNAUTHORIZED) await this.recordFailure(key);
      throw error;
    }
  }

  private async failures(key: string): Promise<number> {
    try {
      return Number(await this.redis.client.get(key)) || 0;
    } catch {
      return 0; // never block requests because the limiter store is down
    }
  }

  private async recordFailure(key: string): Promise<void> {
    try {
      if ((await this.redis.client.incr(key)) === 1) await this.redis.client.expire(key, 3700);
    } catch {
      /* the limiter is best-effort */
    }
  }
}
