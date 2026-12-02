import { HttpStatus, Injectable } from '@nestjs/common';
import type { User } from '@prisma/client';
import type { AccountType, Role } from '../../common/auth/roles';
import { AppError } from '../../common/errors';
import { newId } from '../../common/ids';
import { PrismaService } from '../../common/prisma.service';
import { RedisService } from '../../common/redis.service';
import type { Identity } from '../auth/identity/types';
import { OrganizationDto, toOrganizationDto } from '../organization/organization.dto';

export interface UserDto {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  role: Role;
  accountType: AccountType | null;
  /** True until a seller has chosen between entrepreneur and legal entity. */
  onboardingRequired: boolean;
  organization: OrganizationDto | null;
}

/** What the guards need to know about a user on every request. */
export interface UserAccess {
  role: Role;
  accountType: AccountType | null;
  blocked: boolean;
}

const ACCESS_CACHE_SECONDS = 60;

@Injectable()
export class UserService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  findById(id: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { id } });
  }

  findByEmail(email: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { email: email.trim().toLowerCase() } });
  }

  /**
   * Finds or creates the seller behind a verified outside identity. One mailbox is one account,
   * whatever letter case the provider reports it in. Administrator accounts never sign in this way.
   */
  async upsertFromIdentity(identity: Identity): Promise<User> {
    const email = identity.email.trim().toLowerCase();
    const existing = (await this.prisma.user.findUnique({ where: { googleSub: identity.subject } })) ?? (await this.prisma.user.findUnique({ where: { email } }));
    if (existing) {
      if (existing.role === 'admin') throw new AppError('USE_ADMIN_PANEL', HttpStatus.FORBIDDEN);
      if (existing.googleSub) return existing;
      return this.prisma.user.update({ where: { id: existing.id }, data: { googleSub: identity.subject } });
    }
    return this.prisma.user.create({
      data: { id: newId('usr'), email, name: identity.name, avatarUrl: identity.avatarUrl, googleSub: identity.subject, role: 'user' },
    });
  }

  async describe(user: User): Promise<UserDto> {
    const organization = await this.prisma.organization.findUnique({ where: { userId: user.id } });
    const registry = organization?.registryStir ? await this.prisma.dominantEntity.findUnique({ where: { stir: organization.registryStir } }) : null;
    const role = user.role as Role;
    const accountType = user.accountType as AccountType | null;
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      avatarUrl: user.avatarUrl,
      role,
      accountType,
      onboardingRequired: role === 'user' && accountType === null,
      organization: organization ? toOrganizationDto(organization, registry) : null,
    };
  }

  /** Role, account type and blocked flag, cached briefly because every request asks. */
  async access(id: string): Promise<UserAccess | null> {
    const key = this.redis.key('user', id);
    const cached = await this.redis.getJson<UserAccess>(key);
    if (cached) return cached;
    const user = await this.prisma.user.findUnique({ where: { id }, select: { role: true, accountType: true, blocked: true } });
    if (!user) return null;
    const access = user as UserAccess;
    await this.redis.setJson(key, access, ACCESS_CACHE_SECONDS);
    return access;
  }

  /** Call after anything `access` reports has changed, so the change applies to the next request. */
  async invalidate(id: string): Promise<void> {
    await this.redis.del(this.redis.key('user', id));
  }
}
