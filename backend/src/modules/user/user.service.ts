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
  /** True until the opening conversation has learned what business the seller runs (and they have no product yet). */
  introRequired: boolean;
  /** What that conversation learned; null before it. */
  businessProfile: Record<string, unknown> | null;
  organization: OrganizationDto | null;
}

/** What the guards need to know about a user on every request. */
export interface UserAccess {
  role: Role;
  accountType: AccountType | null;
  blocked: boolean;
}

/**
 * Whether the opening conversation is still to be had: a seller who has not finished it and has no
 * product yet. One rule for the seller's own view and the administrator's.
 */
export function introRequired(role: string, businessProfile: unknown, productCount: number): boolean {
  const completed = Boolean((businessProfile as { completedAt?: string | null } | null)?.completedAt);
  return role === 'user' && !completed && productCount === 0;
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
   * Finds or creates the seller behind a verified outside identity. The provider's subject id is what
   * identifies a person; the email only finds an account that has no subject yet (one opened through
   * dev-login). A different subject reporting the email of an existing account is refused, never merged.
   * Administrator accounts never sign in this way.
   */
  async upsertFromIdentity(identity: Identity): Promise<User> {
    const email = identity.email.trim().toLowerCase();
    const bySubject = await this.prisma.user.findUnique({ where: { googleSub: identity.subject } });
    if (bySubject) return bySubject;

    const byEmail = await this.prisma.user.findUnique({ where: { email } });
    if (!byEmail) {
      return this.prisma.user.create({
        data: { id: newId('usr'), email, name: identity.name, avatarUrl: identity.avatarUrl, googleSub: identity.subject, role: 'user' },
      });
    }
    if (byEmail.role === 'admin') throw new AppError('USE_ADMIN_PANEL', HttpStatus.FORBIDDEN);
    if (byEmail.googleSub) throw new AppError('ACCOUNT_CONFLICT', HttpStatus.CONFLICT);
    // The owner arrives at an account opened for them without Google: it becomes theirs alone.
    const [user] = await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: byEmail.id }, data: { googleSub: identity.subject, avatarUrl: byEmail.avatarUrl ?? identity.avatarUrl } }),
      this.prisma.refreshToken.updateMany({ where: { userId: byEmail.id, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);
    return user;
  }

  /** Dev-login: finds the seller by email, or opens an account with no outside identity attached yet. */
  async findOrCreateByEmail(rawEmail: string, name: string | undefined): Promise<User> {
    const email = rawEmail.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing?.role === 'admin') throw new AppError('USE_ADMIN_PANEL', HttpStatus.FORBIDDEN);
    return existing ?? this.prisma.user.create({ data: { id: newId('usr'), email, name: name ?? email.split('@')[0], role: 'user' } });
  }

  async describe(user: User): Promise<UserDto> {
    const organization = await this.prisma.organization.findUnique({ where: { userId: user.id } });
    const registry = organization?.registryStir ? await this.prisma.dominantEntity.findUnique({ where: { stir: organization.registryStir } }) : null;
    const role = user.role as Role;
    const accountType = user.accountType as AccountType | null;
    const intro = user.businessProfile as { completedAt?: string | null; profile?: Record<string, unknown> } | null;
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      avatarUrl: user.avatarUrl,
      role,
      accountType,
      onboardingRequired: role === 'user' && accountType === null,
      introRequired: role === 'user' && !intro?.completedAt && introRequired(role, user.businessProfile, await this.prisma.product.count({ where: { userId: user.id } })),
      businessProfile: intro?.profile ?? null,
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
