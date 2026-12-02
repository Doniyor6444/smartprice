import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, AppConfig } from '../config';
import { AppError } from '../errors';
import { RedisService } from '../redis.service';

/** Caps sign-in attempts per IP address, so passwords and tokens cannot be guessed in bulk. */
@Injectable()
export class IpLimiter {
  constructor(
    private readonly redis: RedisService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async hit(ip: string, bucket: string): Promise<void> {
    const key = this.redis.key('ip-limit', bucket, ip, String(Math.floor(Date.now() / 3_600_000)));
    let count: number;
    try {
      count = await this.redis.client.incr(key);
      if (count === 1) await this.redis.client.expire(key, 3700);
    } catch {
      return; // never block requests because the limiter store is down
    }
    if (count > this.config.LOGIN_ATTEMPTS_PER_IP_PER_HOUR) throw new AppError('RATE_LIMITED', HttpStatus.TOO_MANY_REQUESTS);
  }
}
