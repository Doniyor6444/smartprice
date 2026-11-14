import { CanActivate, ExecutionContext, HttpStatus, Injectable, createParamDecorator } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { AppError } from './errors';
import { Locale, parseLocale } from './i18n';
import { PrismaService } from './prisma.service';
import { RedisService } from './redis.service';
import { Inject } from '@nestjs/common';
import { APP_CONFIG, AppConfig } from './config';

type SessionRequest = FastifyRequest & { sessionId?: string };

/** Requires a valid `X-Session-Id` header and applies a per-session rate limit. */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<SessionRequest>();
    const header = request.headers['x-session-id'];
    const sessionId = Array.isArray(header) ? header[0] : header;
    if (!sessionId) throw new AppError('SESSION_REQUIRED', HttpStatus.UNAUTHORIZED);

    const known = await this.isKnownSession(sessionId);
    if (!known) throw new AppError('SESSION_INVALID', HttpStatus.UNAUTHORIZED);

    await this.enforceRateLimit(sessionId);
    request.sessionId = sessionId;
    return true;
  }

  private async isKnownSession(sessionId: string): Promise<boolean> {
    const cacheKey = this.redis.key('session', sessionId);
    if (await this.redis.getJson<boolean>(cacheKey)) return true;
    const session = await this.prisma.session.findUnique({ where: { id: sessionId }, select: { id: true } });
    if (session) await this.redis.setJson(cacheKey, true, 3600);
    return session !== null;
  }

  private async enforceRateLimit(sessionId: string): Promise<void> {
    const key = this.redis.key('rate', sessionId, String(Math.floor(Date.now() / 60_000)));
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

export const SessionId = createParamDecorator((_: unknown, context: ExecutionContext): string => {
  return context.switchToHttp().getRequest<SessionRequest>().sessionId as string;
});

export const Lang = createParamDecorator((_: unknown, context: ExecutionContext): Locale => {
  return parseLocale(context.switchToHttp().getRequest<FastifyRequest>().headers['accept-language']);
});
