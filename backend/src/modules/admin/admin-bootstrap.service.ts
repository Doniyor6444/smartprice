import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { APP_CONFIG, AppConfig } from '../../common/config';
import { newId } from '../../common/ids';
import { PrismaService } from '../../common/prisma.service';
import { hashPassword } from '../auth/password';

/** Creates the first administrator from ADMIN_EMAIL / ADMIN_PASSWORD when no account has that email. */
@Injectable()
export class AdminBootstrapService implements OnModuleInit {
  private readonly logger = new Logger(AdminBootstrapService.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly prisma: PrismaService,
  ) {}

  async onModuleInit(): Promise<void> {
    try {
      await this.ensureAdmin();
    } catch (error) {
      this.logger.error(`The first administrator was not created: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /** Never changes an existing account: a password set later is not overwritten by the environment. */
  async ensureAdmin(): Promise<void> {
    const { ADMIN_EMAIL, ADMIN_PASSWORD } = this.config;
    if (!ADMIN_EMAIL || !ADMIN_PASSWORD) return;
    const email = ADMIN_EMAIL.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email }, select: { role: true } });
    if (existing) {
      if (existing.role !== 'admin') this.logger.warn(`ADMIN_EMAIL ${email} belongs to a seller account; no administrator was created`);
      return;
    }
    await this.prisma.user.create({ data: { id: newId('usr'), email, name: 'Administrator', role: 'admin', passwordHash: await hashPassword(ADMIN_PASSWORD) } });
    this.logger.log(`Administrator ${email} created`);
  }
}
