import type { DominantEntity, Organization } from '@prisma/client';
import type { MonopolyStatus } from '../../common/auth/roles';

export interface OrganizationDto {
  id: string;
  name: string;
  stir: string;
  region: string | null;
  activity: string | null;
  monopolyStatus: MonopolyStatus;
  /** True only once an administrator has confirmed the organization as a dominant entity. */
  isMonopolist: boolean;
  /** The registry row the STIR matched, when it matched one. */
  registryMatch: { name: string; market: string } | null;
}

export function toOrganizationDto(organization: Organization, registry: DominantEntity | null): OrganizationDto {
  const monopolyStatus = organization.monopolyStatus as MonopolyStatus;
  return {
    id: organization.id,
    name: organization.name,
    stir: organization.stir,
    region: organization.region,
    activity: organization.activity,
    monopolyStatus,
    isMonopolist: monopolyStatus === 'confirmed',
    registryMatch: registry ? { name: registry.name, market: registry.market } : null,
  };
}
