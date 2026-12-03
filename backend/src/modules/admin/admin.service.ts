import { HttpStatus, Injectable } from '@nestjs/common';
import type { DominantEntity, Organization, Prisma, User } from '@prisma/client';
import { z } from 'zod';
import { ACCOUNT_TYPES, AccountType, MONOPOLY_STATUSES, ROLES, Role } from '../../common/auth/roles';
import { AppError } from '../../common/errors';
import { PrismaService } from '../../common/prisma.service';
import { AuthService, SignInResult } from '../auth/auth.service';
import { hashPassword, verifyPassword } from '../auth/password';
import { TokenService } from '../auth/token.service';
import { OrganizationDto, toOrganizationDto } from '../organization/organization.dto';
import { RegistryService } from '../organization/registry.service';
import { UserDto, UserService, introRequired } from '../user/user.service';

const page = {
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().trim().min(1).max(100).optional(),
};

export const userQuerySchema = z.object({ ...page, role: z.enum(ROLES).optional(), accountType: z.enum(ACCOUNT_TYPES).optional() });
export const organizationQuerySchema = z.object({ ...page, monopolyStatus: z.enum(MONOPOLY_STATUSES).optional() });

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export type AdminUserDto = UserDto & { blocked: boolean; createdAt: Date; lastLoginAt: Date | null; productCount: number };

export type AdminOrganizationDto = OrganizationDto & {
  owner: { id: string; email: string; name: string };
  reviewedBy: string | null;
  reviewedAt: Date | null;
  reviewNote: string | null;
  createdAt: Date;
};

type UserRow = User & { organization: Organization | null; _count: { products: number } };
type OrganizationRow = Organization & { user: User };

const contains = (q: string) => ({ contains: q, mode: 'insensitive' as const });

/** What the admin panel reads and changes. Reports and charts are added here in later stages. */
@Injectable()
export class AdminService {
  /** Compared against when the email is unknown, so every refused sign-in costs the same time. */
  private readonly decoyHash = hashPassword('no-such-account');

  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UserService,
    private readonly tokens: TokenService,
    private readonly auth: AuthService,
    private readonly registry: RegistryService,
  ) {}

  async login(email: string, password: string): Promise<SignInResult> {
    const user = await this.users.findByEmail(email);
    const admin = user && user.role === 'admin' && user.passwordHash ? user : null;
    const matches = await verifyPassword(password, admin?.passwordHash ?? (await this.decoyHash));
    if (!admin || !matches) throw new AppError('CREDENTIALS_INVALID', HttpStatus.UNAUTHORIZED);
    return this.auth.startSession(admin);
  }

  async listUsers(query: z.infer<typeof userQuerySchema>): Promise<Page<AdminUserDto>> {
    const where: Prisma.UserWhereInput = {
      ...(query.role ? { role: query.role } : {}),
      ...(query.accountType ? { accountType: query.accountType } : {}),
      ...(query.q ? { OR: [{ email: contains(query.q) }, { name: contains(query.q) }] } : {}),
    };
    const [rows, total, registry] = await Promise.all([
      this.prisma.user.findMany({
        where,
        include: { organization: true, _count: { select: { products: true } } },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.user.count({ where }),
      this.registryByStir(),
    ]);
    return { items: rows.map((row) => toAdminUser(row, registry)), total, page: query.page, pageSize: query.pageSize };
  }

  /** Blocking signs the user out everywhere at once. Administrators cannot be blocked from here. */
  async setBlocked(userId: string, blocked: boolean): Promise<AdminUserDto> {
    const target = await this.users.findById(userId);
    if (!target) throw AppError.notFound('USER_NOT_FOUND');
    if (target.role === 'admin') throw new AppError('FORBIDDEN', HttpStatus.FORBIDDEN);
    const row = await this.prisma.user.update({ where: { id: userId }, data: { blocked }, include: { organization: true, _count: { select: { products: true } } } });
    if (blocked) await this.tokens.revokeAllFor(userId);
    await this.users.invalidate(userId);
    return toAdminUser(row, await this.registryByStir());
  }

  async listOrganizations(query: z.infer<typeof organizationQuerySchema>): Promise<Page<AdminOrganizationDto>> {
    const where: Prisma.OrganizationWhereInput = {
      ...(query.monopolyStatus ? { monopolyStatus: query.monopolyStatus } : {}),
      ...(query.q ? { OR: [{ name: contains(query.q) }, { stir: { contains: query.q } }] } : {}),
    };
    const [rows, total, registry] = await Promise.all([
      this.prisma.organization.findMany({
        where,
        include: { user: true },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.organization.count({ where }),
      this.registryByStir(),
    ]);
    return { items: rows.map((row) => toAdminOrganization(row, registry)), total, page: query.page, pageSize: query.pageSize };
  }

  async organization(id: string): Promise<AdminOrganizationDto> {
    const row = await this.prisma.organization.findUnique({ where: { id }, include: { user: true } });
    if (!row) throw AppError.notFound('ORGANIZATION_NOT_FOUND');
    return toAdminOrganization(row, await this.registryByStir());
  }

  private async registryByStir(): Promise<Map<string, DominantEntity>> {
    return new Map((await this.registry.list()).map((entity) => [entity.stir, entity]));
  }
}

function organizationDto(organization: Organization, registry: Map<string, DominantEntity>): OrganizationDto {
  return toOrganizationDto(organization, organization.registryStir ? (registry.get(organization.registryStir) ?? null) : null);
}

function toAdminUser(row: UserRow, registry: Map<string, DominantEntity>): AdminUserDto {
  const role = row.role as Role;
  const accountType = row.accountType as AccountType | null;
  const intro = row.businessProfile as { completedAt?: string | null; profile?: Record<string, unknown> } | null;
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    avatarUrl: row.avatarUrl,
    role,
    accountType,
    onboardingRequired: role === 'user' && accountType === null,
    introRequired: introRequired(role, row.businessProfile, row._count.products),
    businessProfile: intro?.profile ?? null,
    organization: row.organization ? organizationDto(row.organization, registry) : null,
    blocked: row.blocked,
    createdAt: row.createdAt,
    lastLoginAt: row.lastLoginAt,
    productCount: row._count.products,
  };
}

function toAdminOrganization(row: OrganizationRow, registry: Map<string, DominantEntity>): AdminOrganizationDto {
  return {
    ...organizationDto(row, registry),
    owner: { id: row.user.id, email: row.user.email, name: row.user.name },
    reviewedBy: row.reviewedBy,
    reviewedAt: row.reviewedAt,
    reviewNote: row.reviewNote,
    createdAt: row.createdAt,
  };
}
