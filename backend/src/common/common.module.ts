import { Global, Module } from '@nestjs/common';
import { APP_CONFIG, loadConfig } from './config';
import { PrismaService } from './prisma.service';
import { RedisService } from './redis.service';
import { SessionGuard } from './request-context';

@Global()
@Module({
  providers: [{ provide: APP_CONFIG, useFactory: () => loadConfig() }, PrismaService, RedisService, SessionGuard],
  exports: [APP_CONFIG, PrismaService, RedisService, SessionGuard],
})
export class CommonModule {}
