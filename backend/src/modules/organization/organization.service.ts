import { HttpStatus, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { ACCOUNT_TYPES, MonopolyStatus } from '../../common/auth/roles';
import { AppError } from '../../common/errors';
import { newId } from '../../common/ids';
import { PrismaService } from '../../common/prisma.service';
import { UserDto, UserService } from '../user/user.service';
import { MonopolyDecision, nextMonopolyStatus } from './monopoly-status';
import { OrganizationDto, toOrganizationDto } from './organization.dto';
import { RegistryService } from './registry.service';
import { normalizeStir } from './stir';

const text = (max: number) => z.string().trim().min(1).max(max);

export const onboardingSchema = z.object({
  accountType: z.enum(ACCOUNT_TYPES),
  organization: z
    .object({
      name: text(200),
      /** Checked by normalizeStir, which answers with STIR_INVALID rather than a generic validation error. */
      stir: z.string().max(40),
      region: text(100).optional(),
      activity: text(200).optional(),
    })
    .optional(),
});

export const updateOrganizationSchema = z.object({
  name: text(200).optional(),
  region: text(100).nullable().optional(),
  activity: text(200).nullable().optional(),
});

@Injectable()
export class OrganizationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UserService,
    private readonly registry: RegistryService,
  ) {}

  /** The one-time choice between entrepreneur and legal entity. A legal entity found in the registry waits for an administrator. */
  async onboard(userId: string, input: z.infer<typeof onboardingSchema>): Promise<UserDto> {
    const user = await this.users.findById(userId);
    if (!user) throw AppError.notFound('USER_NOT_FOUND');
    if (user.accountType) throw new AppError('ALREADY_ONBOARDED', HttpStatus.CONFLICT);

    if (input.accountType === 'entrepreneur') {
      await this.claimAccountType(this.prisma, userId, 'entrepreneur');
    } else {
      if (!input.organization) throw new AppError('ORGANIZATION_REQUIRED', HttpStatus.BAD_REQUEST);
      const { name, region, activity } = input.organization;
      const stir = normalizeStir(input.organization.stir);
      if (await this.prisma.organization.findUnique({ where: { stir }, select: { id: true } })) throw new AppError('STIR_TAKEN', HttpStatus.CONFLICT);
      const match = await this.registry.find(stir);
      try {
        await this.prisma.$transaction(async (tx) => {
          await this.claimAccountType(tx, userId, 'legal_entity');
          await tx.organization.create({
            data: { id: newId('org'), userId, name, stir, region, activity, monopolyStatus: match ? 'pending' : 'none', registryStir: match?.stir ?? null },
          });
        });
      } catch (error) {
        // Two sign-ups racing for the same STIR: the unique index decides.
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new AppError('STIR_TAKEN', HttpStatus.CONFLICT);
        throw error;
      }
    }

    await this.users.invalidate(userId);
    return this.users.describe({ ...user, accountType: input.accountType });
  }

  /** Sets the account type only if none is set yet, so two concurrent requests cannot both onboard. */
  private async claimAccountType(db: Prisma.TransactionClient, userId: string, accountType: string): Promise<void> {
    const { count } = await db.user.updateMany({ where: { id: userId, accountType: null }, data: { accountType } });
    if (count === 0) throw new AppError('ALREADY_ONBOARDED', HttpStatus.CONFLICT);
  }

  /** The STIR identifies the organization and cannot be changed here. */
  async update(userId: string, input: z.infer<typeof updateOrganizationSchema>): Promise<OrganizationDto> {
    const existing = await this.prisma.organization.findUnique({ where: { userId } });
    if (!existing) throw AppError.notFound('ORGANIZATION_NOT_FOUND');
    const organization = await this.prisma.organization.update({ where: { id: existing.id }, data: input });
    return toOrganizationDto(organization, organization.registryStir ? await this.registry.find(organization.registryStir) : null);
  }

  /** An administrator's decision on whether the organization is a dominant entity. Records who decided, when and why. */
  async decide(organizationId: string, adminId: string, decision: MonopolyDecision, note?: string): Promise<OrganizationDto> {
    const existing = await this.prisma.organization.findUnique({ where: { id: organizationId } });
    if (!existing) throw AppError.notFound('ORGANIZATION_NOT_FOUND');
    const monopolyStatus = nextMonopolyStatus(existing.monopolyStatus as MonopolyStatus, decision);
    const organization = await this.prisma.organization.update({
      where: { id: organizationId },
      data: { monopolyStatus, reviewedBy: adminId, reviewedAt: new Date(), reviewNote: note ?? null },
    });
    return toOrganizationDto(organization, organization.registryStir ? await this.registry.find(organization.registryStir) : null);
  }

  /** The question later pricing rules ask: is this user acting for a confirmed dominant entity? */
  async isMonopolist(userId: string): Promise<boolean> {
    const organization = await this.prisma.organization.findUnique({ where: { userId }, select: { monopolyStatus: true } });
    return organization?.monopolyStatus === 'confirmed';
  }
}
