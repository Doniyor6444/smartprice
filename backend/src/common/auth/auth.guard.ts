import { CanActivate, ExecutionContext, HttpStatus, Inject, Injectable } from '@nestjs/common';
import { TokenService } from '../../modules/auth/token.service';
import { UserService } from '../../modules/user/user.service';
import { APP_CONFIG, AppConfig } from '../config';
import { AppError } from '../errors';
import { RedisService } from '../redis.service';
import type { AuthRequest } from './current-user';

/** Requires `Authorization: Bearer <access token>`, attaches the user and applies the per-user rate limit. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly tokens: TokenService,
    private readonly users: UserService,
    private readonly redis: RedisService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthRequest>();
    const header = request.headers.authorization;
    const match = typeof header === 'string' ? /^Bearer\s+(\S+)$/i.exec(header) : null;
    if (!match) throw new AppError('AUTH_REQUIRED', HttpStatus.UNAUTHORIZED);

    const claims = await this.tokens.verifyAccess(match[1]);
    const access = await this.users.access(claims.sub);
    if (!access) throw new AppError('TOKEN_INVALID', HttpStatus.UNAUTHORIZED);
    if (access.blocked) throw new AppError('USER_BLOCKED', HttpStatus.FORBIDDEN);

    await this.enforceRateLimit(claims.sub);
    // The role comes from the database, not the token: a role change applies at once.
    request.user = { id: claims.sub, role: access.role, accountType: access.accountType };
    return true;
  }

  private async enforceRateLimit(userId: string): Promise<void> {
    const key = this.redis.key('rate', userId, String(Math.floor(Date.now() / 60_000)));
    let count: number;
    try {
      count = await this.redis.client.incr(key);
      if (count === 1) await this.redis.client.expire(key, 70);
    } catch {
      return; // never block requests because the limiter store is down
    }
    if (count > this.config.RATE_LIMIT_PER_MINUTE) throw new AppError('RATE_LIMITED', HttpStatus.TOO_MANY_REQUESTS);
  }
}
