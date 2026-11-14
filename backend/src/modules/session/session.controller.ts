import { Controller, HttpStatus, Inject, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { FastifyRequest } from 'fastify';
import { APP_CONFIG, AppConfig } from '../../common/config';
import { AppError } from '../../common/errors';
import { newId } from '../../common/ids';
import { Locale, t } from '../../common/i18n';
import { PrismaService } from '../../common/prisma.service';
import { RedisService } from '../../common/redis.service';
import { Lang } from '../../common/request-context';

const EXAMPLES: Record<Locale, string[]> = {
  uz: ['Uy sharoitida tort', 'Erkaklar futbolkasi', 'Somsa'],
  'uz-Cyrl': ['Уй шароитида торт', 'Эркаклар футболкаси', 'Сомса'],
  ru: ['Домашний торт', 'Мужская футболка', 'Самса'],
};

@ApiTags('session')
@Controller('sessions')
export class SessionController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Post()
  @ApiOperation({ summary: 'Start an anonymous session; send the returned id as X-Session-Id afterwards' })
  async create(@Lang() locale: Locale, @Req() request: FastifyRequest) {
    await this.enforceIpLimit(request.ip);
    const session = await this.prisma.session.create({ data: { id: newId('ses') } });
    return { sessionId: session.id, greeting: t('GREETING', locale), examples: EXAMPLES[locale] };
  }

  /** Sessions are free to open, so the per-session limit alone would not stop a script that keeps opening new ones. */
  private async enforceIpLimit(ip: string): Promise<void> {
    const key = this.redis.key('session-ip', ip, String(Math.floor(Date.now() / 3_600_000)));
    let count: number;
    try {
      count = await this.redis.client.incr(key);
      if (count === 1) await this.redis.client.expire(key, 3700);
    } catch {
      return; // never block requests because the limiter store is down
    }
    if (count > this.config.SESSIONS_PER_IP_PER_HOUR) throw new AppError('RATE_LIMITED', HttpStatus.TOO_MANY_REQUESTS);
  }
}
